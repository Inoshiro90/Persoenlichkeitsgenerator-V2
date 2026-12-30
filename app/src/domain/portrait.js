// Kurzporträt nach fester Regel: je Abschnitt die zwei auffälligsten Eigenschaften mit ihrem Text. Bis Regelwerk 4 fünf Eigenschaften und fünf Texte. Gleiche Figur, gleiches Porträt.
import { related } from './analysis.js';
import { MIDDLE, traitsOf } from './engine.js';
import { getRules } from './narrative.js';

export const PORTRAIT_TRAITS = [0, 1, 2, 3, 4];
const OLD_TEXTS = ['motive', 'need', 'conflict', 'stress', 'social'];
const second = category => `${category}2`;
/** Plätze für Texte: jede Rubrik und je Abschnitt ein zweiter. */
export const PORTRAIT_TEXTS = [...OLD_TEXTS, ...['motive', 'need', 'belief', 'self', 'behaviour', 'social', 'love', 'stress'].flatMap(category => [category, second(category)])];

/** Die auffälligsten Eigenschaften, möglichst je Bereich nur eine und keine zwei, die sich viele Würfel teilen und deshalb fast dasselbe sagen. */
function strongest(method, instruments, calculated, max) {
  const areaOf = new Map(method.instruments.flatMap(i => i.traits.map(trait => [trait.id, i.id]))), distance = new Map(calculated.map(r => [r.id, Math.abs(r.sum - MIDDLE)]));
  const rest = traitsOf(method, instruments).toSorted((a, b) => distance.get(b.id) - distance.get(a.id)), chosen = [];
  while (rest.length && chosen.length < max) {
    const differs = trait => !chosen.some(c => related(c, trait)), elsewhere = trait => !chosen.some(c => areaOf.get(c.id) === areaOf.get(trait.id));
    const next = rest.find(trait => differs(trait) && elsewhere(trait)) ?? rest.find(differs) ?? rest[0];
    chosen.push(...rest.splice(rest.indexOf(next), 1));
  }
  return chosen.map(trait => trait.id);
}

/**
 * `traits` nennt Kennungen, `texts` je Platz den bestgestützten Erzähltext oder `undefined`. `entries` stehen in der Reihenfolge ihrer Stützung.
 * `pins` enthält, was der Nutzer ausgetauscht hat: Platz 0 bis 4 mit einer Eigenschaft, Rubrik oder Abschnitt mit einem Text. Gibt es das nicht mehr, gilt wieder die Regel.
 */
export function portrait(method, { instruments, narrative, pins = {} }, calculated, entries) {
  const text = (category, places = [category]) => {
    const own = entries.filter(e => e.category === category && !e.status), chosen = places.map(place => own.find(e => e.id === pins[place])), free = own.filter(e => !chosen.includes(e));
    return places.map((place, i) => ({ category, place, entry: chosen[i] ?? free.shift() }));
  };
  const { sections } = getRules(narrative.version);
  if (sections) return { traits: [], texts: Object.keys(sections).flatMap(category => text(category, [category, second(category)])).filter(x => x.entry) };
  const pinned = PORTRAIT_TRAITS.map(slot => pins[slot]).filter(Boolean), auto = strongest(method, instruments, calculated, PORTRAIT_TRAITS.length * 2);
  const spare = auto.slice(PORTRAIT_TRAITS.length).filter(id => !pinned.includes(id));
  return {
    traits: PORTRAIT_TRAITS.map(slot => pins[slot] ?? (pinned.includes(auto[slot]) ? spare.shift() : auto[slot])).filter(Boolean),
    texts: OLD_TEXTS.flatMap(category => text(category)),
  };
}
