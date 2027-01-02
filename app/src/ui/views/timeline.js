// Verlauf einer Figur im Reiter „Notizen“: Ereignisse und geänderte Stufen. Die App schlägt keine Veränderung vor.
import { addEvent, applyTimeline, characterAt, EVENT, eventChanges, planTimeline } from '../../application/characters.js';
import { capitalize, count, t } from '../../core/text.js';
import { describe } from '../../domain/methods.js';
import { h } from '../dom.js';
import { act, ask, button, card, disclosure, keepFocus } from '../parts.js';
import { adjust, levelChanges } from './adjust.js';

/** Fragt Zeitpunkt, Titel und Text ab, `undefined` bei Abbruch. */
async function eventForm(signal, title, old = { when: '', title: '', text: '' }, hint) {
  const inputs = Object.entries(EVENT).map(([key, maxlength]) => {
    const input = h(key === 'text' ? 'textarea' : 'input', { id: `event-${key}`, maxlength, rows: key === 'text' && 4, autocomplete: 'off', autofocus: key === 'when' });
    input.value = old[key];
    return [key, input];
  });
  const ok = await ask({ title, confirm: t('figure.save'), cancel: t('import.cancel'), signal, body: [
    hint && h('p', {}, hint), ...inputs.map(([key, input]) => h('m3e-form-field', {}, h('label', { slot: 'label', for: input.id }, t(key === 'title' ? 'timeline.heading' : `timeline.${key}`)), input))] });
  const event = Object.fromEntries(inputs.map(([key, input]) => [key, input.value.trim()]));
  if (ok && (event.when || event.title || event.text)) return { ...event, title: event.title || t('timeline.untitled') };
}

/** Dasselbe Ereignis für mehrere Figuren. Danach gehört es jeder für sich. Gibt zurück, ob gespeichert wurde. */
export async function addEventTo(ids, signal) {
  const event = await eventForm(signal, t('timeline.add'), undefined, count('timeline.many', ids.length));
  if (event) await addEvent(ids, event);
  return Boolean(event);
}

export function timelineCard(figure) {
  const { id, method, signal, save } = figure, list = h('div', { class: 'stack' }), open = new Set();
  const adjective = (trait, level) => describe(method.version, trait, level).short;
  const base = () => figure.current.character;
  const change = (from, edit) => save(() => applyTimeline(from, planTimeline(from, edit)));

  async function add() {
    const event = await eventForm(signal, t('timeline.add'));
    if (event) await save(() => addEvent([id], event));
  }
  async function edit(event) {
    const from = base(), next = await eventForm(signal, t('timeline.edit'), event);
    if (next) await change(from, steps => steps.map(s => (s.id === event.id ? { ...s, ...next } : s)));
  }
  /** Zeigt erst, was sich dadurch am jetzigen Stand ändert. */
  async function confirmed(title, confirm, edit) {
    const from = base(), plan = planTimeline(from, edit);
    const ok = await ask({ title, confirm, cancel: t('import.cancel'), signal, body: [h('p', {}, t('timeline.now')), ...levelChanges(plan.changes, adjective)] });
    if (ok) await save(() => applyTimeline(from, plan));
  }
  const remove = event => confirmed(t('timeline.removeTitle', { title: event.title }), t('figure.delete'), steps => steps.filter(s => s.id !== event.id));
  const clear = event => confirmed(t('timeline.clearTitle', { title: event.title }), t('timeline.clear'), steps => steps.map(s => (s.id === event.id ? { ...s, sets: {} } : s)));
  const move = (i, by) => change(base(), steps => steps.toSpliced(i, 1).toSpliced(i + by, 0, steps[i]));

  /** Wählt eine Eigenschaft und passt sie ausgehend vom Stand nach diesem Ereignis an. */
  async function alter(event, i) {
    const from = base(), at = characterAt(from, i + 1), areas = method.instruments.filter(a => from.instruments.includes(a.id));
    const select = h('select', { id: 'event-trait' }, areas.map(a => h('optgroup', { label: capitalize(a.subject) }, a.traits.map(trait => h('option', { value: trait.id }, `${trait.name}: ${adjective(trait.id, at.results[trait.id].level)}`)))));
    const ok = await ask({ title: t('timeline.level'), confirm: t('timeline.next'), cancel: t('import.cancel'), signal, body: h('div', { class: 'field' }, h('label', { for: select.id }, t('timeline.trait')), select) });
    if (!ok) return;
    const trait = areas.flatMap(a => a.traits).find(x => x.id === select.value);
    await adjust({ current: { character: at }, signal, save }, trait, adjective, ({ dice, fields }) =>
      applyTimeline(from, planTimeline(from, steps => steps.map(s => (s.id === event.id ? { ...s, sets: { ...s.sets, ...Object.fromEntries(fields.map(f => [f, dice[f]])) } } : s)))));
  }

  function eventView(event, i, { length }) {
    const key = name => ({ 'data-key': `${name} ${event.id}` }), menu = `event-${event.id}`;
    const changed = event.dice ? eventChanges(base(), i) : [], levels = changed.filter(c => c.before.level !== c.after.level).length;
    const items = [i > 0 && ['up', () => move(i, -1)], i < length - 1 && ['down', () => move(i, 1)], event.dice && ['clear', () => clear(event)], ['remove', () => remove(event)]].filter(Boolean);
    return h('li', { class: 'event' },
      event.when && h('p', { class: 'meta' }, event.when), h('h3', {}, event.title), event.text && h('p', { class: 'narrative' }, event.text),
      event.dice && disclosure(open, event.id, count('timeline.changed', levels), () => levelChanges(changed, adjective).slice(levels ? 1 : 0)),
      h('div', { class: 'actions' },
        h('m3e-button', { ...key('edit'), 'aria-label': t('timeline.editFor', { title: event.title }), onclick: act(() => edit(event)) }, t('timeline.editShort')),
        h('m3e-button', { ...key('level'), 'aria-label': t('timeline.levelFor', { title: event.title }), onclick: act(() => alter(event, i)) }, t('timeline.level')),
        h('m3e-button', { ...key('more'), 'aria-label': t('timeline.moreFor', { title: event.title }) }, h('m3e-menu-trigger', { for: menu }, t('figure.more'))),
        h('m3e-menu', { id: menu }, items.map(([name, run]) => h('m3e-menu-item', { onclick: act(run) }, t(`timeline.${name}`))))));
  }

  const compare = h('m3e-button', { variant: 'outlined', href: `#/compare/${id}~t0/${id}` }, t('timeline.compare'));
  const view = card(t('timeline.title'), h('p', { class: 'meta' }, t('timeline.hint')), list, h('div', { class: 'actions' }, button(t('timeline.add'), add, 'tonal'), compare));
  let painted;
  const paint = () => {
    const { timeline, dice } = base(), state = JSON.stringify([timeline, dice]);
    if (state === painted) return;   // Notizen speichern beim Tippen, der Verlauf bleibt dabei stehen
    painted = state;
    compare.hidden = !timeline.some(event => event.dice);
    keepFocus(list, () => list.replaceChildren(timeline.length ? h('ol', { class: 'plain' }, timeline.map(eventView)) : h('p', {}, t('timeline.empty'))));
  };
  return { view, paint };
}
