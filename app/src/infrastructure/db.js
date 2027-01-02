// Einziger Zugang zu IndexedDB.
import { emit } from '../core/events.js';
import { autoName } from '../core/text.js';
import { calculate } from '../domain/engine.js';
import { getMethod, oldSentences } from '../domain/methods.js';

const NAME = 'persoenlichkeitsgenerator';
const COPIES_MAX = 3;   // Kopien vor Migrationen

/** Hält die Kernsätze fest, die eine Figur bisher zeigte. Eine beschädigte bleibt, wie sie ist, sonst hielte sie alle anderen auf. */
function withSentences(c) {
  try { return { ...c, sentences: oldSentences(c.methodVersion, calculate(getMethod(c.methodVersion), c.instruments, c.dice)) }; } catch { return c; }
}

/** Schritt n hebt die Datenbank von Version n auf n + 1. Nur anhängen, veröffentlichte Schritte nie ändern. Liest ein Schritt Daten, wartet er darauf, damit der nächste sein Ergebnis sieht. */
const MIGRATIONS = [
  db => {
    db.createObjectStore('characters', { keyPath: 'id' });
    db.createObjectStore('log', { autoIncrement: true });
  },
  async (db, tx) => {
    db.createObjectStore('backups', { autoIncrement: true });   // frühere Stände einzelner Figuren
    const store = tx.objectStore('characters');
    for (const c of await result(store.getAll())) store.put({ ...c, locks: [], changedAt: c.createdAt });
  },
  async (db, tx) => {
    const store = tx.objectStore('characters');
    const all = (await result(store.getAll())).sort((a, b) => a.createdAt - b.createdAt), names = all.map(c => c.name);
    for (const c of all.filter(c => c.name === 'Figur ohne Namen')) {   // so hießen unbenannte Figuren bis Version 2
      const name = autoName(c.createdAt, names);
      names.push(name);
      store.put({ ...c, name });
    }
  },
  async (db, tx) => {
    const store = tx.objectStore('characters');
    for (const c of await result(store.getAll())) store.put({ ...c, narrative: { version: 1, edits: {}, own: [], log: [] } });
  },
  async (db, tx) => {
    const store = tx.objectStore('characters'), backups = tx.objectStore('backups');
    backups.createIndex('character', 'character.id');
    for (const c of await result(store.getAll())) store.put(withSentences(c));
    const [keys, states] = await Promise.all([result(backups.getAllKeys()), result(backups.getAll())]);
    keys.forEach((key, i) => backups.put({ ...states[i], character: withSentences(states[i].character) }, key));
  },
  db => { db.createObjectStore('presets', { keyPath: 'id' }); },   // gespeicherte Vorgabenlisten
  db => { db.createObjectStore('collections', { keyPath: 'id' }); },   // Sammlungen von Figuren
];

/** Fehler mit dem Schlüssel einer verständlichen Meldung. */
export class DbError extends Error {
  constructor(key, cause) { super(key, { cause }); this.key = key; }
}

export const result = request => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

/** Behält in einem fortlaufend nummerierten Bereich nur die neuesten Einträge, mit Index und `key` nur unter denen mit diesem Wert. */
export function prune(store, max, index, key) {
  (index ? store.index(index) : store).getAllKeys(key).onsuccess = e => e.target.result.slice(0, -max).forEach(key => store.delete(key));
}

/** Löst erst nach dem Commit auf. Danach sind die Daten geschrieben. */
const committed = tx => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onabort = () => reject(tx.error ?? new Error('Transaktion abgebrochen'));
});

function openAt(name, version, upgrade) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, version);
    let failure;
    request.onupgradeneeded = async e => {
      // Scheitert ein Schritt, verwirft der Browser das ganze Upgrade und die alte Version bleibt.
      try { await upgrade(request.result, request.transaction, e.oldVersion); } catch (error) { failure = error; request.transaction.abort(); }
    };
    request.onblocked = () => emit('notice', { key: 'error.db.blocked' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(failure ?? request.error);
  });
}

/** Kopiert alle Speicherbereiche in eine eigene Datenbank, bevor eine Migration sie verändert. */
async function backup(name, version) {
  const db = await openAt(name, version, () => {});
  const data = {};
  try {
    const stores = [...db.objectStoreNames];
    if (stores.length) {
      const tx = db.transaction(stores);
      await Promise.all(stores.map(async s => {
        const [keys, values] = await Promise.all([result(tx.objectStore(s).getAllKeys()), result(tx.objectStore(s).getAll())]);
        data[s] = keys.map((key, i) => [key, values[i]]);
      }));
    }
  } finally { db.close(); }
  const target = await openAt(`${name}-backup`, 1, b => b.createObjectStore('snapshots', { autoIncrement: true }));
  try {
    const tx = target.transaction('snapshots', 'readwrite');
    tx.objectStore('snapshots').add({ version, at: Date.now(), data });
    prune(tx.objectStore('snapshots'), COPIES_MAX);
    await committed(tx);
  } finally { target.close(); }
}

/** Kopien, die vor einer Aktualisierung der Datenbank angelegt wurden, neueste zuerst. */
export async function readMigrationBackups(name = NAME) {
  try {
    if (!(await indexedDB.databases()).some(d => d.name === `${name}-backup`)) return [];
    const db = await openAt(`${name}-backup`, 1, () => {});
    try { return (await result(db.transaction('snapshots').objectStore('snapshots').getAll())).reverse(); } finally { db.close(); }
  } catch (error) { throw new DbError('error.db.unavailable', error); }
}

const explain = error => (error?.name === 'QuotaExceededError' ? new DbError('error.db.full', error) : error);

export function createDatabase(name, migrations = MIGRATIONS) {
  let opening = null;

  async function open() {
    try {
      const found = (await indexedDB.databases()).find(d => d.name === name)?.version ?? 0;
      if (found > migrations.length) throw new DbError('error.db.newer');
      if (found && found < migrations.length) await backup(name, found);
      const db = await openAt(name, migrations.length, async (d, tx, old) => { for (const step of migrations.slice(old)) await step(d, tx); });
      db.onversionchange = () => { db.close(); opening = null; emit('notice', { key: 'error.db.outdated' }); };
      db.onclose = () => { opening = null; };   // vom Browser geschlossen: der nächste Zugriff öffnet neu
      return db;
    } catch (error) {
      opening = null;
      throw error instanceof DbError ? error : new DbError('error.db.unavailable', error);
    }
  }
  const connect = () => (opening ??= open());

  return {
    open: connect,
    async get(store, key) { return result((await connect()).transaction(store).objectStore(store).get(key)); },
    async getAll(store) { return result((await connect()).transaction(store).objectStore(store).getAll()); },
    /** Liest zusammengehörige Daten aus demselben Stand. `fn` darf nur auf Anfragen der Transaktion warten. */
    async read(stores, fn) { return fn((await connect()).transaction(stores)); },
    /**
     * Schreibt mehrere Änderungen ganz oder gar nicht. `fn` bekommt die Transaktion und darf nur auf deren Anfragen warten.
     * Nach dem Commit meldet `db:<Speicherbereich>` die Änderung.
     */
    async write(stores, fn) {
      const names = [stores].flat();
      const tx = (await connect()).transaction(names, 'readwrite');
      const done = committed(tx);
      done.catch(() => {});   // sonst meldet der Browser den Abbruch zusätzlich als unbehandelt
      try { await fn(tx); } catch (error) {
        try { tx.abort(); } catch { /* schon abgebrochen */ }
        throw explain(tx.error ?? error);   // nach einem Abbruch durch den Browser nennt nur die Transaktion den Grund
      }
      await done.catch(error => { throw explain(error); });
      names.forEach(s => emit(`db:${s}`));
    },
    async close() { const db = await opening; opening = null; db?.close(); },
  };
}

export const db = createDatabase(NAME);
