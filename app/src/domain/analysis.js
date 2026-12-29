// Zusammenhänge zwischen Eigenschaften verschiedener Instrumente, abgelesen an den gemeinsamen Feldern der Methode.
import { traitsOf } from './engine.js';

const SHARED_MIN = 4;   // von neun, darunter ist der Zusammenhang zu schwach für eine Aussage

/**
 * Paare mit mindestens vier gemeinsamen Würfeln, beide mindestens moderat ausgeprägt.
 * `shared` ist negativ, wenn die Eigenschaften gegenläufig sind. `expected` sagt, ob die Figur dem folgt.
 */
export function connections(method, instrumentIds, results) {
  const areaOf = new Map(method.instruments.flatMap(i => i.traits.map(trait => [trait.id, i.id])));
  const traits = traitsOf(method, instrumentIds).filter(trait => Math.abs(results[trait.id].level) > 1), found = [];
  traits.forEach((a, n) => {
    const own = new Set(a.fields);
    for (const b of traits.slice(n + 1)) {
      if (areaOf.get(a.id) === areaOf.get(b.id)) continue;
      const shared = b.fields.reduce((sum, f) => sum + (own.has(f) ? 1 : own.has(f.startsWith('-') ? f.slice(1) : `-${f}`) ? -1 : 0), 0);
      if (Math.abs(shared) >= SHARED_MIN) found.push({ a: a.id, b: b.id, shared, expected: results[a.id].level * results[b.id].level * shared > 0 });
    }
  });
  return found.sort((x, y) => Math.abs(y.shared) - Math.abs(x.shared));
}
