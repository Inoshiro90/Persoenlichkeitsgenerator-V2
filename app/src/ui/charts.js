// Diagramme der Bereiche: Leiste zwischen zwei Polen und Radialdiagramm. Beide zeigen nur gewürfelte Stufen, beim Temperament deren Mittelwerte.
import { t } from '../core/text.js';
import { h } from './dom.js';

const HEXACO = 1, VALUES = 2, FACTORS = ['H', 'E', 'X', 'A', 'C', 'O'];
const CIRCLE = ['DE', 'HA', 'ST', 'HE', 'LE', 'DO', 'RE', 'AN', 'SP', 'SG', 'TR', 'KR', 'KZ', 'DM', 'VE', 'FS', 'GE', 'NA', 'TO', 'OB'];   // Wertekreis nach Schwartz, Objektivität beim Universalismus

/** Achsen des Radialdiagramms mit Platz von 1 (stark negativ) bis 6 (stark positiv). Leer, wenn der Bereich keines bekommt. */
export function axes({ id, traits }, levelOf, levels) {
  const place = trait => levels.findIndex(l => l.level === levelOf(trait)) + 1;
  if (id === HEXACO) return FACTORS.map(factor => {
    const places = traits.filter(trait => trait.id.startsWith(factor)).map(trait => place(trait.id)), mean = places.reduce((a, b) => a + b, 0) / places.length;
    return { name: t(`factor.${factor}`), place: mean, value: t('chart.mean', { mean: mean.toLocaleString('de', { maximumFractionDigits: 2 }) }) };
  });
  if (id !== VALUES && (traits.length < 3 || traits.length > 9)) return [];
  const order = id === VALUES ? CIRCLE.map(key => traits.find(trait => trait.id === key)) : traits;
  return order.map(trait => ({ name: trait.name, place: place(trait.id), value: t(`level.${levelOf(trait.id)}`) }));
}

/** Leiste zwischen den stärksten Adjektiven beider Seiten, gefüllt von der Mitte bis zur Stufe. */
export function poles(ends, level, levels) {
  const at = levels.findIndex(l => l.level === level) / (levels.length - 1) * 100;
  return h('div', { class: 'poles', role: 'img', 'aria-label': t('chart.poles', { left: ends[0], right: ends[1], level: t(`level.${level}`) }) },
    h('div', { class: 'line' }, h('i', { class: 'reach', style: `left: ${Math.min(at, 50)}%; width: ${Math.abs(at - 50)}%` }), h('i', { class: 'new', style: `left: ${at}%` })),
    h('div', { class: 'ends' }, ends.map(end => h('span', {}, end))));
}

/** Radialdiagramm. Die Achsen tragen Nummern, weil lange Namen auf dem Smartphone nicht daneben passen, die Liste nennt Namen und Werte. */
export function radar(area, levelOf, levels) {
  const list = axes(area, levelOf, levels);
  if (!list.length) return null;
  const point = (n, place) => { const angle = n / list.length * 2 * Math.PI, r = place / levels.length * 100; return [Math.sin(angle) * r, -Math.cos(angle) * r].map(x => x.toFixed(1)); };
  const ring = place => list.map((_, n) => point(n, place)).join(' ');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '-120 -120 240 240');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = [   // nur Zahlen, keine Texte
    ...levels.map((_, i) => `<polygon class="grid" points="${ring(i + 1)}"/>`),
    ...list.map((_, n) => { const [x, y] = point(n, levels.length); return `<line class="grid" x2="${x}" y2="${y}"/>`; }),
    `<polygon class="middle" points="${ring((levels.length + 1) / 2)}"/>`,
    `<polygon class="shape-area" points="${list.map(({ place }, n) => point(n, place)).join(' ')}"/>`,
    ...list.map(({ place }, n) => { const [x, y] = point(n, place); return `<circle cx="${x}" cy="${y}" r="4"/>`; }),
    ...list.map((_, n) => { const [x, y] = point(n, levels.length * 1.11); return `<text x="${x}" y="${y}">${n + 1}</text>`; }),
  ].join('');
  return h('section', { class: 'radar' }, h('h3', {}, t('chart.title')), svg,
    h('ol', {}, list.map(({ name, value }) => h('li', {}, h('div', { class: 'row' }, h('span', {}, name), h('span', { class: 'meta' }, value))))),
    h('p', { class: 'meta' }, t('chart.hint')), area.id === HEXACO && h('p', { class: 'meta' }, t('chart.meanHint')));
}
