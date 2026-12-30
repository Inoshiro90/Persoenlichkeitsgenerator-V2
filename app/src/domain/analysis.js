// Zusammenhänge zwischen Eigenschaften verschiedener Instrumente, abgelesen an den gemeinsamen Feldern der Methode.
import { traitsOf } from './engine.js';

const SHARED_MIN = 4;   // von neun, darunter ist der Zusammenhang zu schwach für eine Aussage

/** Zahl der gemeinsamen Würfel zweier Eigenschaften, negativ wenn sie gegenläufig sind. */
const sharedDice = (a, b) => b.fields.reduce((sum, f) => sum + (a.fields.includes(f) ? 1 : a.fields.includes(f.startsWith('-') ? f.slice(1) : `-${f}`) ? -1 : 0), 0);
export const related = (a, b) => Math.abs(sharedDice(a, b)) >= SHARED_MIN;

/**
 * Paare mit mindestens vier gemeinsamen Würfeln, beide mindestens moderat ausgeprägt.
 * `shared` ist negativ, wenn die Eigenschaften gegenläufig sind. `expected` sagt, ob die Figur dem folgt.
 */
export function connections(method, instrumentIds, results) {
  const areaOf = new Map(method.instruments.flatMap(i => i.traits.map(trait => [trait.id, i.id])));
  const traits = traitsOf(method, instrumentIds).filter(trait => Math.abs(results[trait.id].level) > 1), found = [];
  traits.forEach((a, n) => {
    for (const b of traits.slice(n + 1)) {
      if (areaOf.get(a.id) === areaOf.get(b.id)) continue;
      const shared = sharedDice(a, b);
      if (Math.abs(shared) >= SHARED_MIN) found.push({ a: a.id, b: b.id, shared, expected: results[a.id].level * results[b.id].level * shared > 0 });
    }
  });
  return found.sort((x, y) => Math.abs(y.shared) - Math.abs(x.shared));
}

const MIDDLE = 31.5;   // Summe genau zwischen leicht negativ und leicht positiv
const SCORE = { positive: x => -x.sum, negative: x => x.sum, strong: x => -Math.abs(x.sum - MIDDLE) };
/** Sortiert nach der Summe der Würfel, sie ordnet auch innerhalb einer Stufe. Ohne bekannte Sortierung bleibt die Reihenfolge der Methode. */
export const sorted = (items, sort) => (SCORE[sort] ? items.toSorted((a, b) => SCORE[sort](a) - SCORE[sort](b)) : items);
/** Passt eine Stufe zu den gewählten Stärken und zur gewählten Richtung? */
export const fitsFilter = ({ level }, { strengths, side }) => strengths.includes(Math.abs(level)) && (side === 'both' || (side === 'positive') === (level > 0));
