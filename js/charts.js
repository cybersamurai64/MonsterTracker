// Két egyszerű diagram. Minden érték ki van írva a jel mellé, ezért nem kell hozzájuk tengely vagy buborék,
// a képernyőolvasó pedig sima listaként olvassa fel őket.

import { el } from './dom.js';

const hidden = (node) => { node.setAttribute('aria-hidden', 'true'); return node; };
const spoken = (text) => el('span', { className: 'sr-only', textContent: text });

/** Oszlopok. items: [{ label, sub?, value, spoken, strong? }] */
export function columnChart(items) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return el('ol', { className: 'columns' }, ...items.map((item) => {
    const bar = el('span', { className: 'col-bar' });
    bar.style.height = `${(item.value / max) * 100}%`;
    const plot = hidden(el('span', { className: 'col-plot' }, el('span', { className: 'col-value', textContent: item.value || '' }), bar));
    const label = hidden(el('span', { className: 'col-label', textContent: item.label }));
    if (item.sub) label.append(el('small', { textContent: item.sub }));
    return el('li', { className: item.strong ? 'strong' : '' }, spoken(item.spoken), plot, label);
  }));
}

/** Fekvő sávok névvel. items: [{ label, value, strong? }] */
export function barList(items) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return el('ol', { className: 'bars' }, ...items.map((item) => {
    const bar = el('span', { className: 'bar-fill' });
    bar.style.setProperty('--share', item.value / max);
    return el('li', { className: item.strong ? 'strong' : '' },
      el('span', { className: 'bar-name', textContent: item.label }),
      el('span', { className: 'bar-track' }, bar, el('span', { className: 'bar-value', textContent: item.value })));
  }));
}
