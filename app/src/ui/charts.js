// Diagramme eines Bereichs: Leisten zwischen zwei Polen und Radialdiagramme. Beide zeigen gewürfelte Stufen, nur die Übersicht des Temperaments zeigt Mittelwerte.
import { t } from '../core/text.js';
import { sorted } from '../domain/analysis.js';
import { h } from './dom.js';

const HEXACO = 1, VALUES = 2, FACTORS = ['H', 'E', 'X', 'A', 'C', 'O'], STEPS = 6;
const CIRCLE = ['DE', 'HA', 'ST', 'HE', 'LE', 'DO', 'RE', 'AN', 'SP', 'SG', 'TR', 'KR', 'KZ', 'DM', 'VE', 'FS', 'GE', 'NA', 'TO', 'OB'];   // Wertekreis nach Schwartz, Objektivität beim Universalismus

/** Platz einer Stufe von 1 (stark negativ) bis 6 (stark positiv). */
const place = level => (level < 0 ? level + 4 : level + 3);
const average = values => values.reduce((a, b) => a + b, 0) / values.length;
const numbered = items => items.map((item, i) => ({ ...item, n: i + 1 }));

/** Leiste mit einem Segment je Stufe, gefüllt von der Mitte bis zur erreichten. `before` markiert zusätzlich eine frühere Stufe. */
export function steps(level, before) {
  const at = place(level), middle = STEPS / 2, on = step => (level > 0 ? step > middle && step <= at : step <= middle && step >= at);
  return h('div', { class: 'steps', 'data-level': level, 'aria-hidden': 'true' }, Array.from({ length: STEPS }, (_, i) => i + 1).map(step =>
    h('i', { class: [on(step) && 'on', step === at && 'at', before && before !== level && step === place(before) && 'was'].filter(Boolean).join(' ') })));
}

/** Leiste zwischen den stärksten Adjektiven beider Seiten, im Vergleich mit beiden Stufen. */
const poles = (ends, level, before) => h('div', { class: 'poles', role: 'img', 'aria-label': t(before ? 'chart.polesBoth' : 'chart.poles', { left: ends[0], right: ends[1], level: t(`level.${level}`), before: before && t(`level.${before}`) }) },
  steps(level, before), h('div', { class: 'ends' }, ends.map(end => h('span', {}, end))));

/** Radialdiagramm. Die Achsen tragen die Nummern der Liste darunter, weil lange Namen auf dem Smartphone nicht daneben passen. Herausgefilterte haben keine Nummer. `before` zeichnet gestrichelt einen zweiten Stand. */
function radar(places, shown = places.map((_, i) => i + 1), before = null) {
  const point = (i, distance) => { const angle = i / places.length * 2 * Math.PI, r = distance / STEPS * 100; return [Math.sin(angle) * r, -Math.cos(angle) * r].map(x => x.toFixed(1)); };
  const ring = distance => places.map((_, i) => point(i, distance)).join(' ');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '-125 -125 250 250');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = [   // nur Zahlen, keine Texte
    ...Array.from({ length: STEPS }, (_, i) => `<polygon class="grid" points="${ring(i + 1)}"/>`),
    ...places.map((_, i) => { const [x, y] = point(i, STEPS); return `<line class="grid" x2="${x}" y2="${y}"/>`; }),
    `<polygon class="middle" points="${ring((STEPS + 1) / 2)}"/>`,
    before && `<polygon class="was" points="${before.map((p, i) => point(i, p)).join(' ')}"/>`,
    `<polygon class="reached" points="${places.map((p, i) => point(i, p)).join(' ')}"/>`,
    ...places.map((p, i) => { const [x, y] = point(i, p); return `<circle cx="${x}" cy="${y}" r="4"/>`; }),
    ...shown.map(n => { const [x, y] = point(n - 1, STEPS * 1.15); return `<text x="${x}" y="${y}">${n}</text>`; }),
  ].filter(Boolean).join('');
  return svg;
}

/** Alle Diagramme eines Bereichs. `results` sind Stufe und Summe je Eigenschaft, `ends` liefert die Adjektive der Pole, `fits` den Filter. Mit `before`, den Ergebnissen eines zweiten Stands, zeigen sie den Vergleich, `word` nennt dann beide Adjektive. */
export function areaCharts({ id, traits }, { results, before, adjective, word = adjective, ends, fits, sort }) {
  const items = traits.map(trait => ({ ...trait, ...results[trait.id] })), chart = (...content) => h('section', { class: 'chart' }, content);
  /** Radialdiagramm, wo es lesbar ist, und darunter je Eigenschaft Name, Adjektiv und Leiste. */
  const part = (all, title, round) => {
    const own = numbered(all), kept = sorted(own.filter(fits), sort);
    return kept.length > 0 && chart(title && h('h3', {}, title), round && radar(own.map(x => place(x.level)), kept.map(x => x.n), before && own.map(x => place(before[x.id].level))),
      h('ol', { class: round ? 'bars' : 'bars plain' }, kept.map(x => h('li', { value: x.n },
        h('div', { class: 'row' }, h('span', {}, x.name), h('strong', {}, word(x.id, x.level))), poles(ends(x.id), x.level, before?.[x.id].level)))));
  };
  let parts;
  if (id === HEXACO) {
    const own = trait => FACTORS.includes(trait.id[0]);
    const factors = numbered(FACTORS.map(f => ({ name: t(`factor.${f}`), items: items.filter(x => x.id[0] === f) }))
      .map(f => ({ ...f, mean: average(f.items.map(x => place(x.level))), was: before && average(f.items.map(x => place(before[x.id].level))), sum: average(f.items.map(x => x.sum)) })));
    const order = sorted(factors, sort);
    parts = [
      chart(h('h3', {}, t('chart.factors')), radar(factors.map(f => f.mean), undefined, before && factors.map(f => f.was)),
        h('ol', {}, order.map(f => h('li', { value: f.n }, h('div', { class: 'row' }, h('span', {}, f.name), h('span', { class: 'meta' }, t(before ? 'chart.meanBoth' : 'chart.mean', { mean: f.mean.toLocaleString('de'), was: f.was?.toLocaleString('de') })))))),
        h('p', { class: 'meta' }, t('chart.meanHint'))),
      ...order.map(f => part(f.items, f.name, true)), part(items.filter(x => !own(x)), t('chart.apart'), false)];
  } else {
    const round = id === VALUES || (items.length >= 3 && items.length <= 9);
    parts = [part(id === VALUES ? CIRCLE.map(key => items.find(x => x.id === key)) : items, null, round)];
  }
  return parts.filter(Boolean);
}
