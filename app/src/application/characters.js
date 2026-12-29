// Figuren erzeugen, ändern, speichern und laden.
import { calculate, dependents, fieldsOf, lockedFields, rollDice, rollDie, traitsOf } from '../domain/engine.js';
import { autoName } from '../core/text.js';
import { fail } from '../domain/errors.js';
import { chooseSentences, currentMethod, getMethod, oldSentences, sentenceCount } from '../domain/methods.js';
import { getRules } from '../domain/narrative.js';
import { checkNarrative, emptyNarrative } from './narrative.js';
import { db, prune, result } from '../infrastructure/db.js';

export const NAME_MAX = 80;
const BACKUPS_MAX = 20;   // je Figur
const summary = results => Object.fromEntries(results.map(({ id, sum, level }) => [id, { sum, level }]));

/** Würfelt eine neue Figur, ohne sie zu speichern. */
export function generateCharacter(name, instruments, die) {
  const dice = rollDice(currentMethod, instruments, die), createdAt = Date.now(), calculated = calculate(currentMethod, instruments, dice);
  return {
    id: crypto.randomUUID(), name, createdAt, changedAt: createdAt,
    methodVersion: currentMethod.version, instruments: [...instruments], locks: [], dice,
    results: summary(calculated), sentences: chooseSentences(currentMethod.version, calculated), narrative: emptyNarrative(currentMethod.version),
  };
}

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
  const { id, name, createdAt, changedAt = createdAt, methodVersion, instruments, locks = [], dice, results } = raw;
  need(typeof id === 'string' && /^[\w-]{1,64}$/.test(id), 'Kennung');
  need(typeof name === 'string' && name.trim() && name.length <= NAME_MAX, 'Name');
  need(isTime(createdAt) && isTime(changedAt), 'Zeitpunkt');
  need(Number.isInteger(methodVersion) && methodVersion > 0, 'Methodenversion');
  const method = getMethod(methodVersion), narrative = checkNarrative(raw.narrative === undefined ? emptyNarrative(methodVersion) : raw.narrative);
  need(getRules(narrative.version).method === methodVersion, 'Erzählregeln passen nicht zur Methode');
  for (const list of [instruments, locks]) need(Array.isArray(list) && new Set(list).size === list.length, 'Liste');
  for (const part of [dice, results]) need(part && typeof part === 'object', 'Würfel oder Ergebnisse');
  const fields = fieldsOf(method, instruments), traits = traitsOf(method, instruments);
  need(Object.keys(dice).length === fields.length, 'Würfel');
  need(locks.every(l => fields.includes(l) || traits.some(t => t.id === l)), 'Sperren');
  const sentences = raw.sentences === undefined ? oldSentences(methodVersion, calculate(method, instruments, dice)) : raw.sentences;   // bis JSON-Format 2
  return {
    id, name, createdAt, changedAt, methodVersion, instruments: [...instruments], locks: [...locks],
    dice: Object.fromEntries(fields.map(f => [f, dice[f]])),
    results: summary(calculateCharacter({ ...raw, sentences })), sentences: Object.fromEntries(traits.map(({ id }) => [id, sentences[id]])), narrative,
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
  const character = await db.get('characters', id);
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

async function update(base, changes, reason) {
  const next = { ...base, ...changes, changedAt: Math.max(Date.now(), base.changedAt + 1) };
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

/** Wählt für eine Eigenschaft einen anderen Kernsatz derselben Seite. */
export const setSentence = (base, traitId, number) => update(base, { sentences: { ...base.sentences, [traitId]: number } });

/** Würfelt die ungesperrten unter den Feldern neu, ohne zu speichern. `changes` nennt jede Eigenschaft mit neuen Augenzahlen. Einen neuen Kernsatz bekommt sie nur, wenn sie die Seite wechselt. */
export function rerollCharacter(base, fields, die = rollDie) {
  const method = getMethod(base.methodVersion), locked = lockedFields(method, base.locks);
  const rolled = fields.filter(f => !locked.has(f));
  const dice = { ...base.dice, ...Object.fromEntries(rolled.map(f => [f, die()])) };
  const calculated = calculate(method, base.instruments, dice), results = summary(calculated), sentences = chooseSentences(method.version, calculated);
  for (const { id, level } of calculated) if (level * base.results[id].level > 0) sentences[id] = base.sentences[id];
  const changes = dependents(method, base.instruments, rolled.filter(f => dice[f] !== base.dice[f]))
    .map(({ id, name }) => ({ id, name, before: base.results[id], after: results[id] }));
  return { dice, results, sentences, rolled, locked: fields.length - rolled.length, changes };
}

/** Übernimmt neu gewürfelte Augenzahlen. Der bisherige Stand bleibt als früherer Stand erhalten. */
export const applyReroll = (base, { dice, results, sentences }) => update(base, { dice, results, sentences }, 'reroll');

export async function deleteCharacter(base) {
  await db.write(['characters', 'backups'], async tx => {
    keep(tx, await unchanged(tx, base), 'delete');
    tx.objectStore('characters').delete(base.id);
  });
}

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

/** Entfernt gelöschte Figuren endgültig, mit allen ihren Ständen. Inzwischen wiederhergestellte bleiben. */
export const emptyTrash = ids => db.write(['characters', 'backups'], async tx => {
  const store = tx.objectStore('backups'), living = new Set(await result(tx.objectStore('characters').getAllKeys()));
  for (const id of ids.filter(id => !living.has(id))) for (const key of await result(store.index('character').getAllKeys(id))) store.delete(key);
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

export const restoreBackup = async ({ character }) => putCharacters([checkCharacter(character)], 'restore');
