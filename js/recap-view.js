// A havi recap: egymás mellé görgethető, teljes képernyős lapok.

import * as db from './db.js';
import { $, el } from './dom.js';
import { shiftMonth, weekdayOf } from './stats.js';
import { WEEKDAYS_ON, formatMonthDay, monthName, monthNameIn } from './dates.js';

const joinNames = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} és ${names.at(-1)}`);

let photoUrls = [];
let mosaic = null;

// ---------- Lapok ----------

function changeText({ change, month, finished }) {
  if (change === null) return '';
  const previous = shiftMonth(month, -1);
  const when = finished ? monthNameIn(previous) : `${monthName(previous)} azonos időszakában`;
  if (change === 0) return `Ugyanannyi, mint ${when}.`;
  return `${Math.abs(change)} dobozzal ${change > 0 ? 'több' : 'kevesebb'}, mint ${when}.`;
}

function totalSlide(recap, { thumbImage }) {
  const grid = el('div', { className: 'mosaic' }, ...recap.entries.map((e) => {
    const frame = el('span', { className: 'frame' });
    frame.append(thumbImage(e.id));
    return frame;
  }));
  mosaic = grid;
  return el('section', { className: 'slide' },
    grid,
    el('p', { className: 'big' }, el('b', { textContent: recap.count }), ' doboz'),
    el('p', { textContent: [`${recap.dayCount} napon ittál.`, changeText(recap)].filter(Boolean).join(' ') }));
}

function flavorSlide(recap, { flavorName }) {
  const { flavors, leaders, count, newFlavors } = recap;
  if (!flavors.length) return null;
  const name = (id) => flavorName(id) ?? 'Törölt íz';

  const latest = recap.entries.findLast((e) => leaders.includes(e.flavorId));
  const img = el('img', { alt: '' });
  db.getPhoto(latest.id).then((blob) => {
    if (!blob || !img.isConnected) return;
    img.src = URL.createObjectURL(blob);
    photoUrls.push(img.src);
  }).catch(console.error);

  let label = 'A hónap íze';
  let title = name(leaders[0]);
  let text = flavors.length === 1 && flavors[0].count === count
    ? (recap.finished ? 'Egész hónapban csak ezt ittad.' : 'Eddig csak ezt ittad.')
    : `${count} dobozból ${flavors[0].count} ilyen volt.`;
  if (leaders.length === 2) {
    label = 'Holtverseny';
    title = joinNames(leaders.map(name));
    text = `Mindkettőből ${flavors[0].count} doboz fogyott.`;
  } else if (leaders.length > 2) {
    label = 'Nincs egyedüli kedvenc';
    title = `${flavors.length} különböző íz`;
    text = `Holtversenyben az élen: ${joinNames(leaders.slice(0, 4).map(name))}${leaders.length > 4 ? ' és mások' : ''}.`;
  }

  const runnersUp = leaders.length === 1 ? flavors.slice(1, 3) : [];
  const more = [
    runnersUp.length ? `Utána: ${runnersUp.map((f) => `${name(f.id)} (${f.count})`).join(', ')}.` : '',
    newFlavors.length ? `Először ittad: ${joinNames(newFlavors.slice(0, 4).map(name))}${newFlavors.length > 4 ? ' és mások' : ''}.` : '',
  ].filter(Boolean);

  return el('section', { className: 'slide' },
    el('div', { className: 'portrait' }, el('span', { className: 'frame' }, img)),
    el('p', { className: 'label', textContent: label }),
    el('p', { className: title.length > 22 ? 'title long' : 'title', textContent: title }),
    el('p', { textContent: text }),
    ...more.map((line) => el('p', { textContent: line })));
}

function rhythmSlide(recap) {
  const blanks = Array.from({ length: weekdayOf(`${recap.month}-01`) }, () => el('span'));
  const cans = recap.perDay.map((n) => el('span', { className: n ? 'mini full' : 'mini', textContent: n > 1 ? n : '' }));
  const calendar = el('div', { className: 'mini-grid' }, ...blanks, ...cans);
  calendar.setAttribute('aria-hidden', 'true');

  const facts = [
    recap.favoriteWeekdays.length ? ['Leggyakrabban', joinNames(recap.favoriteWeekdays.map((i) => WEEKDAYS_ON[i]))] : null,
    recap.peak ? ['Csúcsnap', `${formatMonthDay(recap.peak.day)}, ${recap.peak.count} doboz`] : null,
    recap.streak > 1 ? ['Leghosszabb sorozat', `${recap.streak} nap egymás után`] : null,
    recap.break ? ['Leghosszabb szünet', `${recap.break} nap`] : null,
    !recap.break && recap.dayCount > 1 ? ['Leghosszabb szünet', 'Egy nap sem maradt ki'] : null,
  ].filter(Boolean);

  return el('section', { className: 'slide' },
    calendar,
    el('dl', { className: 'facts' }, ...facts.map(([term, value]) =>
      el('div', {}, el('dt', { textContent: term }), el('dd', { textContent: value })))));
}

// ---------- Lapozás ----------

const track = () => $('recap-track');
const slideIndex = () => Math.round(track().scrollLeft / Math.max(1, track().clientWidth));

function updateProgress() {
  const last = track().children.length - 1;
  const index = Math.min(last, Math.max(0, slideIndex()));
  [...$('recap-progress').children].forEach((dot, i) => dot.classList.toggle('on', i <= index));
  $('recap-next').textContent = index === last ? 'Kész' : 'Tovább';
}

/** A képek akkora dobozokban jelennek meg, hogy a hónap összes fotója kiférjen egyszerre. */
function fitMosaic() {
  if (!mosaic?.isConnected) return;
  const gap = 8;
  const { clientWidth: width, clientHeight: height } = mosaic;
  const n = mosaic.children.length;
  let best = 0;
  for (let cols = 1; cols <= n; cols += 1) {
    const rows = Math.ceil(n / cols);
    const size = Math.min((width - gap * (cols - 1)) / cols, ((height - gap * (rows - 1)) / rows) * (2 / 3));
    best = Math.max(best, size);
  }
  mosaic.style.setProperty('--can', `${Math.floor(Math.min(best, 190))}px`);
}

export function openRecap(recap, helpers) {
  $('recap-title').textContent = recap.finished ? monthName(recap.month) : `${monthName(recap.month)} eddig`;
  const slides = [totalSlide(recap, helpers), flavorSlide(recap, helpers), rhythmSlide(recap)].filter(Boolean);
  slides.forEach((slide, i) => {
    slide.setAttribute('role', 'group');
    slide.setAttribute('aria-label', `${i + 1}. lap, összesen ${slides.length}`);
  });
  track().replaceChildren(...slides);
  $('recap-progress').replaceChildren(...slides.map(() => el('span')));
  if (!$('recap').open) $('recap').showModal();
  track().scrollLeft = 0;
  track().focus();
  fitMosaic();
  updateProgress();
}

export function initRecap() {
  track().addEventListener('scroll', updateProgress, { passive: true });
  new ResizeObserver(fitMosaic).observe(track());
  $('recap-next').addEventListener('click', () => {
    const next = slideIndex() + 1;
    if (next >= track().children.length) {
      $('recap').close();
      return;
    }
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    track().scrollTo({ left: next * track().clientWidth, behavior: still ? 'auto' : 'smooth' });
  });
  $('recap').addEventListener('close', () => {
    if ($('recap').open) return;
    photoUrls.forEach((url) => URL.revokeObjectURL(url));
    photoUrls = [];
    track().replaceChildren();
  });
}
