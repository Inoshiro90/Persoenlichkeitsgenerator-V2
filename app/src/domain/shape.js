// Figuren gezielt formen: Vorgaben erfüllen, ohne Oberfläche. Eine Vorgabe ist die erlaubte Spanne einer Eigenschaft von Stufe `lo` bis `hi`.
// Neue Figuren rechnen mit der neuesten Methode, vorhandene mit ihrer eigenen (`modelOf`). `dice` ist hier eine Liste in der Reihenfolge der Felder.
import ARCHETYPES from './archetypes.js';
import CLASHES from './clashes.js';
import { fieldsOf, lockedFields, MIDDLE, parse, traitsOf } from './engine.js';
import { currentMethod as method, describe, getMethod } from './methods.js';

export { ARCHETYPES };
export const LEVELS = method.levels.map(l => l.level);
export const TRAITS = method.instruments.flatMap(i => i.traits);
const traitOf = new Map(TRAITS.map(t => [t.id, t])), levelOf = new Map(method.levels.map(l => [l.level, l]));

/** Welche Würfel zu welcher Eigenschaft gehören und umgekehrt, als Plätze in der Liste. */
function modelOf(version, instruments) {
  const fields = fieldsOf(version, instruments), indexOf = new Map(fields.map((f, i) => [f, i])), usersOf = fields.map(() => []);
  const partsOf = new Map(traitsOf(version, instruments).map(t => [t.id, t.fields.map(ref => { const { field, mirrored } = parse(ref); return [indexOf.get(field), mirrored ? -1 : 1]; })]));
  for (const [id, parts] of partsOf) for (const [field, sign] of parts) usersOf[field].push([id, sign]);
  return { fields, partsOf, usersOf, meanUsers: usersOf.reduce((sum, users) => sum + users.length, 0) / usersOf.length };
}
const full = modelOf(method, method.scopes.full);

export const toList = dice => method.fields.map(f => dice[f]);
export const toDice = list => Object.fromEntries(method.fields.map((f, i) => [f, list[i]]));
export const adjective = (id, level) => describe(method.version, id, level).short;
const sumOf = (dice, id, { partsOf } = full) => partsOf.get(id).reduce((sum, [field, sign]) => sum + (sign > 0 ? dice[field] : 7 - dice[field]), 0);
export const levelIn = (dice, id) => { const sum = sumOf(dice, id); return method.levels.find(l => sum <= l.max).level; };

/** Ändert möglichst wenige und möglichst wenig geteilte Würfel, bis alle Vorgaben erfüllt sind. `null`, wenn kein Versuch gelingt.
 *  Felder in `locked` bleiben. Der erste Versuch beginnt bei `start`. Von einer fast passenden Figur aus geht es viel schneller, ändert aber etwas mehr Würfel als vom Wurf aus. */
export function solve(rolled, wishes, { tries = wishes.size > 14 ? 12 : 6, start = rolled, model = full, locked = new Set(), price = 0.05 } = {}) {
  const { partsOf, usersOf, meanUsers } = model;
  const ids = [...wishes.keys()], place = new Map(ids.map((id, i) => [id, i]));
  const bounds = ids.map(id => [levelOf.get(wishes.get(id).lo).min, levelOf.get(wishes.get(id).hi).max]);
  const miss = (sum, i) => Math.max(bounds[i][0] - sum, sum - bounds[i][1], 0);
  const fields = [...new Set(ids.flatMap(id => partsOf.get(id).map(([field]) => field)))].filter(field => !locked.has(model.fields[field]));
  const users = new Map(fields.map(f => [f, usersOf[f].filter(([id]) => place.has(id)).map(([id, sign]) => [place.get(id), sign])]));
  for (let run = 0; run < tries; run++) {
    const dice = [...(run ? rolled : start)], sums = ids.map(id => sumOf(dice, id, model));
    const put = (field, value) => { for (const [i, sign] of users.get(field)) sums[i] += sign * (value - dice[field]); dice[field] = value; };
    for (let step = 0; step < 300; step++) {
      let best = -1e-6, move = null;
      for (const field of fields) for (let value = 1; value <= 6; value++) if (value !== dice[field]) {
        // Kleiner Aufpreis für jede Abweichung vom Wurf, größer bei Würfeln, die viele Eigenschaften teilen
        let gain = price * usersOf[field].length / meanUsers * (Math.abs(value - rolled[field]) - Math.abs(dice[field] - rolled[field]));
        for (const [i, sign] of users.get(field)) gain += miss(sums[i] + sign * (value - dice[field]), i) - miss(sums[i], i);
        if (gain < best) { best = gain; move = [field, value]; }
      }
      if (move) { put(...move); continue; }
      if (sums.every((sum, i) => !miss(sum, i))) return dice;
      if (!fields.length) return null;
      put(fields[Math.floor(Math.random() * fields.length)], 1 + Math.floor(Math.random() * 6));   // festgefahren: ein zufälliger Schritt
    }
  }
  return null;
}

/** Neue Würfel einer vorhandenen Figur, mit denen eine Eigenschaft die Stufe `level` hat. Gesperrte bleiben, verhindern sie die Stufe, ist das Ergebnis `null`. */
export function shiftLevel({ methodVersion, instruments, dice, locks }, id, level) {
  const own = getMethod(methodVersion), model = modelOf(own, instruments);
  const list = solve(model.fields.map(f => dice[f]), new Map([[id, { lo: level, hi: level }]]), { model, locked: lockedFields(own, locks), price: 0.14 });   // schont geteilte Würfel stärker als beim Formen: andere Stufen ändern sich um ein Siebtel seltener. Ab 0,145 wäre der meistgeteilte Würfel teurer als sein Nutzen
  return list && Object.fromEntries(model.fields.map((f, i) => [f, list[i]]));
}

/**
 * Neue Würfel einer Figur, mit denen sich nur noch wenige ihrer Eigenschaften widersprechen (clashes.js). Gesperrte bleiben.
 * Jeder Schritt muss mehr Widerspruch beseitigen, als er kostet: je geändertem Würfel, je anderer Stufe und je gewechselter Seite einen Punkt. Etwas Reibung bleibt deshalb übrig.
 */
export function settle({ methodVersion, instruments, dice, locks }) {
  const own = getMethod(methodVersion), { fields, partsOf, usersOf } = modelOf(own, instruments), locked = lockedFields(own, locks);
  const rolled = fields.map(f => dice[f]), now = [...rolled], sums = new Map([...partsOf.keys()].map(id => [id, sumOf(rolled, id, { partsOf })])), first = new Map(sums);
  const pairs = CLASHES.filter(([a, , b]) => sums.has(a) && sums.has(b)), pairsOf = usersOf.map(users => pairs.filter(([a, , b]) => users.some(([id]) => id === a || id === b)));
  const mild = levelOf.get(1).max - MIDDLE, level = sum => own.levels.findIndex(l => sum <= l.max);
  const clashing = ([a, x, b, y], sumOfId) => Math.min(x * (sumOfId(a) - MIDDLE), y * (sumOfId(b) - MIDDLE)) - mild;   // Punkte, bis eine der beiden nur noch leicht ist
  const moved = (sum, id) => (level(sum) !== level(first.get(id))) + ((sum - MIDDLE) * (first.get(id) - MIDDLE) < 0);
  const cost = (place, value) => {
    const shifted = new Map(usersOf[place].map(([id, sign]) => [id, sums.get(id) + sign * (value - now[place])])), sumOfId = id => shifted.get(id) ?? sums.get(id);
    let total = (value !== rolled[place]) + 0.1 * Math.abs(value - rolled[place]);
    for (const [id, sum] of shifted) total += moved(sum, id);
    for (const pair of pairsOf[place]) { const points = clashing(pair, sumOfId); if (points > 0) total += 2 + points; }   // zwei Punkte für den Widerspruch selbst
    return total;
  };
  for (;;) {
    const active = new Set(pairs.filter(pair => clashing(pair, id => sums.get(id)) > 0).flatMap(([a, , b]) => [a, b]));
    let best = -0.5, move = null;
    fields.forEach((field, place) => {
      if (locked.has(field) || !usersOf[place].some(([id]) => active.has(id))) return;
      const before = cost(place, now[place]);
      for (let value = 1; value <= 6; value++) { const gain = cost(place, value) - before; if (gain < best) { best = gain; move = [place, value]; } }
    });
    if (!move) return Object.fromEntries(fields.map((f, i) => [f, now[i]]));
    const [place, value] = move;
    for (const [id, sign] of usersOf[place]) sums.set(id, sums.get(id) + sign * (value - now[place]));
    now[place] = value;
  }
}

/** Ab dieser Stufe aufwärts oder abwärts, bis zum Ende der Seite. */
export const sideFrom = level => (level > 0 ? { lo: level, hi: 3 } : { lo: -3, hi: level });

/** Buchstabenpaare des MBTI mit den Eigenschaften, deren Seite sie vorgeben. Die Vorzeichen gelten für den ersten Buchstaben. */
export const MBTI = [
  ['E', 'I', { X3: 1, X4: 1, KS1: 1 }],
  ['N', 'S', { O3: 1, O4: 1, KD2: 1 }],
  ['T', 'F', { KD1: 1, KD4: -1, D1: -1 }],
  ['J', 'P', { C1: 1, C4: 1, KE2: 1 }],
];

/** Vorgaben aus Archetyp und MBTI. Eigene haben Vorrang und bleiben, `source` kennzeichnet die übernommenen. */
export function withSources(wishes, { archetype, shadows, letters }) {
  const next = new Map([...wishes].filter(([, wish]) => !wish.source));
  const add = (id, level, why) => { if (!next.has(id)) next.set(id, { ...sideFrom(level), why, source: true }); };
  const { traits = [], shadows: dark = [] } = ARCHETYPES[archetype] ?? {};
  for (const [id, level, why] of [...traits, ...(shadows ? dark : [])]) add(id, level, why);
  MBTI.forEach(([first, , signs], i) => { if (letters[i]) for (const [id, sign] of Object.entries(signs)) add(id, letters[i] === first ? sign : -sign, `MBTI: ${letters[i]}`); });
  return next;
}

const shuffle = list => list.map(x => [Math.random(), x]).sort(([a], [b]) => a - b).map(([, x]) => x);
const HITS = 12;

/** Vorschläge ohne Eingabe: zufällig, aber höchstens einer je Bereich, beide Seiten gleich oft, moderate doppelt so oft wie leichte oder starke. */
export const suggest = wishes => shuffle(method.instruments).flatMap(({ traits }) => shuffle(traits.filter(({ id }) => !wishes.has(id))).slice(0, 1))
  .slice(0, HITS).map(({ id }, i) => [id, (i % 2 ? -1 : 1) * shuffle([1, 2, 2, 3])[0]]);

/** Adjektive, die selbst oder deren Eigenschaft den Suchtext enthalten. Wortanfänge zuerst. */
export function searchAdjectives(query) {
  const words = TRAITS.flatMap(({ id, name }) => LEVELS.map(level => ({ id, level, name, word: adjective(id, level) })));
  return words.filter(({ word, name }) => word.toLowerCase().includes(query) || name.toLowerCase().includes(query))
    .sort((a, b) => b.word.toLowerCase().startsWith(query) - a.word.toLowerCase().startsWith(query)).slice(0, HITS).map(({ id, level }) => [id, level]);
}

// shortcut: höchstens 60 Vorgaben durch Fragen, darüber widersprechen sich Antworten oft, bei einem besseren Löser anheben
const QUESTIONS_MAX = 60;
const FIRST = ['X3', 'C2', 'H2', 'E1', 'O3', 'A4', 'U1', 'F1', 'KH3', 'L1'];   // ausgesucht, danach reihum eine Eigenschaft je Bereich
const rest = method.instruments.map(i => i.traits.map(t => t.id).filter(id => !FIRST.includes(id)));
const QUESTIONS = [...FIRST, ...Array.from({ length: Math.max(...rest.map(r => r.length)) }, (_, n) => rest.flatMap(r => r.slice(n, n + 1))).flat()];

/** Eigenschaften, nach denen „Entweder oder“ noch fragen kann, die wichtigsten zuerst. */
export const openQuestions = wishes => QUESTIONS.filter(id => !wishes.has(id)).slice(0, Math.max(0, QUESTIONS_MAX - wishes.size));

export const traitName = id => traitOf.get(id).name;

/** Was sich gegenüber dem Wurf ändert, ohne die Vorgaben selbst. Die größten Unterschiede zuerst. */
export function effects(rolled, dice, wishes) {
  const jump = ({ before, after }) => Math.abs(LEVELS.indexOf(before) - LEVELS.indexOf(after));
  return TRAITS.filter(({ id }) => !wishes.has(id)).map(({ id }) => ({ id, before: levelIn(rolled, id), after: levelIn(dice, id) }))
    .filter(c => c.before !== c.after).sort((a, b) => Math.sign(a.before * a.after) - Math.sign(b.before * b.after) || jump(b) - jump(a));
}
