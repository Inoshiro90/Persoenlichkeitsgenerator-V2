// Dialoge zu Sammlungen: anlegen, bearbeiten, Figuren zuordnen.
import { assign, editCollection, listCollections, newCollection, NOTE_MAX, putCollections } from '../../application/collections.js';
import { NAME_MAX } from '../../application/characters.js';
import { count, t } from '../../core/text.js';
import { h } from '../dom.js';
import { ask } from '../parts.js';
import { option } from './create.js';

const nameField = (label, props = {}) => {
  const input = h('input', { id: 'collection-name', maxlength: NAME_MAX, autocomplete: 'off', ...props });
  return [input, h('m3e-form-field', {}, h('label', { slot: 'label', for: input.id }, label), input)];
};

/** Legt eine Sammlung an oder ändert Name und Notiz. Gibt die Kennung zurück, wenn gespeichert wurde. */
export async function collectionForm(signal, old) {
  const [name, field] = nameField(t('collection.name'), { value: old?.name, autofocus: true }), note = h('textarea', { id: 'collection-note', rows: 4, maxlength: NOTE_MAX });
  note.value = old?.note ?? '';
  const ok = await ask({ title: t(old ? 'collection.edit' : 'collection.new'), confirm: t('figure.save'), cancel: t('import.cancel'), signal,
    body: [field, h('m3e-form-field', {}, h('label', { slot: 'label', for: note.id }, t('collection.note')), note)] });
  if (!ok || !name.value.trim()) return;
  const values = { name: name.value.trim(), note: note.value.trim() };
  if (old) { await editCollection(old.id, values); return old.id; }
  const created = newCollection(values.name, values.note);
  await putCollections([created]);
  return created.id;
}

/** Ordnet eine oder mehrere Figuren zu. Angekreuzt ist, was alle schon enthält. Nur Geändertes wird gespeichert. */
export async function chooseCollections(ids, signal) {
  const collections = await listCollections(), inside = c => ids.filter(id => c.members.includes(id)).length;
  if (signal.aborted) return;
  const boxes = collections.map(c => h('m3e-checkbox', { value: c.id, checked: inside(c) === ids.length }));
  const [name, field] = nameField(t('collection.also'));
  const ok = await ask({ title: t('collection.assign'), confirm: t('figure.save'), cancel: t('import.cancel'), signal, body: [
    ids.length > 1 && h('p', {}, count('collection.assignMany', ids.length)),
    boxes.length > 0 && h('div', { class: 'options', role: 'group', 'aria-label': t('collection.all') }, collections.map((c, i) => option(boxes[i], c.name, ids.length > 1 ? t('collection.inside', { n: inside(c), all: ids.length }) : count('size.characters', c.members.length)))),
    field] });
  if (!ok) return;
  const changes = collections.map((c, i) => [c.id, boxes[i].checked, inside(c) === ids.length]).filter(([, now, before]) => now !== before).map(([id, now]) => [id, now]);
  if (changes.length || name.value.trim()) await assign(ids, changes, name.value.trim() && newCollection(name.value.trim(), '', ids));
}
