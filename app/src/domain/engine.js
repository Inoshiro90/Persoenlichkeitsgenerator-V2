// Würfeln und Berechnen, ohne Oberfläche und Datenbank. Die Methode kommt als Daten aus method-<Version>.js.
// Abhängigkeiten haben genau eine Ebene: Feld zu Eigenschaft. Darum braucht es keine Reihenfolge, und Zyklen sind ausgeschlossen.
import { fail } from './errors.js';

export const MIDDLE = 31.5;   // Mitte der Summen von 9 bis 54
export const parse = ref => (ref.startsWith('-') ? { field: ref.slice(1), mirrored: true } : { field: ref, mirrored: false });

/** Die neun Felder einer Eigenschaft, ohne Vorzeichen. */
export const ownFields = trait => trait.fields.map(ref => parse(ref).field);

function freeze(value) {
  if (typeof value === 'object') Object.values(value).forEach(freeze);
  return Object.freeze(value);
}

/** Prüft eine Methode vollständig, sperrt sie gegen Änderungen und gibt sie zurück. Nennt alle Fehler auf einmal. */
export function checkMethod(method) {
  const errors = [], fields = new Set(method.fields), used = new Set(), seen = new Set(), ids = new Set(method.instruments.map(i => i.id));
  if (fields.size !== method.fields.length) errors.push('Feld doppelt angelegt');
  if (ids.size !== method.instruments.length) errors.push('Instrument doppelt angelegt');
  for (const trait of method.instruments.flatMap(i => i.traits)) {
    const { id } = trait;
    if (seen.has(id)) errors.push(`${id}: Eigenschaft doppelt angelegt`);
    seen.add(id);
    const own = ownFields(trait);
    if (own.length !== 9 || new Set(own).size !== 9) errors.push(`${id}: braucht neun verschiedene Felder`);
    for (const field of own) {
      if (!fields.has(field)) errors.push(`${id}: „${field}“ ist kein Feld`);   // auch ein Verweis auf eine Eigenschaft, also jeder Zyklus
      used.add(field);
    }
  }
  for (const field of fields) if (!used.has(field)) errors.push(`${field}: Feld wird nicht benutzt`);
  for (const [scope, list] of Object.entries(method.scopes)) for (const id of list) if (!ids.has(id)) errors.push(`${scope}: Instrument ${id} fehlt`);
  const { levels } = method;
  if (levels[0]?.min !== 9 || levels.at(-1)?.max !== 54 || levels.some((l, i) => l.min > l.max || (i && l.min !== levels[i - 1].max + 1))) errors.push('Stufen decken 9 bis 54 nicht lückenlos ab');
  if (errors.length) throw new Error(`Methode ${method.version} ist ungültig: ${errors.join('; ')}`);
  return freeze(method);
}

/** Eigenschaften der gewählten Instrumente in der Reihenfolge der Methode. */
export function traitsOf(method, instrumentIds) {
  const traits = method.instruments.filter(i => instrumentIds.includes(i.id)).flatMap(i => i.traits);
  if (!traits.length || instrumentIds.some(id => !method.instruments.some(i => i.id === id))) fail('error.character.damaged', `Instrumente: ${instrumentIds}`);
  return traits;
}

/** Alle Felder, die die gewählten Instrumente ablesen, jedes einmal. */
export function fieldsOf(method, instrumentIds) {
  const used = new Set(traitsOf(method, instrumentIds).flatMap(ownFields));
  return method.fields.filter(f => used.has(f));
}

/** Alle Felder, die gesperrte Eigenschaften oder Felder festhalten. Gespeichert wird, was gesperrt wurde: So löst das Entsperren einer Eigenschaft keine andere. */
export const lockedFields = (method, locks) =>
  new Set([...locks.filter(id => method.fields.includes(id)), ...method.instruments.flatMap(i => i.traits).filter(t => locks.includes(t.id)).flatMap(ownFields)]);

/** Eigenschaften der Auswahl, die mindestens eines der Felder ablesen. */
export const dependents = (method, instrumentIds, fields) =>
  traitsOf(method, instrumentIds).filter(t => ownFields(t).some(f => fields.includes(f)));

/** Gleich verteilte Augenzahl. Bytes ab 252 fallen weg, sonst kämen 1 bis 4 häufiger vor. */
export function rollDie() {
  const byte = new Uint8Array(1);
  do crypto.getRandomValues(byte); while (byte[0] >= 252);
  return byte[0] % 6 + 1;
}

/** Würfelt jedes benötigte Feld genau einmal. Tests geben für `die` eine feste Folge vor. */
export const rollDice = (method, instrumentIds, die = rollDie) =>
  Object.freeze(Object.fromEntries(fieldsOf(method, instrumentIds).map(f => [f, die()])));

/** Berechnet alle gewählten Eigenschaften. `parts` zeigt, aus welchen Feldern jede Summe entsteht. */
export function calculate(method, instrumentIds, dice) {
  return traitsOf(method, instrumentIds).map(({ id, fields }) => {
    const parts = fields.map(ref => {
      const { field, mirrored } = parse(ref), rolled = dice[field];
      if (!Number.isInteger(rolled) || rolled < 1 || rolled > 6) fail('error.character.damaged', `Feld ${field}: ${rolled}`);
      return { field, mirrored, rolled, value: mirrored ? 7 - rolled : rolled };
    });
    const sum = parts.reduce((s, p) => s + p.value, 0);
    return { id, parts, sum, level: method.levels.find(l => sum <= l.max).level };
  });
}
