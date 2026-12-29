/** Bricht ab. `key` ist die verständliche Meldung, `detail` steht nur im Fehlerprotokoll. */
export function fail(key, detail) { throw Object.assign(new Error(`${key}: ${detail}`), { key }); }
