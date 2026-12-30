// Figuren als JSON sichern und wieder einlesen. Vor dem Übernehmen steht fest, was neu, gleich, abweichend oder unbrauchbar ist.
import { fail } from '../domain/errors.js';
import { db } from '../infrastructure/db.js';
import { download } from '../infrastructure/files.js';
import { markSaved, readSaved } from '../infrastructure/settings.js';
import { checkCharacter, NAME_MAX, putCharacters } from './characters.js';

const FORMAT = 'persoenlichkeitsgenerator', FORMAT_VERSION = 5;   // 2: mit Erzähltexten, 3: mit gemerkten Kernsätzen, 4: mit Notizen und Kurzporträt, 5: mit Ursprung angepasster Würfel
export const FILE_MAX = 50_000_000;   // rund 5.000 vollständige Figuren

export const exportText = characters => JSON.stringify({ format: FORMAT, formatVersion: FORMAT_VERSION, exportedAt: Date.now(), characters }, null, 1);

/** Sichert Figuren als Datei und merkt sich ihren Stand. Ob die Datei wirklich abgelegt wurde, erfährt die App nicht. */
export function saveFile(characters, name) {
  download(name, exportText(characters));
  markSaved(characters);
}

/** Zeitpunkt der letzten Sicherung und wie viele Figuren seitdem neu oder geändert sind. */
export function backupState(characters) {
  const { at, figures } = readSaved();
  return { at, open: characters.filter(c => figures[c.id] !== c.changedAt).length };
}

/** Liest die Figuren einer Datei ungeprüft aus. Die Prüfung macht `planImport`. */
export function parseFile(text) {
  let data;
  try { data = JSON.parse(text); } catch { fail('error.import.json', 'kein JSON'); }
  if (data?.format !== FORMAT || !Number.isInteger(data.formatVersion) || !Array.isArray(data.characters)) fail('error.import.format', data?.format);
  if (data.formatVersion > FORMAT_VERSION) fail('error.import.newer', data.formatVersion);
  return data.characters;
}

/** Alles außer den Zeitpunkten. Die Reihenfolge der Würfel, Instrumente und Sperren ist unerheblich. */
const content = c => JSON.stringify([c.name, c.methodVersion, c.instruments.toSorted((a, b) => a - b), Object.entries(c.dice).sort(), Object.entries(c.sentences ?? {}).sort(), c.locks.toSorted(), c.narrative, Object.entries(c.notes ?? {}).sort(), Object.entries(c.pins ?? {}).sort(), Object.entries(c.origin ?? {}).sort()]);

/** Vergleicht mit dem Bestand, ohne etwas zu schreiben. `stored` nennt den Bestand nach Kennung. */
export async function planImport(list) {
  const stored = new Map((await db.getAll('characters')).map(c => [c.id, c]));
  const plan = { added: [], same: [], different: [], skipped: [], stored }, seen = new Set();
  for (const raw of list) {
    try {
      const character = checkCharacter(raw), old = stored.get(character.id);
      if (seen.has(character.id)) fail('error.character.damaged', 'Kennung doppelt');
      seen.add(character.id);
      plan[!old ? 'added' : content(old) === content(character) ? 'same' : 'different'].push(character);
    } catch (error) {
      if (!error.key) throw error;
      plan.skipped.push({ name: typeof raw?.name === 'string' ? raw.name.slice(0, NAME_MAX) : '', key: error.key });
    }
  }
  return plan;
}

/** Übernimmt den Plan. Abweichende Figuren ersetzen die vorhandenen oder kommen als Kopie mit neuer Kennung dazu. */
export function applyImport({ added, different }, replace, suffix) {
  const copy = c => ({ ...c, id: crypto.randomUUID(), name: c.name.slice(0, NAME_MAX - suffix.length) + suffix });
  return putCharacters([...added, ...(replace ? different : different.map(copy))], 'import');
}
