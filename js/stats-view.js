import { el } from './dom.js';
import { barList, columnChart } from './charts.js';
import { DAY_PARTS, overview, shiftMonth } from './stats.js';
import { WEEKDAYS, WEEKDAYS_SHORT, monthName, monthNameIn } from './dates.js';

const decimal = new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 1 });
const TOP_FLAVORS = 5;

const section = (title, note, ...content) =>
  el('section', { className: 'stat-section' },
    el('h2', { textContent: title }),
    ...(note ? [el('p', { className: 'note', textContent: note })] : []),
    ...content);

const tile = (label, value, note = '') =>
  el('div', {},
    el('dt', { textContent: label }),
    el('dd', {}, value, ...(note ? [el('small', { textContent: note })] : [])));

const withStrongMax = (values) => {
  const max = Math.max(...values);
  return values.map((value) => ({ value, strong: value > 0 && value === max }));
};

function changeText(change, month) {
  const before = monthName(shiftMonth(month, -1));
  if (change === 0) return `Ugyanannyi, mint ${before} azonos időszakában.`;
  return `${Math.abs(change)} dobozzal ${change > 0 ? 'több' : 'kevesebb'}, mint ${before} azonos időszakában.`;
}

const lastText = (days) => {
  if (days === 0) return 'Ma ittál utoljára.';
  return days === 1 ? 'Tegnap ittál utoljára.' : `${days} napja ittál utoljára.`;
};

export function renderStats(root, { entries, today, flavorName }) {
  const o = overview(entries, today);
  if (!o) {
    root.replaceChildren(el('p', { className: 'summary', textContent: 'Az első kép után itt jelennek meg a számaid.' }));
    return;
  }

  const weekdays = withStrongMax(o.weekdays);
  const dayParts = withStrongMax(o.dayParts);
  const timed = o.dayParts.reduce((a, b) => a + b, 0);
  const flavors = o.flavors.slice(0, TOP_FLAVORS);

  root.replaceChildren(
    el('div', { className: 'hero' },
      el('p', { className: 'hero-number' }, el('b', { textContent: o.monthCount }), ` doboz ${monthNameIn(o.month)}`),
      el('p', { textContent: [o.monthChange === null ? '' : changeText(o.monthChange, o.month), lastText(o.sinceLast)].filter(Boolean).join(' ') })),

    el('dl', { className: 'tiles' },
      tile('Összesen', o.total, ' doboz'),
      o.perWeek === null ? tile('Heti átlag', '–', ' egy hét után') : tile('Heti átlag', decimal.format(o.perWeek), ' doboz'),
      tile('Leghosszabb sorozat', o.streak, ' nap'),
      tile('Leghosszabb szünet', o.break, ' nap')),

    ...(o.months.length > 1 ? [section('Havonta', '', columnChart(o.months.map(({ month, count }, i) => ({
      label: monthName(month).slice(0, 3),
      sub: i === 0 || month.endsWith('-01') ? month.slice(0, 4) : '',
      value: count,
      strong: month === o.month,
      spoken: `${month.slice(0, 4)}. ${monthName(month)}: ${count} doboz`,
    }))))] : []),

    section('A hét napjai', '', columnChart(weekdays.map((d, i) => ({
      ...d, label: WEEKDAYS_SHORT[i], spoken: `${WEEKDAYS[i]}: ${d.value} doboz`,
    })))),

    ...(timed ? [section('Napszakok', 'A fotózás ideje alapján.', columnChart(dayParts.map((d, i) => {
      const { name, from, to } = DAY_PARTS[i];
      return { ...d, label: name, sub: `${from}–${to}`, spoken: `${name}, ${from} és ${to} óra között: ${d.value} doboz` };
    })))] : []),

    ...(flavors.length ? [section('Legtöbbet ivott ízek', '', barList(flavors.map((f) => ({
      label: flavorName(f.id) ?? 'Törölt íz', value: f.count, strong: f.count === flavors[0].count,
    }))))] : []),
  );
}
