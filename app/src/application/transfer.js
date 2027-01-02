// Figuren, Vorgabenlisten und Sammlungen als JSON sichern und wieder einlesen. Vor dem Übernehmen steht fest, was neu, gleich, abweichend oder unbrauchbar ist.
import { fail } from '../domain/errors.js';
import { db } from '../infrastructure/db.js';
import { download } from '../infrastructure/files.js';
import { markSaved, readSaved } from '../infrastructure/settings.js';
import { checkCharacter, NAME_MAX, putCharacters } from './characters.js';
import { checkCollection, mergeCollections } from './collections.js';
import { checkPreset, putPresets } from './presets.js';

const FORMAT = 'persoenlichkeitsgenerator', FORMAT_VERSION = 7;   // 2: mit Erzähltexten, 3: mit gemerkten Kernsätzen, 4: mit Notizen und Kurzporträt, 5: mit Ursprung angepasster Würfel, 6: mit Vorgabenlisten, 7: mit Sammlungen, Verlauf und Herkunft von Kopien
export const FILE_MAX = 50_000_000;   // rund 5.000 vollständige Figuren

/** Sammlungen nennen in der Datei nur Figuren, die auch darin stehen. */
export function exportText(characters, presets = [], collections = []) {
  const ids = new Set(characters.map(c => c.id)), lists = collections.map(c => ({ ...c, members: c.members.filter(id => ids.has(id)) }));
  return JSON.stringify({ format: FORMAT, formatVersion: FORMAT_VERSION, exportedAt: Date.now(), characters, ...(presets.length && { presets }), ...(lists.length && { collections: lists }) }, null, 1);
}

/** Sichert Figuren, Vorgabenlisten und Sammlungen als Datei und merkt sich ihren Stand. Ob die Datei wirklich abgelegt wurde, erfährt die App nicht. */
export function saveFile(characters, name, presets = [], collections = []) {
  download(name, exportText(characters, presets, collections));
  markSaved([...characters, ...collections, ...presets.map(p => ({ id: p.id, changedAt: p.createdAt }))]);
}

/** Zeitpunkt der letzten Sicherung, wie viele Figuren und Sammlungen seitdem neu oder geändert und wie viele Vorgabenlisten neu sind. */
export function backupState(characters, presets, collections) {
  const { at, figures } = readSaved();
  const unsaved = list => list.filter(c => figures[c.id] !== c.changedAt).length;
  return { at, open: unsaved(characters), collections: unsaved(collections), lists: presets.filter(p => !(p.id in figures)).length };
}

/** Liest Figuren, Vorgabenlisten und Sammlungen einer Datei ungeprüft aus. Die Prüfung macht `planImport`. */
export function parseFile(text) {
  let data;
  try { data = JSON.parse(text); } catch { fail('error.import.json', 'kein JSON'); }
  if (data?.format !== FORMAT || !Number.isInteger(data.formatVersion) || !Array.isArray(data.characters)) fail('error.import.format', data?.format);
  if (data.formatVersion > FORMAT_VERSION) fail('error.import.newer', data.formatVersion);
  const list = part => (Array.isArray(part) ? part : []);
  return { characters: data.characters, presets: list(data.presets), collections: list(data.collections) };
}

/** Alles außer den Zeitpunkten. Die Reihenfolge der Würfel, Instrumente und Sperren ist unerheblich. */
const content = c => JSON.stringify([c.name, c.methodVersion, c.instruments.toSorted((a, b) => a - b), Object.entries(c.dice).sort(), Object.entries(c.sentences ?? {}).sort(), c.locks.toSorted(), c.narrative, Object.entries(c.notes ?? {}).sort(), Object.entries(c.pins ?? {}).sort(), Object.entries(c.origin ?? {}).sort(),
  (c.timeline ?? []).map(({ id, when, title, text, dice = {} }) => [id, when, title, text, Object.entries(dice).sort()]), c.copyOf?.id]);

/** Vergleicht mit dem Bestand, ohne etwas zu schreiben. `stored` nennt den Bestand nach Kennung, `lists` die neuen Vorgabenlisten, `collections` die neuen und abweichenden Sammlungen. `renamed` sagt, ob eine davon hier anders heißt oder eine andere Notiz hat. */
export async function planImport(list, presets = [], collections = []) {
  const stored = new Map((await db.getAll('characters')).map(c => [c.id, c]));
  const plan = { added: [], same: [], different: [], skipped: [], lists: [], collections: [], renamed: false, stored }, seen = new Set();
  /** Unbrauchbare Einträge nennt der Plan, die übrigen gelten. */
  const each = (list, read) => list.forEach(raw => {
    try { read(raw); } catch (error) {
      if (!error.key) throw error;
      plan.skipped.push({ name: typeof raw?.name === 'string' ? raw.name.slice(0, NAME_MAX) : '', key: error.key });
    }
  });
  each(list, raw => {
    const character = checkCharacter(raw), old = stored.get(character.id);
    if (seen.has(character.id)) fail('error.character.damaged', 'Kennung doppelt');
    seen.add(character.id);
    plan[!old ? 'added' : content(old) === content(character) ? 'same' : 'different'].push(character);
  });
  const listed = new Set((await db.getAll('presets')).map(p => p.id));
  each(presets, raw => {
    const preset = checkPreset(raw);
    if (listed.has(preset.id)) return;   // gleiche Kennung, gleicher Inhalt
    listed.add(preset.id);
    plan.lists.push(preset);
  });
  const known = new Map((await db.getAll('collections')).map(c => [c.id, c])), usable = new Set([...stored.keys(), ...[plan.added, plan.same, plan.different].flat().map(c => c.id)]), read = new Set();
  each(collections, raw => {
    const checked = checkCollection(raw), collection = { ...checked, members: checked.members.filter(id => usable.has(id)) }, old = known.get(collection.id);
    if (read.has(collection.id)) fail('error.collection.damaged', 'Kennung doppelt');
    read.add(collection.id);
    const renamed = old && (old.name !== collection.name || old.note !== collection.note);
    if (old && !renamed && collection.members.every(id => old.members.includes(id))) return;
    plan.renamed ||= Boolean(renamed);
    plan.collections.push(collection);
  });
  return plan;
}

/** Übernimmt den Plan. Abweichende Figuren ersetzen die vorhandenen oder kommen als Kopie mit neuer Kennung dazu, auch in die Sammlungen der Datei. */
export async function applyImport({ added, different, lists, collections }, replace, suffix) {
  const copy = c => ({ ...c, id: crypto.randomUUID(), name: c.name.slice(0, NAME_MAX - suffix.length) + suffix });
  if (lists.length) await putPresets(lists);
  const copies = new Map(replace ? [] : different.map(c => [c.id, copy(c)]));
  await putCharacters([...added, ...different.map(c => copies.get(c.id) ?? c)], 'import');
  if (collections.length) await mergeCollections(collections.map(c => ({ ...c, members: c.members.flatMap(id => (copies.has(id) ? [id, copies.get(id).id] : [id])) })), replace);
}
