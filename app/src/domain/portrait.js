// Kurzporträt nach fester Regel: je Abschnitt die auffälligste Eigenschaft mit ihrem Text und ein innerer Konflikt. Bis Regelwerk 4 fünf Eigenschaften und fünf Texte. Gleiche Figur, gleiches Porträt.
import { related } from './analysis.js';
import { MIDDLE, traitsOf } from './engine.js';
import { getRules } from './narrative.js';

export const PORTRAIT_TRAITS = [0, 1, 2, 3, 4];
const OLD_TEXTS = ['motive', 'need', 'conflict', 'stress', 'social'];
export const PORTRAIT_TEXTS = [...OLD_TEXTS, 'belief', 'self', 'behaviour', 'love'];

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
 * `traits` nennt Kennungen, `texts` je Rubrik den bestgestützten Erzähltext oder `undefined`. `entries` stehen in der Reihenfolge ihrer Stützung.
 * `pins` enthält, was der Nutzer ausgetauscht hat: Platz 0 bis 4 mit einer Eigenschaft, Rubrik mit einem Text. Gibt es das nicht mehr, gilt wieder die Regel.
 */
export function portrait(method, { instruments, narrative, pins = {} }, calculated, entries) {
  const text = category => {
    const own = entries.filter(e => e.category === category && !e.status);
    return { category, entry: own.find(e => e.id === pins[category]) ?? own[0] };
  };
  const { sections } = getRules(narrative.version);
  if (sections) return { traits: [], texts: [...Object.keys(sections), 'conflict'].map(text).filter(x => x.entry) };
  const pinned = PORTRAIT_TRAITS.map(slot => pins[slot]).filter(Boolean), auto = strongest(method, instruments, calculated, PORTRAIT_TRAITS.length * 2);
  const spare = auto.slice(PORTRAIT_TRAITS.length).filter(id => !pinned.includes(id));
  return {
    traits: PORTRAIT_TRAITS.map(slot => pins[slot] ?? (pinned.includes(auto[slot]) ? spare.shift() : auto[slot])).filter(Boolean),
    texts: OLD_TEXTS.map(text),
  };
}
