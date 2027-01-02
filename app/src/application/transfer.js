// Figuren und Vorgabenlisten als JSON sichern und wieder einlesen. Vor dem Übernehmen steht fest, was neu, gleich, abweichend oder unbrauchbar ist.
import { fail } from '../domain/errors.js';
import { db } from '../infrastructure/db.js';
import { download } from '../infrastructure/files.js';
import { markSaved, readSaved } from '../infrastructure/settings.js';
import { checkCharacter, NAME_MAX, putCharacters } from './characters.js';
import { checkPreset, putPresets } from './presets.js';

const FORMAT = 'persoenlichkeitsgenerator', FORMAT_VERSION = 6;   // 2: mit Erzähltexten, 3: mit gemerkten Kernsätzen, 4: mit Notizen und Kurzporträt, 5: mit Ursprung angepasster Würfel, 6: mit Vorgabenlisten
export const FILE_MAX = 50_000_000;   // rund 5.000 vollständige Figuren

export const exportText = (characters, presets = []) => JSON.stringify({ format: FORMAT, formatVersion: FORMAT_VERSION, exportedAt: Date.now(), characters, ...(presets.length && { presets }) }, null, 1);

/** Sichert Figuren und Vorgabenlisten als Datei und merkt sich ihren Stand. Ob die Datei wirklich abgelegt wurde, erfährt die App nicht. */
export function saveFile(characters, name, presets = []) {
  download(name, exportText(characters, presets));
  markSaved([...characters, ...presets.map(p => ({ id: p.id, changedAt: p.createdAt }))]);
}

/** Zeitpunkt der letzten Sicherung, wie viele Figuren seitdem neu oder geändert und wie viele Vorgabenlisten neu sind. */
export function backupState(characters, presets) {
  const { at, figures } = readSaved();
  return { at, open: characters.filter(c => figures[c.id] !== c.changedAt).length, lists: presets.filter(p => !(p.id in figures)).length };
}

/** Liest Figuren und Vorgabenlisten einer Datei ungeprüft aus. Die Prüfung macht `planImport`. */
export function parseFile(text) {
  let data;
  try { data = JSON.parse(text); } catch { fail('error.import.json', 'kein JSON'); }
  if (data?.format !== FORMAT || !Number.isInteger(data.formatVersion) || !Array.isArray(data.characters)) fail('error.import.format', data?.format);
  if (data.formatVersion > FORMAT_VERSION) fail('error.import.newer', data.formatVersion);
  return { characters: data.characters, presets: Array.isArray(data.presets) ? data.presets : [] };
}

/** Alles außer den Zeitpunkten. Die Reihenfolge der Würfel, Instrumente und Sperren ist unerheblich. */
const content = c => JSON.stringify([c.name, c.methodVersion, c.instruments.toSorted((a, b) => a - b), Object.entries(c.dice).sort(), Object.entries(c.sentences ?? {}).sort(), c.locks.toSorted(), c.narrative, Object.entries(c.notes ?? {}).sort(), Object.entries(c.pins ?? {}).sort(), Object.entries(c.origin ?? {}).sort()]);

/** Vergleicht mit dem Bestand, ohne etwas zu schreiben. `stored` nennt den Bestand nach Kennung, `lists` die neuen Vorgabenlisten. */
export async function planImport(list, presets = []) {
  const stored = new Map((await db.getAll('characters')).map(c => [c.id, c]));
  const plan = { added: [], same: [], different: [], skipped: [], lists: [], stored }, seen = new Set();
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
  const listed = new Set((await db.getAll('presets')).map(p => p.id));
  for (const raw of presets) {
    try {
      const preset = checkPreset(raw);
      if (listed.has(preset.id)) continue;   // gleiche Kennung, gleicher Inhalt
      listed.add(preset.id);
      plan.lists.push(preset);
    } catch (error) {
      if (!error.key) throw error;
      plan.skipped.push({ name: typeof raw?.name === 'string' ? raw.name.slice(0, NAME_MAX) : '', key: error.key });
    }
  }
  return plan;
}

/** Übernimmt den Plan. Abweichende Figuren ersetzen die vorhandenen oder kommen als Kopie mit neuer Kennung dazu. */
export async function applyImport({ added, different, lists }, replace, suffix) {
  const copy = c => ({ ...c, id: crypto.randomUUID(), name: c.name.slice(0, NAME_MAX - suffix.length) + suffix });
  if (lists.length) await putPresets(lists);
  await putCharacters([...added, ...(replace ? different : different.map(copy))], 'import');
}
