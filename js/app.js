import * as db from './db.js';
import { $, el, icon } from './dom.js';
import { prepareImage } from './image.js';
import { createBackup, restoreBackup } from './backup.js';
import { renderStats } from './stats-view.js';
import { initRecap, openRecap } from './recap-view.js';
import { buildRecap, monthOf, pendingRecap, recapMonths, shiftMonth } from './stats.js';
import {
  dayKey, monthDayKey, daysInMonth, leadingBlanks,
  formatDayLong, formatDayShort, formatTime, monthName,
} from './dates.js';

const now = new Date();
const state = {
  entries: [],
  flavors: [],
  year: now.getFullYear(),
  month: now.getMonth(),
};

// ---------- Segédek ----------

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const cleanName = (text) => text.trim().replace(/\s+/g, ' ');
const sameName = (a, b) => cleanName(a).toLocaleLowerCase('hu') === cleanName(b).toLocaleLowerCase('hu');
const findFlavor = (name) => state.flavors.find((f) => sameName(f.name, name));
const flavorName = (id) => state.flavors.find((f) => f.id === id)?.name ?? null;

const entriesOn = (day) =>
  state.entries.filter((e) => e.day === day).sort((a, b) => a.createdAt - b.createdAt);

let toastTimer;
function toast(message) {
  const box = $('toast');
  box.textContent = message;
  // Újranyitva a toast mindig a legfelső ablak fölé kerül.
  if (box.matches(':popover-open')) box.hidePopover();
  box.showPopover();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.hidePopover(), 3500);
}

function ask({ title, text, yes }) {
  const dialog = $('confirm');
  $('confirm-title').textContent = title;
  $('confirm-text').textContent = text;
  $('confirm-yes').textContent = yes;
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'yes'), { once: true });
  });
}

const saveError = (error) => {
  console.error(error);
  return error?.name === 'QuotaExceededError'
    ? 'Nincs elég hely a telefonon, a kép nem lett elmentve.'
    : 'A mentés nem sikerült, próbáld újra.';
};

// ---------- Bélyegképek ----------

const thumbUrls = new Map();

async function thumbUrl(id) {
  if (!thumbUrls.has(id)) {
    const blob = await db.getThumb(id);
    if (!blob) return null;
    if (!thumbUrls.has(id)) thumbUrls.set(id, URL.createObjectURL(blob));
  }
  return thumbUrls.get(id);
}

/** Bélyegkép, ami akkor jelenik meg, amikor betöltődött. */
function thumbImage(id) {
  const img = el('img', { alt: '', hidden: true });
  thumbUrl(id).then((url) => {
    if (url) Object.assign(img, { src: url, hidden: false });
  }).catch(console.error);
  return img;
}

function dropThumb(id) {
  if (thumbUrls.has(id)) URL.revokeObjectURL(thumbUrls.get(id));
  thumbUrls.delete(id);
}

// ---------- Naptár ----------

function renderLog() {
  const { year, month } = state;
  const today = dayKey();
  const thisMonth = today.slice(0, 7);
  const shownMonth = monthDayKey(year, month, 1).slice(0, 7);

  $('month-name').textContent = monthName(shownMonth);
  $('month-year').textContent = year;
  $('month-next').disabled = shownMonth >= thisMonth;

  const byDay = Map.groupBy
    ? Map.groupBy(state.entries, (e) => e.day)
    : state.entries.reduce((map, e) => map.set(e.day, [...(map.get(e.day) ?? []), e]), new Map());

  const cells = Array.from({ length: leadingBlanks(year, month) }, () => el('span'));
  for (let d = 1; d <= daysInMonth(year, month); d += 1) {
    const day = monthDayKey(year, month, d);
    const drinks = byDay.get(day) ?? [];
    const cell = el('button', { className: 'can', disabled: day > today && drinks.length === 0 });
    cell.append(el('span', { className: 'num', textContent: d }));
    cell.classList.toggle('today', day === today);
    if (day === today) cell.setAttribute('aria-current', 'date');
    cell.setAttribute('aria-label', `${formatDayLong(day)}, ${drinks.length ? `${drinks.length} doboz` : 'nincs kép'}`);
    if (drinks.length) {
      cell.classList.add('full');
      const latest = drinks.reduce((a, b) => (b.createdAt > a.createdAt ? b : a));
      cell.prepend(thumbImage(latest.id));
      if (drinks.length > 1) cell.append(el('span', { className: 'times', textContent: `${drinks.length}×` }));
    }
    cell.addEventListener('click', () => openDay(day));
    cells.push(cell);
  }
  $('grid').replaceChildren(...cells);
  renderMonthSummary(shownMonth, shownMonth === thisMonth);
}

function renderMonthSummary(shownMonth, isCurrent) {
  const drinks = state.entries.filter((e) => e.day.startsWith(shownMonth));
  const box = $('month-summary');
  if (!drinks.length) {
    box.textContent = isCurrent
      ? 'Ebben a hónapban még nincs kép. Ha iszol egyet, fotózd le a lenti gombbal.'
      : 'Ebben a hónapban nincs kép.';
    return;
  }
  const days = new Set(drinks.map((e) => e.day)).size;
  box.replaceChildren(el('strong', { textContent: `${drinks.length} doboz` }), ` ${days} napon.`);

  const counts = new Map();
  for (const e of drinks) if (e.flavorId) counts.set(e.flavorId, (counts.get(e.flavorId) ?? 0) + 1);
  const ranked = [...counts].sort((a, b) => b[1] - a[1]);
  // Kedvencet csak akkor írunk ki, ha tényleg egyértelmű.
  if (ranked.length && ranked[0][1] > (ranked[1]?.[1] ?? 1)) {
    box.append(' Leggyakrabban ', el('strong', { textContent: flavorName(ranked[0][0]) ?? 'íz nélkül' }), '.');
  }
}

function moveMonth(step) {
  const target = new Date(state.year, state.month + step, 1);
  if (target > new Date()) return;
  state.year = target.getFullYear();
  state.month = target.getMonth();
  renderLog();
}

function showMonthOf(day) {
  const [year, month] = day.split('-').map(Number);
  state.year = year;
  state.month = month - 1;
}

$('month-prev').addEventListener('click', () => moveMonth(-1));
$('month-next').addEventListener('click', () => moveMonth(1));

let touchStart = null;
$('grid').addEventListener('touchstart', (e) => {
  touchStart = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
}, { passive: true });
$('grid').addEventListener('touchend', (e) => {
  if (!touchStart) return;
  const dx = e.changedTouches[0].clientX - touchStart.x;
  const dy = e.changedTouches[0].clientY - touchStart.y;
  touchStart = null;
  if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) {
    if (e.cancelable) e.preventDefault();
    moveMonth(dx < 0 ? 1 : -1);
  }
});

// ---------- Egy nap ----------

let openedDay = null;
let dayPhotoUrls = [];

function openDay(day) {
  openedDay = day;
  renderDay();
  if (!$('day').open) $('day').showModal();
  $('day-body').scrollTop = 0;
}

function releaseDayPhotos() {
  dayPhotoUrls.forEach((url) => URL.revokeObjectURL(url));
  dayPhotoUrls = [];
}

function renderDay() {
  const day = openedDay;
  const drinks = entriesOn(day);
  releaseDayPhotos();
  $('day-title').textContent = formatDayLong(day);
  $('day-add').textContent = drinks.length ? 'Még egy kép ehhez a naphoz' : 'Kép hozzáadása ehhez a naphoz';

  if (!drinks.length) {
    $('day-body').replaceChildren(el('p', { className: 'day-empty', textContent: 'Erre a napra nincs mentett kép.' }));
    return;
  }

  $('day-body').replaceChildren(...drinks.map((entry) => {
    const name = flavorName(entry.flavorId);
    const img = el('img', { alt: name ? `Monster, ${name}` : 'Monster' });
    db.getPhoto(entry.id).then((blob) => {
      if (!blob || !img.isConnected) return;
      img.src = URL.createObjectURL(blob);
      dayPhotoUrls.push(img.src);
    }).catch(console.error);

    const edit = el('button', { className: 'btn small', textContent: name ? 'Íz módosítása' : 'Íz megadása' });
    edit.addEventListener('click', () => openComposer({ entry }));
    const remove = el('button', { className: 'btn small danger', textContent: 'Törlés' });
    remove.addEventListener('click', () => removeEntry(entry));

    return el('article', { className: 'drink' },
      img,
      el('div', { className: 'drink-info' },
        el('b', { textContent: name ?? 'Íz nélkül' }),
        el('span', { textContent: entry.takenAt ? formatTime(entry.takenAt) : '' })),
      el('div', { className: 'drink-actions' }, edit, remove));
  }));
}

async function removeEntry(entry) {
  const sure = await ask({
    title: 'Törlöd ezt a képet?',
    text: 'A kép és a hozzá tartozó bejegyzés véglegesen törlődik.',
    yes: 'Kép törlése',
  });
  if (!sure) return;
  try {
    await db.deleteEntry(entry.id);
  } catch (error) {
    console.error(error);
    toast('A törlés nem sikerült, próbáld újra.');
    return;
  }
  state.entries = state.entries.filter((e) => e.id !== entry.id);
  dropThumb(entry.id);
  renderAll();
  if (entriesOn(openedDay).length) renderDay();
  else $('day').close();
  toast('Kép törölve.');
}

// A close esemény késve érkezik; ha közben újra megnyílt az ablak, nem szabad hozzányúlni.
$('day').addEventListener('close', () => { if (!$('day').open) releaseDayPhotos(); });

// A mai napnál a kamera nyílik; korábbi naphoz meglévő képet is lehet választani.
$('day-add').addEventListener('click', () => {
  const day = openedDay;
  if (day === dayKey()) shootNow();
  else pickPhoto($('pick-gallery'), (file) => openComposer({ day, takenAt: null, file }));
});

// ---------- Fotózás és íz ----------

function pickPhoto(input, onFile) {
  input.value = '';
  input.onchange = () => { if (input.files[0]) onFile(input.files[0]); };
  input.click();
}

const shootNow = () =>
  pickPhoto($('pick-camera'), (file) => {
    const taken = new Date();
    openComposer({ day: dayKey(taken), takenAt: taken.getTime(), file });
  });

$('shoot').addEventListener('click', shootNow);

let draft = null; // { entry? , day, takenAt, image }
let previewUrl = null;

function setPreview(blob) {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = blob ? URL.createObjectURL(blob) : null;
  $('composer-photo').hidden = !blob;
  $('composer-busy').hidden = Boolean(blob);
  if (blob) $('composer-photo').src = previewUrl;
  else $('composer-photo').removeAttribute('src');
}

function openComposer({ entry = null, day = entry?.day, takenAt = null, file = null }) {
  draft = { entry, day, takenAt, image: null };
  $('composer-title').textContent = entry ? 'Íz módosítása' : formatDayLong(day);
  $('retake').hidden = Boolean(entry);
  $('flavor-input').value = entry ? flavorName(entry.flavorId) ?? '' : '';
  renderChips();
  setPreview(null);
  $('composer-save').disabled = !entry;
  if (!$('composer').open) $('composer').showModal();
  // Ne ugorjon fel rögtön a billentyűzet: legtöbbször elég egy mentett ízre bökni.
  $('composer-save').focus();
  if (file) loadPhoto(file);
  else db.getPhoto(entry.id).then((blob) => { if (draft?.entry === entry) setPreview(blob); }).catch(console.error);
}

async function loadPhoto(file) {
  const target = draft;
  const token = (target.token = Symbol('photo'));
  $('composer-save').disabled = true;
  setPreview(null);
  try {
    const image = await prepareImage(file);
    if (draft !== target || target.token !== token) return;
    target.image = image;
  } catch (error) {
    console.error(error);
    if (draft !== target || target.token !== token) return;
    toast('Ezt a képet nem sikerült megnyitni. Készíts egy újat.');
    if (!target.image) { closeComposer(); return; }
  }
  setPreview(new Blob([target.image.photo], { type: 'image/jpeg' }));
  $('composer-save').disabled = false;
}

function closeComposer() {
  draft = null;
  setPreview(null);
  $('composer').close();
}

async function dismissComposer() {
  if (draft && !draft.entry) {
    const discard = await ask({
      title: 'Elveted a képet?',
      text: 'Ez a kép még nincs elmentve.',
      yes: 'Kép elvetése',
    });
    if (!discard) return;
  }
  closeComposer();
}

$('retake').addEventListener('click', () => {
  const input = draft.day === dayKey() ? $('pick-camera') : $('pick-gallery');
  pickPhoto(input, (file) => { if (draft) loadPhoto(file); });
});
$('composer-close').addEventListener('click', dismissComposer);
$('composer').addEventListener('cancel', (e) => {
  if (e.target !== $('composer')) return;
  e.preventDefault();
  dismissComposer();
});
// Ha a böngésző a megelőzés ellenére bezárná (Android vissza gomb kétszer), ne maradjon félkész állapot.
$('composer').addEventListener('close', () => {
  if ($('composer').open) return;
  draft = null;
  setPreview(null);
});

function renderChips() {
  const typed = cleanName($('flavor-input').value);
  const exact = typed ? findFlavor(typed) : null;
  const saved = state.flavors.filter((f) => !f.archived).sort((a, b) => b.lastUsed - a.lastUsed);
  const needle = typed.toLocaleLowerCase('hu');
  const shown = typed && !exact ? saved.filter((f) => f.name.toLocaleLowerCase('hu').includes(needle)) : saved;

  $('chips').replaceChildren(...shown.map((flavor) => {
    const chip = el('button', { type: 'button', className: 'chip', textContent: flavor.name });
    const chosen = exact?.id === flavor.id;
    chip.setAttribute('aria-pressed', String(chosen));
    chip.addEventListener('click', () => {
      $('flavor-input').value = chosen ? '' : flavor.name;
      $('flavor-input').blur();
      const scroll = $('chips').scrollTop;
      renderChips();
      $('chips').scrollTop = scroll;
    });
    return chip;
  }));

  if (typed && (!exact || exact.archived)) $('flavor-hint').textContent = 'Új íz, mentéskor bekerül a listádba.';
  else if (!typed && saved.length) $('flavor-hint').textContent = 'Írj be egy újat, vagy válassz a korábbiakból.';
  else if (!typed) $('flavor-hint').textContent = 'Amit beírsz, legközelebb már választható lesz.';
  else $('flavor-hint').textContent = '';
}

$('flavor-input').addEventListener('input', renderChips);

$('composer-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if ($('composer-save').disabled || !draft) return;
  const { entry: original, day, takenAt, image } = draft;
  $('composer-save').disabled = true;

  const name = cleanName($('flavor-input').value);
  const flavor = name
    ? { ...(findFlavor(name) ?? { id: newId(), name }), lastUsed: Date.now(), archived: false }
    : null;
  const entry = {
    ...(original ?? { id: newId(), day, takenAt, createdAt: Date.now() }),
    flavorId: flavor?.id ?? null,
  };

  try {
    await db.saveEntry(entry, { photo: image?.photo, thumb: image?.thumb, flavor });
  } catch (error) {
    toast(saveError(error));
    $('composer-save').disabled = false;
    return;
  }

  state.entries = [...state.entries.filter((x) => x.id !== entry.id), entry];
  if (flavor) state.flavors = [...state.flavors.filter((f) => f.id !== flavor.id), flavor];
  closeComposer();
  if (!original) {
    showMonthOf(day);
    // Kérjük a böngészőt, hogy helyhiány esetén se törölje a képeket.
    navigator.storage?.persist?.().catch(() => {});
  }
  renderAll();
  if ($('day').open) renderDay();
  toast(original ? 'Íz módosítva.' : `Elmentve: ${formatDayShort(day)}`);
});

// ---------- Ízek ----------

let editedFlavor = null;

function renderFlavors() {
  const stats = new Map();
  for (const { flavorId, day } of state.entries) {
    if (!flavorId) continue;
    const s = stats.get(flavorId) ?? { count: 0, last: '' };
    stats.set(flavorId, { count: s.count + 1, last: day > s.last ? day : s.last });
  }
  const rows = state.flavors
    .filter((f) => !f.archived)
    .map((flavor) => ({ flavor, count: 0, last: '', ...stats.get(flavor.id) }))
    .sort((a, b) => b.count - a.count || a.flavor.name.localeCompare(b.flavor.name, 'hu'));

  $('flavors-summary').textContent = rows.length
    ? 'Ennyi dobozt ittál az egyes ízekből. Átnevezéshez vagy törléshez bökj az ízre.'
    : 'Még nincs mentett ízed. Az első kép mellé beírt íz itt fog megjelenni.';
  $('flavor-list').hidden = !rows.length;
  $('flavor-list').replaceChildren(...rows.map(({ flavor, count, last }) => {
    const row = el('button', { className: 'flavor-row' },
      el('b', { textContent: flavor.name }),
      el('span', { textContent: last ? `Utoljára: ${formatDayShort(last)}` : 'Most nincs hozzá kép' }),
      el('em', { textContent: count, ariaLabel: `${count} doboz` }));
    row.addEventListener('click', () => {
      editedFlavor = flavor;
      $('flavor-name').value = flavor.name;
      $('flavor-dialog').showModal();
    });
    return el('li', {}, row);
  }));
}

$('flavor-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = cleanName($('flavor-name').value);
  if (!name || !editedFlavor) return;
  const flavor = editedFlavor;
  const twin = state.flavors.find((f) => f.id !== flavor.id && sameName(f.name, name));

  try {
    if (twin) {
      const merge = await ask({
        title: `Összevonod ezzel: ${twin.name}?`,
        text: `Már van ilyen ízed. A(z) „${flavor.name}” képei is ehhez fognak tartozni.`,
        yes: 'Összevonás',
      });
      if (!merge) return;
      const kept = { ...twin, archived: false, lastUsed: Math.max(twin.lastUsed, flavor.lastUsed) };
      const moved = state.entries.filter((x) => x.flavorId === flavor.id).map((x) => ({ ...x, flavorId: twin.id }));
      await db.mergeFlavor(flavor.id, kept, moved);
      const movedById = new Map(moved.map((x) => [x.id, x]));
      state.entries = state.entries.map((x) => movedById.get(x.id) ?? x);
      state.flavors = [...state.flavors.filter((f) => f.id !== flavor.id && f.id !== twin.id), kept];
    } else {
      const renamed = { ...flavor, name };
      await db.saveFlavor(renamed);
      state.flavors = state.flavors.map((f) => (f.id === flavor.id ? renamed : f));
    }
  } catch (error) {
    toast(saveError(error));
    return;
  }
  $('flavor-dialog').close();
  renderAll();
});

$('flavor-delete').addEventListener('click', async () => {
  const flavor = editedFlavor;
  const used = state.entries.some((e) => e.flavorId === flavor.id);
  const sure = await ask({
    title: `Törlöd a listából: ${flavor.name}?`,
    text: used ? 'A korábbi képeknél megmarad, csak a választható ízek közül tűnik el.' : 'Később bármikor újra beírhatod.',
    yes: 'Íz törlése',
  });
  if (!sure) return;
  try {
    if (used) {
      const archived = { ...flavor, archived: true };
      await db.saveFlavor(archived);
      state.flavors = state.flavors.map((f) => (f.id === flavor.id ? archived : f));
    } else {
      await db.deleteFlavor(flavor.id);
      state.flavors = state.flavors.filter((f) => f.id !== flavor.id);
    }
  } catch (error) {
    toast(saveError(error));
    return;
  }
  $('flavor-dialog').close();
  renderAll();
});

// ---------- Recap ----------

// Melyik hónap recapje volt már megnyitva; ebből tudja az app, mikor kell magától felugrania.
const RECAP_SEEN = 'monster-naplo-recap-seen';
const seenRecap = () => localStorage.getItem(RECAP_SEEN);

function showRecap(month) {
  const recap = buildRecap(state.entries, month, dayKey());
  if (!recap) return;
  openRecap(recap, { flavorName, thumbImage });
  if (recap.finished && month > (seenRecap() ?? '')) localStorage.setItem(RECAP_SEEN, month);
}

function showPendingRecap() {
  if (document.hidden || document.querySelector('dialog[open]')) return;
  const month = pendingRecap(state.entries, dayKey(), seenRecap());
  if (month) showRecap(month);
}

function renderRecaps() {
  const current = monthOf(dayKey());
  $('recaps-summary').textContent =
    `Minden hónap végén magától elkészül, és a következő hónap első megnyitásakor felugrik. A mostani ${monthName(shiftMonth(current, 1))} 1-jén lesz kész.`;

  $('recap-list').replaceChildren(...recapMonths(state.entries).map((month) => {
    const recap = buildRecap(state.entries, month, dayKey());
    const [leader, tie] = recap.leaders;
    const favorite = leader && !tie ? flavorName(leader) : null;
    const pile = el('span', { className: 'pile' }, ...recap.entries.slice(-3).map((e) => {
      const frame = el('span', { className: 'frame' });
      frame.append(thumbImage(e.id));
      return frame;
    }));
    const row = el('button', { className: 'recap-row' },
      pile,
      el('span', { className: 'recap-text' },
        el('b', { textContent: `${monthName(month)} ${month.slice(0, 4)}` }),
        el('span', { textContent: [recap.finished ? '' : 'Eddig', `${recap.count} doboz`].filter(Boolean).join(' ') + (favorite ? `, főleg ${favorite}` : '') })),
      icon('i-next'));
    row.addEventListener('click', () => showRecap(month));
    return el('li', {}, row);
  }));
}

initRecap();

// ---------- Biztonsági mentés ----------

$('open-backup').addEventListener('click', () => {
  $('backup-create').disabled = !state.entries.length;
  $('backup').showModal();
});

$('backup-create').addEventListener('click', async () => {
  const button = $('backup-create');
  button.disabled = true;
  button.textContent = 'Mentés készül…';
  try {
    const blob = await createBackup(state.entries, state.flavors);
    const file = new File([blob], `monster-naplo-${dayKey()}.json`, { type: 'application/json' });
    await handOver(file);
  } catch (error) {
    console.error(error);
    toast('A mentés nem készült el, próbáld újra.');
  } finally {
    button.disabled = false;
    button.textContent = 'Mentés fájlba';
  }
});

/** iPhone-on a megosztás menüből lehet a Fájlokba menteni, máshol sima letöltés. */
async function handOver(file) {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  el('a', { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  toast('A mentés a letöltések közé került.');
}

$('backup-restore').addEventListener('click', () => {
  pickPhoto($('pick-backup'), async (file) => {
    try {
      const count = await restoreBackup(file, state.flavors, sameName);
      $('backup').close();
      toast(`${count} kép visszatöltve.`);
    } catch (error) {
      console.error(error);
      toast('Ez a fájl nem érvényes mentés, vagy megsérült.');
    }
    thumbUrls.forEach((_, id) => dropThumb(id));
    await loadState();
  });
});

// ---------- Indulás ----------

const VIEWS = ['log', 'stats', 'recaps', 'flavors'];

function showView(name) {
  for (const view of VIEWS) {
    $(`view-${view}`).hidden = view !== name;
    if (view === name) $(`tab-${view}`).setAttribute('aria-current', 'page');
    else $(`tab-${view}`).removeAttribute('aria-current');
  }
  window.scrollTo(0, 0);
}

$('tab-log').addEventListener('click', () => {
  // Ha már a naplóban vagy, a gomb visszavisz a mai hónapra.
  if (!$('view-log').hidden) {
    showMonthOf(dayKey());
    renderLog();
  }
  showView('log');
});
for (const view of ['stats', 'recaps', 'flavors']) $(`tab-${view}`).addEventListener('click', () => showView(view));

$('confirm-yes').addEventListener('click', () => $('confirm').close('yes'));
for (const button of document.querySelectorAll('[data-close]')) {
  button.addEventListener('click', () => button.closest('dialog').close());
}

function renderAll() {
  renderLog();
  renderStats($('stats'), { entries: state.entries, today: dayKey(), flavorName });
  renderRecaps();
  renderFlavors();
}

async function loadState() {
  [state.entries, state.flavors] = await Promise.all([db.allEntries(), db.allFlavors()]);
  renderAll();
}

// Ha az app éjfél után kerül újra előtérbe, a „ma” is lépjen tovább.
let renderedDay = dayKey();
document.addEventListener('visibilitychange', () => {
  if (document.hidden || renderedDay === dayKey()) return;
  const wasOnCurrentMonth = monthDayKey(state.year, state.month, 1).slice(0, 7) === renderedDay.slice(0, 7);
  renderedDay = dayKey();
  if (wasOnCurrentMonth) showMonthOf(renderedDay);
  renderAll();
  showPendingRecap();
});

renderAll();
loadState().then(showPendingRecap, (error) => {
  console.error(error);
  $('month-summary').textContent = 'A mentett képek nem olvashatók. Privát böngészőablakban az app nem tud menteni.';
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(console.error);
