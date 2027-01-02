// Verlauf einer Figur, ohne Oberfläche und Datenbank. Ein Ereignis ist `{ id, when, title, text, dice? }`.
// `dice` nennt je geändertem Würfel die Augenzahl vor dem Ereignis. Die Figur selbst zeigt immer den jetzigen Stand, frühere entstehen rückwärts daraus.

/** Würfel vor dem ersten und nach jedem Ereignis, der letzte Eintrag ist der jetzige Stand. */
export const statesOf = ({ dice, timeline }) => timeline.reduceRight((states, event) => [{ ...states[0], ...event.dice }, ...states], [dice]);

/** Jedes Ereignis mit den Augenzahlen, die es setzt (`sets`). In dieser Form lassen sich Ereignisse verschieben, ändern und entfernen. */
export function stepsOf(character) {
  const states = statesOf(character);
  return character.timeline.map(({ dice = {}, ...event }, i) => ({ ...event, sets: Object.fromEntries(Object.keys(dice).map(f => [f, states[i + 1][f]])) }));
}

/** Spielt Ereignisse vom Ausgangsprofil aus ab. */
export function replay(start, steps) {
  const dice = { ...start }, timeline = steps.map(({ sets, ...event }) => {
    const before = Object.fromEntries(Object.keys(sets).map(f => [f, dice[f]]));
    Object.assign(dice, sets);
    return Object.keys(sets).length ? { ...event, dice: before } : event;
  });
  return { dice, timeline };
}

/** Bucht eine Änderung außerhalb des Verlaufs auf das letzte Ereignis mit geänderten Würfeln. So bleibt jeder Stand davor, wie er war. Felder, die es nicht mehr gibt, entfallen. */
export function book(timeline, before, after) {
  const last = timeline.findLastIndex(event => event.dice);
  return timeline.map(({ dice, ...event }, i) => {
    if (!dice) return event;
    const changed = i === last ? Object.entries(before).filter(([f, value]) => after[f] !== value) : [];
    const kept = Object.entries({ ...Object.fromEntries(changed), ...dice }).filter(([f]) => f in after);
    return kept.length ? { ...event, dice: Object.fromEntries(kept) } : event;
  });
}
