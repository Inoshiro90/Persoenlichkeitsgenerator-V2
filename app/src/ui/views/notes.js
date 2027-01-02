// Reiter „Notizen“: Grunddaten und freier Text. Speichert von selbst, Würfel und Ergebnisse bleiben unberührt.
import { NOTES, saveNotes } from '../../application/characters.js';
import { t } from '../../core/text.js';
import { h } from '../dom.js';
import { act, card } from '../parts.js';
import { timelineCard } from './timeline.js';

const PAUSE = 600;   // Millisekunden ohne Eingabe, danach wird gespeichert
const ROWS = { look: 3, secret: 3, text: 10 };

export function notesTab(figure) {
  const status = h('p', { class: 'meta', role: 'status' }, t('notes.hint')), open = new Set();   // geändert und noch nicht gespeichert
  const inputs = Object.fromEntries(Object.entries(NOTES).map(([key, maxlength]) =>
    [key, h(key in ROWS ? 'textarea' : 'input', { id: `note-${key}`, maxlength, rows: ROWS[key], autocomplete: 'off' })]));
  let timer;
  const save = act(async () => {
    clearTimeout(timer);
    if (!open.size) return;
    const keys = [...open], changes = Object.fromEntries(keys.map(key => [key, inputs[key].value.trim()]));
    open.clear();
    try { await saveNotes(figure.id, changes); } catch (error) {
      keys.forEach(key => open.add(key));   // der Text bleibt im Feld, die nächste Eingabe versucht es erneut
      status.textContent = t('notes.failed');
      throw error;
    }
    status.textContent = t(open.size ? 'notes.saving' : 'notes.saved');
  });
  for (const [key, input] of Object.entries(inputs)) {
    input.addEventListener('input', () => {
      open.add(key);
      status.textContent = t('notes.saving');
      clearTimeout(timer);
      timer = setTimeout(save, PAUSE);
    });
    input.addEventListener('change', save);
  }
  document.addEventListener('visibilitychange', save, { signal: figure.signal });   // Handys beenden Apps im Hintergrund ohne weitere Nachricht
  figure.signal.addEventListener('abort', save);

  const timeline = timelineCard(figure);
  const paint = () => {
    timeline.paint();
    for (const [key, input] of Object.entries(inputs)) {
      const text = figure.current.character.notes[key] ?? '';
      if (!open.has(key) && input.value.trim() !== text) input.value = text;   // was gerade getippt wird, bleibt stehen
    }
  };
  return { paint, content: [card(t('notes.title'), status, ...Object.entries(inputs).map(([key, input]) =>
    h('m3e-form-field', { class: 'note' }, h('label', { slot: 'label', for: input.id }, t(`notes.${key}`)), input)), h('p', { class: 'meta' }, t('notes.where'))), timeline.view] };
}
