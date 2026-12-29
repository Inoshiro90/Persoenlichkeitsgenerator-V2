// Alle Versionen der Methode. Alte bleiben für immer, sonst lassen sich gespeicherte Figuren nicht mehr berechnen.
import { checkMethod } from './engine.js';
import { fail } from './errors.js';
import method1 from './method-1.js';
import method2 from './method-2.js';
import oldCounts from './sentence-counts.js';
import texts1 from './texts-1.js';
import texts2 from './texts-2.js';

const METHODS = [method1, method2].map(checkMethod);

const TEXTS = { 1: { ...texts2, ...texts1 }, 2: texts2 };

export const currentMethod = METHODS.at(-1);
export const getMethod = version => METHODS.find(m => m.version === version) ?? fail('error.character.method', `Version ${version}`);

/** Wählt aus den neun Augenzahlen einer Eigenschaft einen von `count` Kernsätzen. Gleiche Würfel ergeben immer denselben, auch in Kopien und nach dem Einlesen. */
function pick(parts, count) {
  const hash = parts.reduce((h, { value }) => Math.imul(h ^ value, 16777619) >>> 0, 2166136261);   // FNV-1a
  return Math.floor(hash / 2 ** 32 * count);
}

const sideOf = level => (level > 0 ? 1 : 0);

/** Zahl der Kernsätze auf der Seite einer Stufe. */
export const sentenceCount = (version, traitId, level) => TEXTS[version][traitId][sideOf(level)][1].length;

/** Bestimmt aus den Würfeln die Nummer des Kernsatzes je Eigenschaft. Die Figur merkt sie sich, damit neue Sätze an ihr nichts ändern. */
export const chooseSentences = (version, calculated, countOf = sentenceCount) =>
  Object.fromEntries(calculated.map(({ id, level, parts }) => [id, pick(parts, countOf(version, id, level))]));

/** Die Kernsätze, die eine Figur ohne gemerkte Nummern zuletzt zeigte. Die Texte der Methode 1 in texts-1.js ändern sich nicht mehr. */
export const oldSentences = (version, calculated) =>
  chooseSentences(version, calculated, (v, id, level) => (v === 1 && texts1[id] ? sentenceCount(v, id, level) : oldCounts[id][sideOf(level)]));

/** Beschreibung zu einer Stufe: kurz das Adjektiv, mittel der feste Satz der Stufe, lang der Kernsatz mit dieser Nummer und sein eigener Zusatz. Ohne Nummer fehlt die lange. Die alte Moral der Methode 1 hat keine mittleren Sätze, dort steht der Kernsatz. */
export function describe(version, traitId, level, number) {
  const [adjectives, sentences, mediums] = TEXTS[version][traitId][sideOf(level)], step = Math.abs(level), sentence = sentences[number];
  return { short: adjectives[step - 1], medium: mediums?.[step - 1] ?? sentence?.[0], ...(sentence && { long: `${sentence[0]} ${sentence[step]}` }) };
}

/** Die Zeilen unter dem Adjektiv: mittel die Beschreibung, lang dazu der Kernsatz als Zitat der Figur. Die alte Moral der Methode 1 zeigt lang nur das Zitat, weil ihre Beschreibung derselbe Satz ist. */
export const descriptionLines = ({ medium, long }, length) =>
  [length !== 'short' && !(length === 'long' && long.startsWith(medium)) && medium, length === 'long' && `„${long}“`].filter(Boolean);
