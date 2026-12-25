// Tiszta számítások a bejegyzésekből: nincs bennük DOM és adatbázis, ezért külön tesztelhetők.
// A nap mindig "ÉÉÉÉ-HH-NN", a hónap "ÉÉÉÉ-HH" kulcs, a hét hétfővel (0) kezdődik.

const DAY_MS = 86_400_000;

// UTC-ben számolunk, hogy az óraátállítás napja se csússzon el.
const toUtc = (day) => {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};

export const monthOf = (day) => day.slice(0, 7);
export const diffDays = (from, to) => Math.round((toUtc(to) - toUtc(from)) / DAY_MS);
export const shiftDay = (day, step) => new Date(toUtc(day) + step * DAY_MS).toISOString().slice(0, 10);
export const shiftMonth = (month, step) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + step, 1)).toISOString().slice(0, 7);
};
export const weekdayOf = (day) => (new Date(toUtc(day)).getUTCDay() + 6) % 7;

const uniqueDays = (entries) => [...new Set(entries.map((e) => e.day))].sort();

/** Leghosszabb egymást követő napsor, amikor minden nap volt ivás. */
export function longestStreak(days) {
  let best = 0;
  let current = 0;
  days.forEach((day, i) => {
    current = i && diffDays(days[i - 1], day) === 1 ? current + 1 : 1;
    best = Math.max(best, current);
  });
  return best;
}

/** Leghosszabb ivás nélküli időszak napokban. `after` és `before` kizárt határnapok. */
export function longestBreak(days, { after, before } = {}) {
  const marks = [after, ...days, before].filter(Boolean);
  let best = 0;
  for (let i = 1; i < marks.length; i += 1) best = Math.max(best, diffDays(marks[i - 1], marks[i]) - 1);
  return best;
}

function countByWeekday(entries) {
  const counts = Array(7).fill(0);
  for (const e of entries) counts[weekdayOf(e.day)] += 1;
  return counts;
}

export function rankFlavors(entries) {
  const counts = new Map();
  for (const { flavorId } of entries) if (flavorId) counts.set(flavorId, (counts.get(flavorId) ?? 0) + 1);
  return [...counts].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count);
}

export const DAY_PARTS = [
  { name: 'Reggel', from: 5, to: 9 },
  { name: 'Délelőtt', from: 9, to: 12 },
  { name: 'Délután', from: 12, to: 18 },
  { name: 'Este', from: 18, to: 22 },
  { name: 'Éjjel', from: 22, to: 5 },
];

function countByDayPart(entries) {
  const counts = DAY_PARTS.map(() => 0);
  for (const { takenAt } of entries) {
    if (!takenAt) continue;
    const hour = new Date(takenAt).getHours();
    const index = DAY_PARTS.findIndex(({ from, to }) => (from < to ? hour >= from && hour < to : hour >= from || hour < to));
    counts[index] += 1;
  }
  return counts;
}

/**
 * Hány dobozzal volt több (vagy kevesebb) az előző hónaphoz képest.
 * null, ha nincs értelme összevetni: a naplózás az előző hónapban még el sem kezdődött,
 * vagy csak az első hete után indult, így az a hónap csonka.
 */
function changeFromPreviousMonth(entries, month, firstDay, untilDate) {
  const previous = shiftMonth(month, -1);
  if (firstDay > `${previous}-07`) return null;
  const upTo = (m) => entries.filter((e) => monthOf(e.day) === m && (!untilDate || e.day.slice(8) <= untilDate)).length;
  return upTo(month) - upTo(previous);
}

export function overview(entries, today) {
  if (!entries.length) return null;
  const days = uniqueDays(entries);
  const first = days[0];
  const last = days.at(-1);
  const month = monthOf(today);
  const loggedDays = diffDays(first, today) + 1;

  const perMonth = new Map();
  for (const e of entries) perMonth.set(monthOf(e.day), (perMonth.get(monthOf(e.day)) ?? 0) + 1);
  const [fy, fm] = first.split('-').map(Number);
  const [ty, tm] = today.split('-').map(Number);
  // A naplózás kezdete előtti hónapok nem nullák, hanem ismeretlenek, ezért nem jelennek meg.
  const shown = Math.min(12, Math.max(1, (ty - fy) * 12 + tm - fm + 1));
  const months = Array.from({ length: shown }, (_, i) => {
    const key = shiftMonth(month, i - shown + 1);
    return { month: key, count: perMonth.get(key) ?? 0 };
  });

  return {
    total: entries.length,
    month,
    monthCount: perMonth.get(month) ?? 0,
    monthChange: changeFromPreviousMonth(entries, month, first, today.slice(8)),
    sinceLast: Math.max(0, diffDays(last, today)),
    perWeek: loggedDays >= 7 ? (entries.length / loggedDays) * 7 : null,
    streak: longestStreak(days),
    // A mai nap még nem telt el, ezért nem számít bele a szünetbe.
    break: longestBreak(days, { before: today > last ? today : undefined }),
    months,
    weekdays: countByWeekday(entries),
    dayParts: countByDayPart(entries),
    flavors: rankFlavors(entries),
  };
}

/** Azok a hónapok, amikhez van recap, a legfrissebbel kezdve. */
export const recapMonths = (entries) => [...new Set(entries.map((e) => monthOf(e.day)))].sort().reverse();

/** A legutóbbi lezárt hónap, ha a recapje még nem volt megnyitva. */
export function pendingRecap(entries, today, seen) {
  const latest = recapMonths(entries).find((month) => month < monthOf(today));
  return latest && latest > (seen ?? '') ? latest : null;
}

export function buildRecap(entries, month, today) {
  const own = entries
    .filter((e) => monthOf(e.day) === month)
    .sort((a, b) => (a.day === b.day ? a.createdAt - b.createdAt : a.day < b.day ? -1 : 1));
  if (!own.length) return null;

  const finished = month < monthOf(today);
  const days = uniqueDays(own);
  const firstEver = uniqueDays(entries)[0];
  const firstOfMonth = `${month}-01`;
  const firstOfNext = `${shiftMonth(month, 1)}-01`;

  const perDay = Array(diffDays(firstOfMonth, firstOfNext)).fill(0);
  for (const e of own) perDay[Number(e.day.slice(8)) - 1] += 1;
  const peak = Math.max(...perDay);

  const weekdays = countByWeekday(own);
  const topWeekday = Math.max(...weekdays);
  const favoriteWeekdays = weekdays.flatMap((count, i) => (count === topWeekday ? [i] : []));

  const earliest = new Map();
  for (const { flavorId, day } of entries) {
    if (flavorId && !(earliest.get(flavorId) <= day)) earliest.set(flavorId, day);
  }
  const flavors = rankFlavors(own);

  return {
    month,
    finished,
    entries: own,
    count: own.length,
    dayCount: days.length,
    change: changeFromPreviousMonth(entries, month, firstEver, finished ? null : today.slice(8)),
    perDay,
    flavors,
    leaders: flavors.filter((f) => f.count === flavors[0].count).map((f) => f.id),
    // Az első naplózott hónapban minden íz új lenne, ott nincs értelme kiírni.
    newFlavors: monthOf(firstEver) === month ? [] : flavors.filter((f) => monthOf(earliest.get(f.id)) === month).map((f) => f.id),
    favoriteWeekdays: topWeekday >= 2 && favoriteWeekdays.length <= 2 ? favoriteWeekdays : [],
    peak: peak >= 2 ? { day: `${month}-${String(perDay.indexOf(peak) + 1).padStart(2, '0')}`, count: peak } : null,
    streak: longestStreak(days),
    break: longestBreak(days, {
      // A naplózás kezdete előtti napokról nem tudunk semmit, azok nem számítanak szünetnek.
      after: monthOf(firstEver) === month ? undefined : shiftDay(firstOfMonth, -1),
      before: finished ? firstOfNext : today,
    }),
  };
}
