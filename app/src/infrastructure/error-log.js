// Dauerhaftes Fehlerprotokoll, die neuesten 200 Einträge.
import { on } from '../core/events.js';
import { db, prune } from './db.js';

const MAX = 200;

async function save(entry) {
  await db.write('log', tx => {
    const store = tx.objectStore('log');
    store.add(entry);
    prune(store, MAX);
  });
}

export function startErrorLog() {
  on('log:entry', entry => save(entry).catch(console.error));   // nicht erneut melden, sonst entsteht eine Schleife
}
export const readLog = async () => (await db.getAll('log')).reverse();
export const clearLog = () => db.write('log', tx => { tx.objectStore('log').clear(); });
