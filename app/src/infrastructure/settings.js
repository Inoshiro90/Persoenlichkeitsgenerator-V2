// Kleine Geräteeinstellungen in LocalStorage. Alles andere gehört in die Datenbank.
import { emit } from '../core/events.js';
import { report } from '../core/log.js';

const KEY = 'pg:settings';
export const OPTIONS = Object.freeze({
  scheme: ['auto', 'light', 'dark'],
  contrast: ['standard', 'medium', 'high'],
  textLength: ['long', 'medium', 'short'],
  traitNames: ['shown', 'hidden'],
  adjectives: ['123', '12', '13', '23', '1', '2', '3'],   // gezeigte Stärken: 1 schwach, 2 moderat, 3 stark
  view: ['texts', 'charts'],
  levelColors: ['shown', 'hidden'],
  sort: ['method', 'positive', 'negative', 'strong'],
  strengths: ['123', '12', '13', '23', '1', '2', '3'],   // wie adjectives, für die Eigenschaften der Bereiche
  side: ['both', 'positive', 'negative'],
  evidence: ['possible', 'plausible', 'strong'],   // schwächste Stufe, die noch gezeigt wird
});

/** Gültige Einstellungen, der erste Wert je Option ist der Standard. */
export function sanitize(raw) {
  return Object.fromEntries(Object.entries(OPTIONS).map(([name, values]) => [name, values.includes(raw?.[name]) ? raw[name] : values[0]]));
}

function read() {
  try { return sanitize(JSON.parse(localStorage.getItem(KEY))); } catch { return sanitize(null); }   // gesperrt oder beschädigt: Standard
}

let current;
export const getSettings = () => (current ??= read());

export function setSetting(name, value) {
  current = sanitize({ ...getSettings(), [name]: value });
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch (error) { report(error, 'error.settings'); }
  emit('settings', current);
}

const SAVED = 'pg:saved';
/** Welche Figur in welchem Stand zuletzt in einer Sicherungsdatei war: `{ at, figures: { Kennung: changedAt } }`. */
export function readSaved() {
  try {
    const { at, figures } = JSON.parse(localStorage.getItem(SAVED));
    if (Number.isFinite(at) && figures && typeof figures === 'object') return { at, figures };
  } catch { /* noch nichts gesichert, gesperrt oder beschädigt */ }
  return { figures: {} };
}
export function markSaved(characters) {
  const figures = { ...readSaved().figures, ...Object.fromEntries(characters.map(c => [c.id, c.changedAt])) };
  try { localStorage.setItem(SAVED, JSON.stringify({ at: Date.now(), figures })); } catch { /* der Hinweis bleibt dann stehen, die Datei gibt es trotzdem */ }
}
