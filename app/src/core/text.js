import de from '../texts/de.js';

/** Text zur Anzahl, mit eigener Form für die Einzahl. */
export const count = (key, n) => t(`${key}.${n === 1 ? 'one' : 'other'}`, { n });

/** Automatischer Name aus dem Zeitpunkt, zum Beispiel „Figur 2026-12-27 21:04:05“. Ist er vergeben, folgt -2, -3 und so weiter. */
export function autoName(at, taken) {
  const name = t('create.unnamed', { at: new Date(at).toLocaleString('sv') });
  let next = name;
  for (let n = 2; taken.includes(next); n++) next = `${name}-${n}`;
  return next;
}

export const capitalize = text => text[0].toUpperCase() + text.slice(1);

/** Text zum Schlüssel. Ein unbekannter Schlüssel ist ein Programmierfehler und fällt sofort auf. */
export function t(key, values = {}) {
  if (!(key in de)) throw new Error(`Unbekannter Text: ${key}`);
  return de[key].replace(/\{(\w+)\}/g, (_, name) => values[name]);
}
