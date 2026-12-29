// Leitet aus den Stufen einer Figur Erzähltexte ab. Liest die Ergebnisse nur, jede Ableitung nennt Regel und Gründe.
import { fail } from './errors.js';
import rules1 from './rules-1.js';
import rules2 from './rules-2.js';
import rules3 from './rules-3.js';
import rules4 from './rules-4.js';

/** Von schwach nach stark gestützt. */
export const EVIDENCE = Object.freeze(['possible', 'plausible', 'strong']);

const refs = text => text.split(' ').map(ref => ({ id: ref.replace('-', ''), side: ref.startsWith('-') ? -1 : 1 }));
/** Jedes Regelwerk gehört zu einer Version der Methode, weil es deren Eigenschaften nennt. */
const RULESETS = [[1, rules1], [2, rules2], [1, rules3], [2, rules4]].map(([method, set]) => ({ ...set, method, rules: set.rules.map(([id, category, when, support, text]) => ({ id, category, when: refs(when), support: refs(support), text })) }));

/** Das neueste Regelwerk zu einer Version der Methode. */
export const rulesFor = methodVersion => RULESETS.findLast(r => r.method === methodVersion);
export const getRules = version => RULESETS.find(r => r.version === version) ?? fail('error.character.method', `Erzählregeln ${version}`);

/**
 * Alle Ableitungen, deren Voraussetzungen zutreffen, die am besten gestützten zuerst.
 * Grundstufe: „plausibel“, wenn alle Voraussetzungen mindestens moderat ausgeprägt sind, sonst „möglich“.
 * Die Bestätigung zählt gewichtet nach Stufe. Ab 2 Punkten steigt die Ableitung eine Stufe, ab −2 fällt sie eine, unter „möglich“ entfällt sie.
 * Von zwei Ableitungen, die sich ausschließen, bleibt die besser gestützte und nennt die andere unter `displaced`.
 * Was der Nutzer aussortiert hat (`dismissed`), verdrängt nichts.
 */
export function derive(rules, results, dismissed = new Set()) {
  const found = [];
  for (const { id, category, when, support, text } of rules.rules) {
    const reason = role => ({ id: trait, side }) => ({ id: trait, level: results[trait].level, role: role ?? (results[trait].level * side > 0 ? 'confirms' : 'contradicts') });
    if (!when.every(w => results[w.id]?.level * w.side > 0)) continue;   // nicht gewürfelt zählt als nicht erfüllt
    const reasons = [...when.map(reason('required')), ...support.filter(s => results[s.id]).map(reason())];
    const weight = { required: 0, confirms: 1, contradicts: -1 };
    const points = reasons.reduce((sum, r) => sum + weight[r.role] * Math.abs(r.level), 0);
    const base = when.every(w => Math.abs(results[w.id].level) > 1) ? 1 : 0;
    const step = Math.min(base + (points >= 2 ? 1 : points <= -2 ? -1 : 0), rules.speculative.includes(category) ? 0 : 2);
    if (step >= 0) found.push({ id, category, text, evidence: EVIDENCE[step], points, reasons });
  }
  found.sort((a, b) => EVIDENCE.indexOf(b.evidence) - EVIDENCE.indexOf(a.evidence) || b.points - a.points);
  if (!rules.excludes) return found;
  const kept = [], excludes = (a, b) => rules.excludes.some(pair => pair.includes(a) && pair.includes(b));
  for (const entry of found) {
    const winner = !dismissed.has(entry.id) && kept.find(k => !dismissed.has(k.id) && excludes(k.id, entry.id));
    if (winner) (winner.displaced ??= []).push(entry.text);
    else kept.push(entry);
  }
  return kept;
}
