// Sammlungen: benannte Listen von Figuren, etwa eine Kampagne oder Fraktion. Sie ordnen Figuren und besitzen sie nicht.
import { fail } from '../domain/errors.js';
import { db, result } from '../infrastructure/db.js';
import { NAME_MAX } from './characters.js';

export const NOTE_MAX = 2000;
const isId = id => typeof id === 'string' && /^[\w-]{1,64}$/.test(id);

/** Prüft eine Sammlung vollständig und gibt eine saubere Kopie zurück. Sie kann aus einer fremden Datei stammen. */
export function checkCollection(raw) {
  const need = (ok, what) => ok || fail('error.collection.damaged', `Sammlung: ${what}`), isTime = n => Number.isSafeInteger(n) && n >= 0 && n <= 8.64e15;
  need(raw && typeof raw === 'object', 'fehlt');
  const { id, name, note, members, createdAt, changedAt } = raw;
  need(isId(id), 'Kennung');
  need(typeof name === 'string' && name.trim() && name.length <= NAME_MAX, 'Name');
  need(typeof note === 'string' && note.length <= NOTE_MAX, 'Notiz');
  need(Array.isArray(members) && members.every(isId) && new Set(members).size === members.length, 'Figuren');
  need(isTime(createdAt) && isTime(changedAt), 'Zeitpunkt');
  return { id, name, note, members: [...members], createdAt, changedAt };
}

/** Alle Sammlungen nach Namen. `members` kann Figuren im Papierkorb nennen, sie zählen wieder, sobald sie zurück sind. */
export const listCollections = async () => (await db.getAll('collections')).sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));

export function newCollection(name, note = '', members = []) {
  const createdAt = Date.now();
  return checkCollection({ id: crypto.randomUUID(), name, note, members, createdAt, changedAt: createdAt });
}

/** Fügt Sammlungen an. Eine vorhandene Kennung wird ersetzt, das macht auch das Löschen rückgängig. */
export const putCollections = list => db.write('collections', tx => { for (const collection of list) tx.objectStore('collections').put(collection); });
export const deleteCollection = id => db.write('collections', tx => { tx.objectStore('collections').delete(id); });

const touched = (old, changes) => ({ ...old, ...changes, changedAt: Math.max(Date.now(), old.changedAt + 1) });

/** Ändert Name und Notiz. Die Zuordnung liest es frisch, ein anderer Tab kann sie inzwischen geändert haben. */
export const editCollection = (id, { name, note }) => db.write('collections', async tx => {
  const store = tx.objectStore('collections'), old = await result(store.get(id));
  if (old) store.put(checkCollection(touched(old, { name, note })));
});

/** Ordnet Figuren zu. `changes` nennt je Sammlung, ob sie hinein- (`true`) oder herausgehören, `created` eine neue Sammlung, die sie gleich enthält. */
export const assign = (ids, changes, created) => db.write('collections', async tx => {
  const store = tx.objectStore('collections');
  for (const [id, inside] of changes) {
    const old = await result(store.get(id));
    if (old) store.put(touched(old, { members: [...old.members.filter(m => !ids.includes(m)), ...(inside ? ids : [])] }));
  }
  if (created) store.add(created);
});

/** Übernimmt Sammlungen aus einer Datei. Eine vorhandene wird ergänzt, niemand fällt heraus. Name und Notiz ersetzt nur `replace`. */
export const mergeCollections = (list, replace) => db.write('collections', async tx => {
  const store = tx.objectStore('collections');
  for (const collection of list) {
    const old = await result(store.get(collection.id));
    store.put(old ? touched(old, { ...(replace && { name: collection.name, note: collection.note }), members: [...new Set([...old.members, ...collection.members])] }) : collection);
  }
});
