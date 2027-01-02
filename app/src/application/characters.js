// Figuren erzeugen, ändern, speichern und laden.
import { calculate, dependents, fieldsOf, lockedFields, ownFields, rollDice, rollDie, traitsOf } from '../domain/engine.js';
import { autoName } from '../core/text.js';
import { fail } from '../domain/errors.js';
import { chooseSentences, currentMethod, getMethod, oldSentences, sentenceCount } from '../domain/methods.js';
import { getRules } from '../domain/narrative.js';
import { PORTRAIT_TEXTS, PORTRAIT_TRAITS } from '../domain/portrait.js';
import { settle, shiftLevel } from '../domain/shape.js';
import { book, replay, statesOf, stepsOf } from '../domain/timeline.js';
import { checkNarrative, emptyNarrative, withRules } from './narrative.js';
import { db, prune, result } from '../infrastructure/db.js';

export const NAME_MAX = 80;
const BACKUPS_MAX = 20;   // je Figur
/** Grunddaten und Notizen einer Figur mit ihrer größten Länge. */
export const NOTES = Object.freeze({ role: 100, look: 500, secret: 1000, text: 10_000 });
/** Textfelder eines Ereignisses im Verlauf mit ihrer größten Länge. */
export const EVENT = Object.freeze({ when: 100, title: 100, text: 5000 });
const summary = results => Object.fromEntries(results.map(({ id, sum, level }) => [id, { sum, level }]));

function newCharacter(name, instruments, dice, origin = {}) {
  const createdAt = Date.now(), calculated = calculate(currentMethod, instruments, dice);
  return {
    id: crypto.randomUUID(), name, createdAt, changedAt: createdAt,
    methodVersion: currentMethod.version, instruments: [...instruments], locks: [], dice,
    results: summary(calculated), sentences: chooseSentences(currentMethod.version, calculated), narrative: emptyNarrative(currentMethod.version), notes: {}, pins: {}, origin, timeline: [],
  };
}

/** Würfelt eine neue Figur, ohne sie zu speichern. */
export const generateCharacter = (name, instruments, die) => newCharacter(name, instruments, rollDice(currentMethod, instruments, die));

/** Neue vollständige Figur aus gezielt geänderten Würfeln, ohne sie zu speichern. `origin` behält die gewürfelte Augenzahl jedes geänderten Würfels. */
export const shapeCharacter = (name, rolled, dice) =>
  newCharacter(name, currentMethod.scopes.full, dice, Object.fromEntries(Object.entries(rolled).filter(([field, value]) => dice[field] !== value)));

/** Rechnet eine Figur mit ihrer eigenen Methodenversion nach. Weicht etwas vom Gespeicherten ab, wird sie nicht angezeigt. */
export function calculateCharacter({ id, methodVersion, instruments, dice, results, sentences }) {
  const calculated = calculate(getMethod(methodVersion), instruments, dice);
  const differs = calculated.filter(r => results[r.id]?.sum !== r.sum || results[r.id].level !== r.level).map(r => r.id);
  if (differs.length || Object.keys(results).length !== calculated.length) fail('error.character.damaged', `Figur ${id} weicht ab: ${differs}`);
  if (Object.keys(sentences ?? {}).length !== calculated.length || !calculated.every(r => Number.isInteger(sentences[r.id]) && sentences[r.id] >= 0)) fail('error.character.damaged', `Figur ${id}: Kernsätze`);
  if (calculated.some(r => sentences[r.id] >= sentenceCount(methodVersion, r.id, r.level))) fail('error.character.method', `Figur ${id}: Kernsatz fehlt in dieser Version`);
  return calculated;
}

/** Prüft eine Figur aus einer Datei oder Sicherung vollständig und gibt eine saubere Kopie zurück. */
export function checkCharacter(raw) {
  const need = (ok, what) => ok || fail('error.character.damaged', what);
  const isTime = n => Number.isSafeInteger(n) && n >= 0 && n <= 8.64e15;
  need(raw && typeof raw === 'object', 'keine Figur');
  const { id, name, createdAt, changedAt = createdAt, methodVersion, instruments, locks = [], dice, results, notes = {}, pins = {}, origin = {}, timeline = [], copyOf } = raw;   // Notizen und Austausch im Kurzporträt gibt es ab JSON-Format 4, den Ursprung geänderter Würfel ab 5, Verlauf und Herkunft einer Kopie ab 7
  const isId = id => typeof id === 'string' && /^[\w-]{1,64}$/.test(id), isName = name => typeof name === 'string' && name.trim() && name.length <= NAME_MAX;
  need(isId(id), 'Kennung');
  need(isName(name), 'Name');
  need(copyOf === undefined || (copyOf && isId(copyOf.id) && isName(copyOf.name)), 'Herkunft');
  need(isTime(createdAt) && isTime(changedAt), 'Zeitpunkt');
  need(Number.isInteger(methodVersion) && methodVersion > 0, 'Methodenversion');
  const method = getMethod(methodVersion), narrative = checkNarrative(raw.narrative === undefined ? { ...emptyNarrative(methodVersion), version: methodVersion } : raw.narrative);   // JSON-Format 1: das erste Regelwerk der Methode
  need(getRules(narrative.version).method === methodVersion, 'Erzählregeln passen nicht zur Methode');
  for (const list of [instruments, locks]) need(Array.isArray(list) && new Set(list).size === list.length, 'Liste');
  for (const part of [dice, results, notes, pins, origin]) need(part && typeof part === 'object' && !Array.isArray(part), 'Würfel, Ergebnisse oder Notizen');
  need(Object.entries(notes).every(([key, text]) => Object.hasOwn(NOTES, key) && typeof text === 'string' && text && text.length <= NOTES[key]), 'Notizen');
  const fields = fieldsOf(method, instruments), traits = traitsOf(method, instruments);
  need(Object.keys(dice).length === fields.length, 'Würfel');
  need(Object.entries(origin).every(([field, value]) => fields.includes(field) && Number.isInteger(value) && value >= 1 && value <= 6 && value !== dice[field]), 'Ursprung der Würfel');
  need(Array.isArray(timeline) && timeline.every(e => e && isId(e.id) && Object.entries(EVENT).every(([key, max]) => typeof e[key] === 'string' && e[key].length <= max) && e.title), 'Verlauf');
  need(new Set(timeline.map(e => e.id)).size === timeline.length, 'Ereignis doppelt');
  need(timeline.every(({ dice }) => dice === undefined || (dice && typeof dice === 'object' && Object.keys(dice).length && Object.entries(dice).every(([f, value]) => fields.includes(f) && Number.isInteger(value) && value >= 1 && value <= 6))), 'Würfel im Verlauf');
  need(locks.every(l => fields.includes(l) || traits.some(t => t.id === l)), 'Sperren');
  need(Object.entries(pins).every(([place, pin]) => (PORTRAIT_TRAITS.includes(Number(place)) ? traits.some(t => t.id === pin) : PORTRAIT_TEXTS.includes(place) && typeof pin === 'string' && /^[\w-]{1,64}$/.test(pin))), 'Kurzporträt');
  const sentences = raw.sentences === undefined ? oldSentences(methodVersion, calculate(method, instruments, dice)) : raw.sentences;   // bis JSON-Format 2
  return {
    id, name, createdAt, changedAt, methodVersion, instruments: [...instruments], locks: [...locks],
    dice: Object.fromEntries(fields.map(f => [f, dice[f]])),
    results: summary(calculateCharacter({ ...raw, sentences })), sentences: Object.fromEntries(traits.map(({ id }) => [id, sentences[id]])), narrative,
    notes: { ...notes }, pins: { ...pins }, origin: { ...origin },
    timeline: timeline.map(({ id, when, title, text, dice }) => ({ id, when, title, text, ...(dice && { dice: { ...dice } }) })), ...(copyOf && { copyOf: { id: copyOf.id, name: copyOf.name } }),
  };
}

/** Speichert eine neue Figur, ohne Namen bekommt sie einen automatischen. `add` lehnt eine vorhandene ID ab, gespeicherte Würfel werden also nie überschrieben. */
export async function saveNewCharacter(character) {
  calculateCharacter(character);
  await db.write('characters', async tx => {
    const store = tx.objectStore('characters');
    const name = character.name || autoName(character.createdAt, (await result(store.getAll())).map(c => c.name));
    store.add({ ...character, name });
  });
}

/** Figur mit nachgerechneten Ergebnissen, `undefined` wenn es sie nicht gibt. */
export async function loadCharacter(id) {
  const stored = await db.get('characters', id), character = stored && { notes: {}, pins: {}, origin: {}, timeline: [], ...stored };   // fehlt bei Figuren vor Version 0.7, 0.8 und 0.22
  return character && { character, calculated: calculateCharacter(character) };
}

/** Der gespeicherte Datensatz ohne Prüfung. So lässt sich auch eine beschädigte Figur sichern und löschen. */
export const readStored = id => db.get('characters', id);

/** Alle Figuren, zuletzt geänderte zuerst. */
export const listCharacters = async () => (await db.getAll('characters')).sort((a, b) => b.changedAt - a.changedAt);

/** Hebt einen Stand auf und entfernt nur ältere derselben Figur. Beim Löschen verdrängt der letzte Stand keinen früheren. */
function keep(tx, character, reason) {
  const store = tx.objectStore('backups');
  store.add({ at: Date.now(), reason, character });
  if (reason !== 'delete') prune(store, BACKUPS_MAX, 'character', character.id);
}

/** Der gespeicherte Stand. Hat ihn inzwischen ein anderer Tab geändert, wird abgebrochen statt überschrieben. */
async function unchanged(tx, base) {
  const stored = await result(tx.objectStore('characters').get(base.id));
  if (stored?.changedAt !== base.changedAt) fail('error.character.changed', base.id);
  return stored;
}

/** Ändert etwas außerhalb des Verlaufs die Würfel, bleiben alle früheren Stände trotzdem erhalten (`book`). */
async function update(base, changes, reason) {
  const next = { ...base, ...(changes.dice && { timeline: book(base.timeline ?? [], base.dice, changes.dice) }), ...changes, changedAt: Math.max(Date.now(), base.changedAt + 1) };
  calculateCharacter(next);
  await db.write(['characters', 'backups'], async tx => {
    const stored = await unchanged(tx, base);
    if (reason) keep(tx, stored, reason);
    tx.objectStore('characters').put(next);
  });
}

export const renameCharacter = (base, name) => update(base, { name });

/** Sperrt oder entsperrt Eigenschaften und einzelne Felder. */
export const setLocks = (base, ids, locked) => update(base, { locks: [...base.locks.filter(l => !ids.includes(l)), ...(locked ? ids : [])] });

/** Speichert die redaktionellen Änderungen an den Erzähltexten. Würfel und Ergebnisse bleiben, wie sie sind. */
export const saveNarrative = (base, narrative) => update(base, { narrative });

/** Stellt auf ein neueres Regelwerk um. Der bisherige Stand bleibt als früherer Stand erhalten. */
export const applyRules = (base, narrative) => update(base, { narrative }, 'rules');

/** Tauscht Einträge des Kurzporträts aus. Ein leerer Wert gibt den Platz an die Regel zurück. */
export const setPins = (base, pins) => update(base, { pins: Object.fromEntries(Object.entries({ ...base.pins, ...pins }).filter(([, pin]) => pin)) });

/** Speichert geänderte Notizen in den aktuellen Stand. Anders als die übrigen Änderungen stört hier kein anderer Tab, nur die genannten Felder werden ersetzt. */
export const saveNotes = (id, changes) => db.write('characters', async tx => {
  const store = tx.objectStore('characters'), stored = await result(store.get(id));
  if (!stored) fail('error.character.changed', id);
  const notes = Object.fromEntries(Object.entries({ ...stored.notes, ...changes }).filter(([, text]) => text));
  store.put({ ...stored, notes, changedAt: Math.max(Date.now(), stored.changedAt + 1) });
});

/** Wählt für eine Eigenschaft einen anderen Kernsatz derselben Seite. */
export const setSentence = (base, traitId, number) => update(base, { sentences: { ...base.sentences, [traitId]: number } });

/** Rechnet mit neuen Würfeln, Bereichen oder neuer Methode. Einen neuen Kernsatz bekommt eine Eigenschaft nur, wenn sie neu ist, in `renewed` steht oder die Seite wechselt. */
function recalculate(base, method, instruments, dice, renewed = []) {
  const calculated = calculate(method, instruments, dice), results = summary(calculated), sentences = chooseSentences(method.version, calculated);
  for (const { id, level } of calculated) if (level * base.results[id]?.level > 0 && !renewed.includes(id)) sentences[id] = base.sentences[id];
  return { dice, results, sentences };
}

/** Jede Eigenschaft, die eines der Felder abliest, mit Stufe und Summe vorher und nachher. */
const changesOf = (base, method, fields, results) => dependents(method, base.instruments, fields).map(({ id, name }) => ({ id, name, before: base.results[id], after: results[id] }));

/** Würfelt die ungesperrten unter den Feldern neu, ohne zu speichern. `changes` nennt jede Eigenschaft mit neuen Augenzahlen. */
export function rerollCharacter(base, fields, die = rollDie) {
  const method = getMethod(base.methodVersion), locked = lockedFields(method, base.locks);
  const rolled = fields.filter(f => !locked.has(f));
  const dice = { ...base.dice, ...Object.fromEntries(rolled.map(f => [f, die()])) };
  const next = recalculate(base, method, base.instruments, dice), changes = changesOf(base, method, rolled.filter(f => dice[f] !== base.dice[f]), next.results);
  const origin = Object.fromEntries(Object.entries(base.origin ?? {}).filter(([field]) => !rolled.includes(field)));   // neu gewürfelt ist nicht mehr angepasst
  return { ...next, origin, rolled, locked: fields.length - rolled.length, changes };
}

/** Setzt einzelne Würfel gezielt, ohne zu speichern. `origin` behält die zuerst gewürfelte Augenzahl, bis der Würfel sie wieder zeigt. */
function setDice(base, dice) {
  const method = getMethod(base.methodVersion), fields = Object.keys(dice).filter(f => dice[f] !== base.dice[f]), next = recalculate(base, method, base.instruments, dice);
  const first = { ...Object.fromEntries(fields.map(f => [f, base.dice[f]])), ...base.origin };
  return { ...next, origin: Object.fromEntries(Object.entries(first).filter(([f, value]) => dice[f] !== value)), fields, changes: changesOf(base, method, fields, next.results) };
}

/** Bringt eine Eigenschaft mit möglichst wenigen geänderten Würfeln auf eine Stufe, ohne zu speichern. `null`, wenn gesperrte Würfel das verhindern. */
export function adjustCharacter(base, traitId, level) {
  const dice = shiftLevel(base, traitId, level);
  return dice && setDice(base, dice);
}

/** Nimmt einer frisch gewürfelten Figur die meisten Widersprüche, ohne zu speichern. Der Wurf bleibt in `origin`. */
export function settleCharacter(base) {
  const { dice, results, sentences, origin } = setDice(base, settle(base));
  return { ...base, dice, results, sentences, origin };
}

/** Stellt die gezielt geänderten und nicht gesperrten Würfel einer Eigenschaft auf den Wurf zurück, ohne zu speichern. */
export function resetCharacter(base, traitId) {
  const method = getMethod(base.methodVersion), locked = lockedFields(method, base.locks), own = ownFields(traitsOf(method, base.instruments).find(t => t.id === traitId));
  return setDice(base, { ...base.dice, ...Object.fromEntries(Object.entries(base.origin).filter(([f]) => own.includes(f) && !locked.has(f))) });
}

/** Fügt Bereiche hinzu, ohne zu speichern. Nur fehlende Felder werden gewürfelt (`rolled`), alle vorhandenen Würfel und Ergebnisse bleiben. */
export function extendCharacter(base, added, die = rollDie) {
  const method = getMethod(base.methodVersion), instruments = method.instruments.map(i => i.id).filter(id => base.instruments.includes(id) || added.includes(id));
  const fields = fieldsOf(method, instruments), dice = Object.fromEntries(fields.map(f => [f, base.dice[f] ?? die()]));
  return { next: { ...base, instruments, ...recalculate(base, method, instruments, dice) }, rolled: fields.filter(f => !(f in base.dice)) };
}

/** Stellt auf die neueste Methode und ihre Erzählregeln um, ohne zu speichern. `undefined`, wenn die Figur sie schon hat. `renewed` nennt die Eigenschaften, die anders berechnet werden, neu sind oder entfallen. */
export function upgradeCharacter(base, die = rollDie) {
  if (base.methodVersion === currentMethod.version) return;
  const [before, after] = [getMethod(base.methodVersion), currentMethod].map(m => new Map(traitsOf(m, base.instruments).map(t => [t.id, t.fields.join()])));
  const renewed = [...new Set([...before.keys(), ...after.keys()])].filter(id => before.get(id) !== after.get(id));
  const fields = fieldsOf(currentMethod, base.instruments), dice = Object.fromEntries(fields.map(f => [f, base.dice[f] ?? die()]));
  const next = {
    ...base, methodVersion: currentMethod.version, ...recalculate(base, currentMethod, base.instruments, dice, renewed),
    narrative: withRules(base.narrative, emptyNarrative(currentMethod.version).version, renewed),
    locks: base.locks.filter(l => fields.includes(l) || after.has(l)),
    pins: Object.fromEntries(Object.entries(base.pins).filter(([, pin]) => !renewed.some(id => pin === id || /^T-(\w+)-/.exec(pin)?.[1] === id))),
    origin: Object.fromEntries(Object.entries(base.origin).filter(([f]) => fields.includes(f))),
  };
  return { next, rolled: fields.filter(f => !(f in base.dice)), renewed };
}

/** Übernimmt neue Augenzahlen. Der bisherige Stand bleibt als früherer Stand erhalten, `reason` nennt den Anlass: reroll oder adjust. */
export const applyReroll = (base, { dice, results, sentences, origin }, reason = 'reroll') => update(base, { dice, results, sentences, origin }, reason);

/** Übernimmt eine erweiterte oder umgestellte Figur, `reason` ist extend oder method. Der bisherige Stand bleibt als früherer Stand erhalten. */
export const applyNext = (base, { next: { timeline, ...next } }, reason) => update(base, next, reason);

/** Die Figur, wie sie nach den ersten `n` Ereignissen war, 0 ist das Ausgangsprofil. Nur zum Ansehen und Vergleichen. */
export const characterAt = (base, n) => ({ ...base, ...recalculate(base, getMethod(base.methodVersion), base.instruments, statesOf(base)[n]), origin: {}, timeline: base.timeline.slice(0, n) });

/** Eigenschaften, deren Würfel das Ereignis an Platz `i` geändert hat, mit Stufe und Summe davor und danach. */
export const eventChanges = (base, i) => changesOf(characterAt(base, i), getMethod(base.methodVersion), Object.keys(base.timeline[i].dice ?? {}), characterAt(base, i + 1).results);

/** Plant eine Änderung am Verlauf, ohne zu speichern. `change` bekommt die Ereignisse mit ihren gesetzten Würfeln (`sets`) und gibt die neuen zurück. Das Ausgangsprofil bleibt immer gleich. */
export function planTimeline(base, change) {
  const { dice, timeline } = replay(statesOf(base)[0], change(stepsOf(base)));
  return { ...setDice(base, dice), timeline };
}

/** Übernimmt einen geänderten Verlauf. Der bisherige Stand bleibt als früherer Stand erhalten. */
export const applyTimeline = (base, { dice, results, sentences, origin, timeline }) => update(base, { dice, results, sentences, origin, timeline }, 'timeline');

/** Hängt ein Ereignis an den Verlauf jeder genannten Figur. Danach ist es je Figur eigenständig. Alles oder nichts. */
export const addEvent = (ids, event) => db.write('characters', async tx => {
  const store = tx.objectStore('characters');
  for (const id of ids) {
    const stored = await result(store.get(id));
    if (!stored) fail('error.character.changed', id);
    store.put({ ...stored, timeline: [...(stored.timeline ?? []), { id: crypto.randomUUID(), ...event }], changedAt: Math.max(Date.now(), stored.changedAt + 1) });
  }
});

/** Speichert eine unabhängige Kopie, die ihr Original kennt, und gibt sie zurück. */
export async function duplicateCharacter(base, suffix) {
  const createdAt = Date.now(), copy = { ...base, id: crypto.randomUUID(), name: base.name.slice(0, NAME_MAX - suffix.length) + suffix, createdAt, changedAt: createdAt, copyOf: { id: base.id, name: base.name } };
  await saveNewCharacter(copy);
  return copy;
}

/** Legt Figuren in den Papierkorb. Alles oder nichts. */
export const deleteCharacters = list => db.write(['characters', 'backups'], async tx => {
  for (const base of list) {
    keep(tx, await unchanged(tx, base), 'delete');
    tx.objectStore('characters').delete(base.id);
  }
});

export const deleteCharacter = base => deleteCharacters([base]);

/** Jede Kennung im Index einmal. */
const distinct = index => new Promise((resolve, reject) => {
  const ids = [], request = index.openKeyCursor(null, 'nextunique');
  request.onsuccess = () => {
    if (!request.result) return resolve(ids);
    ids.push(request.result.key);
    request.result.continue();
  };
  request.onerror = () => reject(request.error);
});

/** Aufgehobene Stände `{ at, reason, character }`, neueste zuerst. `trash` enthält den letzten Stand jeder gelöschten Figur, `states` die neuesten `max` übrigen von `total`. */
export const listBackups = (max = Infinity) => db.read(['characters', 'backups'], async tx => {
  const store = tx.objectStore('backups'), index = store.index('character'), load = keys => Promise.all(keys.map(key => result(store.get(key))));
  const [keys, ids, alive] = await Promise.all([result(store.getAllKeys()), distinct(index), result(tx.objectStore('characters').getAllKeys())]);
  const living = new Set(alive), last = await Promise.all(ids.filter(id => !living.has(id)).map(async id => (await result(index.getAllKeys(id))).at(-1)));
  const trashed = new Set(last), rest = keys.filter(key => !trashed.has(key)).reverse();
  const [trash, states] = await Promise.all([load(last.sort((a, b) => b - a)), load(rest.slice(0, max))]);
  return { trash, states, total: rest.length };
});

/** Aufgehobene Stände einer Figur mit ihrem Schlüssel, neueste zuerst. */
export const listStates = id => db.read('backups', async tx => {
  const index = tx.objectStore('backups').index('character'), [keys, states] = await Promise.all([result(index.getAllKeys(id)), result(index.getAll(id))]);
  return states.map((state, i) => ({ ...state, key: keys[i] })).reverse();
});

/** Entfernt gelöschte Figuren endgültig, mit allen ihren Ständen und aus allen Sammlungen. Inzwischen wiederhergestellte bleiben. */
export const emptyTrash = ids => db.write(['characters', 'backups', 'collections'], async tx => {
  const store = tx.objectStore('backups'), living = new Set(await result(tx.objectStore('characters').getAllKeys()));
  const gone = ids.filter(id => !living.has(id)), collections = tx.objectStore('collections');
  for (const id of gone) for (const key of await result(store.index('character').getAllKeys(id))) store.delete(key);
  for (const c of await result(collections.getAll())) if (c.members.some(id => gone.includes(id))) collections.put({ ...c, members: c.members.filter(id => !gone.includes(id)) });
});

/** Schreibt geprüfte Figuren und hebt dabei jeden ersetzten Stand auf. Alles oder nichts. */
export const putCharacters = (characters, reason) => db.write(['characters', 'backups'], async tx => {
  const store = tx.objectStore('characters');
  for (const character of characters) {
    const stored = await result(store.get(character.id));
    if (stored) keep(tx, stored, reason);
    store.put(stored ? { ...character, changedAt: Math.max(Date.now(), stored.changedAt + 1) } : character);
  }
});

/** Stellt aufgehobene Stände wieder her. Alles oder nichts. */
export const restoreCharacters = async list => putCharacters(list.map(checkCharacter), 'restore');
export const restoreBackup = ({ character }) => restoreCharacters([character]);
