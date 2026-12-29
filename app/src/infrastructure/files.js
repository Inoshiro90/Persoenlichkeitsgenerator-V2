// Dateien speichern und auswählen, dazu die Bitte um dauerhaften Speicher.

export function download(name, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Öffnet die Dateiauswahl und gibt die Datei zurück, `undefined` nach Abbruch. */
export const pickFile = accept => new Promise(resolve => {
  const input = Object.assign(document.createElement('input'), { type: 'file', accept });
  input.onchange = () => resolve(input.files[0]);
  input.oncancel = () => resolve();
  input.click();
});

/** Ob der Browser die Daten dauerhaft behält und wie viele Bytes sie belegen. Was er nicht verrät, bleibt `undefined`. */
export async function storageState() {
  const [persisted, estimate] = await Promise.all([navigator.storage?.persisted?.().catch(() => {}), navigator.storage?.estimate?.().catch(() => {})]);
  return { persisted, usage: estimate?.usage };
}

/** Bittet den Browser, die Daten bei Platzmangel nicht zu löschen. Lehnt er ab, läuft alles weiter wie bisher. */
export const keepStorage = () => navigator.storage?.persist?.().catch(() => {});
