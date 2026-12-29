import { emit } from './events.js';
import { t } from './text.js';

const seen = new Map();

/** Zeichnet einen Fehler auf und zeigt eine verständliche Meldung (`key`) an. Gleiche Meldungen erscheinen höchstens alle 30 Sekunden. */
export function report(error, key = 'error.unexpected') {
  console.error(error);
  const message = t(key), at = Date.now(), text = String(error), stack = error?.stack ?? '';
  emit('log:entry', { at, message, detail: stack.includes(text) ? stack : `${text}\n${stack}` });   // Firefox und Safari nennen im Stack die Meldung nicht
  if (at - (seen.get(key) ?? -Infinity) < 30_000) return;
  seen.set(key, at);
  emit('notice', { message });
}

export function catchGlobalErrors() {
  addEventListener('error', e => {
    if (e.error) report(e.error);   // ohne Fehlerobjekt: Hinweise wie „ResizeObserver loop“
  });
  addEventListener('unhandledrejection', e => report(e.reason));
}
