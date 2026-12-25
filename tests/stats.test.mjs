// Futtatás: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  buildRecap, diffDays, longestBreak, longestStreak, overview, pendingRecap, recapMonths, shiftMonth, weekdayOf,
} from '../js/stats.js';

let n = 0;
const drink = (day, flavorId = null, hour = null) => ({
  id: `e${(n += 1)}`, day, flavorId, createdAt: n,
  takenAt: hour === null ? null : new Date(`${day}T${String(hour).padStart(2, '0')}:30:00`).getTime(),
});

test('naptári segédek évhatáron és óraátállításkor', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2027-01', -1), '2026-12');
  assert.equal(diffDays('2026-03-28', '2026-03-30'), 2);
  assert.equal(diffDays('2026-10-24', '2026-10-26'), 2);
  assert.equal(diffDays('2028-02-28', '2028-03-01'), 2);
  assert.equal(weekdayOf('2026-12-25'), 4); // péntek
  assert.equal(weekdayOf('2026-12-27'), 6); // vasárnap
});

test('sorozat és szünet', () => {
  assert.equal(longestStreak([]), 0);
  assert.equal(longestStreak(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-05']), 3);
  assert.equal(longestBreak(['2026-12-01']), 0);
  assert.equal(longestBreak(['2026-12-01', '2026-12-02', '2026-12-06']), 3);
  assert.equal(longestBreak(['2026-12-10'], { after: '2026-11-30', before: '2027-01-01' }), 21);
});

test('áttekintés: üres napló és az első nap', () => {
  assert.equal(overview([], '2026-12-25'), null);
  const o = overview([drink('2026-12-25', 'a', 8)], '2026-12-25');
  assert.equal(o.total, 1);
  assert.equal(o.perWeek, null);
  assert.equal(o.monthChange, null);
  assert.equal(o.break, 0);
  assert.equal(o.sinceLast, 0);
  assert.deepEqual(o.months, [{ month: '2026-12', count: 1 }]);
  assert.deepEqual(o.dayParts, [1, 0, 0, 0, 0]);
});

test('áttekintés: az előző hónap azonos időszakával vet össze', () => {
  const entries = [
    drink('2026-11-02'), drink('2026-11-05'), drink('2026-11-28'),
    drink('2026-12-01'), drink('2026-12-01'), drink('2026-12-08', null, 23), drink('2026-12-09', null, 2),
  ];
  const o = overview(entries, '2026-12-12');
  assert.equal(o.monthCount, 4);
  assert.equal(o.monthChange, 2); // november 12-ig csak 2 volt, a 28-i nem számít
  assert.equal(o.sinceLast, 3);
  assert.equal(o.break, 22);
  assert.equal(o.dayParts[4], 2);
  assert.ok(Math.abs(o.perWeek - (7 / 41) * 7) < 1e-9);
});

test('legfeljebb 12 hónap látszik', () => {
  const o = overview([drink('2024-01-01'), drink('2026-12-01')], '2026-12-02');
  assert.equal(o.months.length, 12);
  assert.equal(o.months[0].month, '2026-01');
});

test('recap: lezárt hónap', () => {
  const entries = [
    drink('2026-10-30', 'a'), drink('2026-11-03', 'a'),
    drink('2026-12-31', 'b'), drink('2026-12-04', 'a'), drink('2026-12-04', 'b'), drink('2026-12-05', 'b'), drink('2026-12-11', null),
  ];
  const r = buildRecap(entries, '2026-12', '2027-01-01');
  assert.equal(r.finished, true);
  assert.equal(r.count, 5);
  assert.equal(r.dayCount, 4);
  assert.equal(r.change, 4);
  assert.equal(r.perDay.length, 31);
  assert.deepEqual(r.leaders, ['b']);
  assert.deepEqual(r.newFlavors, ['b']);
  assert.deepEqual(r.favoriteWeekdays, [4]); // péntek: 4., 4., 11.
  assert.deepEqual(r.peak, { day: '2026-12-04', count: 2 });
  assert.equal(r.streak, 2);
  assert.equal(r.break, 19);
  assert.equal(r.entries[0].day, '2026-12-04');
});

test('recap: az első, csonka hónap nem hasonlít és nem hív mindent újnak', () => {
  const entries = [drink('2026-12-25', 'a'), drink('2026-12-28', 'b')];
  const first = buildRecap(entries, '2026-12', '2027-01-01');
  assert.equal(first.change, null);
  assert.deepEqual(first.newFlavors, []);
  assert.deepEqual(first.leaders, ['a', 'b']);
  assert.equal(first.peak, null);
  assert.deepEqual(first.favoriteWeekdays, []);
  assert.equal(first.break, 3); // dec. 29–31., a 25-e előtti napok nem számítanak
  // januárban a dec. 25-én kezdett napló még nem összevethető
  assert.equal(buildRecap([...entries, drink('2027-01-02')], '2027-01', '2027-02-01').change, null);
  assert.equal(buildRecap(entries, '2026-11', '2027-01-01'), null);
});

test('recap: folyamatban lévő hónap', () => {
  const r = buildRecap([drink('2026-12-01'), drink('2026-12-03')], '2026-12', '2026-12-10');
  assert.equal(r.finished, false);
  assert.equal(r.break, 6);
  assert.deepEqual(r.flavors, []);
  assert.deepEqual(r.leaders, []);
});

test('automatikus recap: egyszer, a legutóbbi lezárt hónapról', () => {
  const entries = [drink('2026-10-01'), drink('2026-12-25'), drink('2027-01-01')];
  assert.deepEqual(recapMonths(entries), ['2027-01', '2026-12', '2026-10']);
  assert.equal(pendingRecap(entries, '2026-12-31', '2026-10'), null);
  assert.equal(pendingRecap(entries, '2027-01-01', '2026-10'), '2026-12');
  assert.equal(pendingRecap(entries, '2027-01-01', null), '2026-12');
  assert.equal(pendingRecap(entries, '2027-01-15', '2026-12'), null);
  assert.equal(pendingRecap([], '2027-01-01', null), null);
});

test('az offline gyorsítótár minden JS és CSS fájlt tartalmaz', () => {
  const root = new URL('../', import.meta.url);
  const sw = readFileSync(new URL('sw.js', root), 'utf8');
  for (const dir of ['js', 'css']) {
    for (const file of readdirSync(new URL(`${dir}/`, root))) assert.ok(sw.includes(`'./${dir}/${file}'`), `${dir}/${file}`);
  }
});
