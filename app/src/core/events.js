// Zentrale Vermittlung: Module melden Änderungen nur hier und kennen sich nicht gegenseitig.
// Die Datenbank meldet erst nach dem Commit, deshalb sind Ereignisse nie Teil einer Transaktion.
const subscribers = new Map();

/** Abonniert ein Thema und gibt die Abmeldung zurück. */
export function on(topic, fn) {
  if (!subscribers.has(topic)) subscribers.set(topic, new Set());
  subscribers.get(topic).add(fn);
  return () => subscribers.get(topic).delete(fn);
}

/** Meldet ein Ereignis. Ein fehlerhafter Abonnent hält die übrigen nicht auf. */
export function emit(topic, data) {
  for (const fn of [...(subscribers.get(topic) ?? [])]) {
    try { fn(data); } catch (error) { reportError(error); }
  }
}
