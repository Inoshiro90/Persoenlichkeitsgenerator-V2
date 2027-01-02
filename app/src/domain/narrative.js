// Leitet aus den Stufen einer Figur Erzähltexte ab. Liest die Ergebnisse nur, jede Ableitung nennt Regel und Gründe.
import { related } from './analysis.js';
import { clash } from './clashes.js';
import { MIDDLE, traitsOf } from './engine.js';
import { fail } from './errors.js';
import { describe } from './methods.js';
import rules1 from './rules-1.js';
import rules2 from './rules-2.js';
import rules3 from './rules-3.js';
import rules4 from './rules-4.js';
import rules5 from './rules-5.js';
import rules6 from './rules-6.js';
import rules7 from './rules-7.js';
import rules8 from './rules-8.js';
import rules9 from './rules-9.js';
import rules10 from './rules-10.js';
import rules11 from './rules-11.js';
import rules12 from './rules-12.js';
import rules13 from './rules-13.js';
import rules14 from './rules-14.js';
import rules15 from './rules-15.js';
import rules16 from './rules-16.js';
import rules17 from './rules-17.js';
import rules18 from './rules-18.js';
import rules19 from './rules-19.js';
import rules20 from './rules-20.js';
import rules21 from './rules-21.js';
import rules22 from './rules-22.js';
import rules23 from './rules-23.js';
import rules24 from './rules-24.js';
import rules25 from './rules-25.js';
import rules26 from './rules-26.js';
import rules27 from './rules-27.js';
import rules28 from './rules-28.js';
import similar from './similar.js';

/** Von schwach nach stark gestützt. */
export const EVIDENCE = Object.freeze(['possible', 'plausible', 'strong']);

const refs = text => text.split(' ').map(ref => ({ id: ref.replace('-', ''), side: ref.startsWith('-') ? -1 : 1 }));
/** Jedes Regelwerk gehört zu einer Version der Methode, weil es deren Eigenschaften nennt. */
const RULESETS = [[1, rules1], [2, rules2], [1, rules3], [2, rules4], [1, rules5], [2, rules6], [1, rules7], [2, rules8], [1, rules9], [2, rules10], [1, rules11], [2, rules12], [1, rules13], [2, rules14], [1, rules15], [2, rules16], [1, rules17], [2, rules18], [1, rules19], [2, rules20], [1, rules21], [2, rules22], [1, rules23], [2, rules24], [1, rules25], [2, rules26], [1, rules27], [2, rules28]].map(([method, set]) => ({ ...set, method, rules: set.rules.map(([id, category, when, support, text]) => ({ id, category, when: refs(when), support: refs(support), text })) }));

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

const ANSWERS_MAX = 3;   // je Abschnitt
const answerId = (id, side) => `T-${id}-${side > 0 ? 'p' : 'n'}`;   // „T-“, weil eine Regel und eine Eigenschaft gleich heißen können (S10)

/** Der Abschnitt zu einer Kennung aus `answers`, `undefined` wenn es keine ist. */
export const answerCategory = (rules, id) => {
  const trait = /^T-(\w+)-[pn]$/.exec(id)?.[1];
  return trait && Object.keys(rules.sections ?? {}).find(category => rules.sections[category].includes(trait));
};

/**
 * Je Abschnitt antworten die auffälligsten Eigenschaften mit dem Text ihrer Stufe aus `rules.texts` oder sonst mit ihrem Kernsatz, die auffälligste zuerst.
 * Zuerst bekommt jeder Abschnitt eine Antwort, danach bis zu zwei weitere. Übersprungen wird, was fast dasselbe sagt wie eine schon gewählte: ab Regelwerk 25 nach `rules.similar`, davor bei vielen gemeinsamen Würfeln oder nach similar.js. Ab Regelwerk 27 auch, was ihr widerspricht.
 * Was der Nutzer aussortiert hat (`dismissed`), steht am Ende und nimmt keinem anderen den Platz.
 */
export function answers(method, rules, { instruments, results, sentences }, dismissed = new Set()) {
  if (!rules.sections) return [];
  const idOf = ({ id }) => answerId(id, results[id].level), sectionOf = new Map(Object.entries(rules.sections).flatMap(([category, ids]) => ids.map(id => [id, category])));
  const distance = ({ id }) => Math.abs(results[id].sum - MIDDLE), all = traitsOf(method, instruments).toSorted((a, b) => distance(b) - distance(a));
  const free = all.filter(trait => !dismissed.has(idOf(trait))), chosen = Object.fromEntries(Object.keys(rules.sections).map(category => [category, []]));
  const listed = (pairs, a, b) => pairs.some(pair => pair.includes(a.id) && pair.includes(b.id));
  const clashes = (a, b) => rules.apart && clash(a.id, results[a.id].level, b.id, results[b.id].level);
  const same = (a, b) => a === b || clashes(a, b) || (rules.similar ? listed(rules.similar, a, b) : related(a, b) || listed(similar, a, b));
  const fill = max => {
    for (const trait of free) {
      const own = chosen[sectionOf.get(trait.id)];
      if (own.length < max && !Object.values(chosen).flat().some(c => same(c, trait))) own.push(trait);
    }
  };
  fill(1);
  for (const [category, own] of Object.entries(chosen)) if (!own.length) own.push(...free.filter(trait => sectionOf.get(trait.id) === category).slice(0, 1));
  fill(ANSWERS_MAX);
  return [...Object.values(chosen).flat(), ...all.filter(trait => dismissed.has(idOf(trait)))].map(trait => {
    const { id } = trait, { level } = results[id], category = sectionOf.get(id);
    return { id: idOf(trait), trait: id, category, text: rules.texts?.[id]?.[level > 0 ? 1 : 0][Math.abs(level) - 1] ?? describe(method.version, id, level, sentences[id]).long, evidence: EVIDENCE[Math.abs(level) - 1],
      reasons: [{ id, level, role: 'required' }], of: all.filter(other => sectionOf.get(other.id) === category).length };
  });
}
