// Gespeicherte Vorgabenlisten für „Figur gezielt formen“. Eine Liste ändert sich nach dem Speichern nicht mehr, gleiche Kennung heißt gleicher Inhalt.
import { fail } from '../domain/errors.js';
import { currentMethod, getMethod } from '../domain/methods.js';
import { ARCHETYPES, LEVELS, MBTI, TRAITS } from '../domain/shape.js';
import { db } from '../infrastructure/db.js';
import { NAME_MAX } from './characters.js';

const WHY_MAX = 200;

/** Prüft eine Liste vollständig und gibt eine saubere Kopie zurück. Sie kann aus einer fremden Datei stammen. */
export function checkPreset(raw) {
  const need = (ok, what) => ok || fail('error.preset.damaged', `Vorgabenliste: ${what}`);
  need(raw && typeof raw === 'object', 'fehlt');
  const { id, name, createdAt, methodVersion, wishes, archetype, shadows, letters, dice } = raw;
  need(typeof id === 'string' && /^[\w-]{1,64}$/.test(id), 'Kennung');
  need(typeof name === 'string' && name.trim() && name.length <= NAME_MAX, 'Name');
  need(Number.isSafeInteger(createdAt) && createdAt >= 0 && createdAt <= 8.64e15, 'Zeitpunkt');
  need(Number.isInteger(methodVersion) && methodVersion > 0, 'Methodenversion');
  getMethod(methodVersion);
  need(Array.isArray(wishes) && wishes.length > 0 && wishes.every(Array.isArray) && new Set(wishes.map(([trait]) => trait)).size === wishes.length, 'Vorgaben');
  need(archetype === null || Object.hasOwn(ARCHETYPES, archetype), 'Archetyp');
  need(typeof shadows === 'boolean' && Array.isArray(letters) && letters.length === MBTI.length && letters.every((l, i) => l === null || MBTI[i].slice(0, 2).includes(l)), 'Typ');
  need(Array.isArray(dice) && dice.length === currentMethod.fields.length && dice.every(n => Number.isInteger(n) && n >= 1 && n <= 6), 'Würfel');
  return { id, name, createdAt, methodVersion, archetype, shadows, letters: [...letters], dice: [...dice], wishes: wishes.map(([trait, wish]) => {
    const { lo, hi, why, source, picked } = wish ?? {};
    need(TRAITS.some(t => t.id === trait) && LEVELS.includes(lo) && LEVELS.includes(hi) && lo <= hi, trait);
    need(why === undefined || (typeof why === 'string' && why.length <= WHY_MAX), trait);
    return [trait, { lo, hi, ...(why !== undefined && { why }), ...(source === true && { source }), ...(picked === true && { picked }) }];
  }) };
}

/** Speichert die Vorgaben aus „Figur gezielt formen“. `dice` erfüllt sie nachweislich und hilft beim Laden, wenn der neue Wurf weit weg liegt. */
export const savePreset = (name, { wishes, archetype, shadows, letters, dice }) =>
  putPresets([checkPreset({ id: crypto.randomUUID(), name, createdAt: Date.now(), methodVersion: currentMethod.version, wishes: [...wishes], archetype, shadows, letters, dice })]);

export const putPresets = presets => db.write('presets', tx => { for (const preset of presets) tx.objectStore('presets').put(preset); });
export const deletePreset = id => db.write('presets', tx => { tx.objectStore('presets').delete(id); });

/** Alle Listen, neueste zuerst. */
export const listPresets = async () => (await db.getAll('presets')).sort((a, b) => b.createdAt - a.createdAt);
