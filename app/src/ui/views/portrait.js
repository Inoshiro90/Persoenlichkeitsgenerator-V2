// Reiter „Kurzporträt“: was die Figur in jedem Abschnitt am stärksten prägt, austauschbar und als Spielkarte druckbar.
import { setPins } from '../../application/characters.js';
import { narrativeEntries } from '../../application/narrative.js';
import { capitalize, t } from '../../core/text.js';
import { describe } from '../../domain/methods.js';
import { portrait } from '../../domain/portrait.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { act, ask, button, card, disclosure } from '../parts.js';

export function portraitTab(figure) {
  const { method, names, signal } = figure;
  const about = id => describe(method.version, id, figure.current.character.results[id].level);
  const read = () => {
    const { character, calculated } = figure.current, entries = narrativeEntries(character);
    return { ...portrait(method, character, calculated, entries), entries };
  };
  const swap = (label, key, run) => h('m3e-icon-button', { 'data-key': `swap ${key}`, 'aria-label': t('portrait.swap', { name: label }), onclick: act(run) }, icon('replace'));
  const pin = (place, chosen) => figure.save(() => setPins(figure.current.character, { [place]: chosen }));
  const choose = body => ask({ title: t('portrait.choose'), body, confirm: t('preview.apply'), cancel: t('import.cancel'), signal });

  async function swapTrait(slot) {
    const { character } = figure.current, shown = read().traits, now = character.pins[slot] ?? '';
    const option = trait => h('option', { value: trait.id, selected: trait.id === now }, `${trait.name}: ${about(trait.id).short}`);
    const select = h('select', { id: 'trait' }, h('option', { value: '' }, t('portrait.auto')), method.instruments.filter(i => character.instruments.includes(i.id)).map(area => {
      const free = area.traits.filter(trait => trait.id === shown[slot] || !shown.includes(trait.id));
      return free.length > 0 && h('optgroup', { label: capitalize(area.subject) }, free.map(option));
    }));
    const ok = await choose(h('div', { class: 'field' }, h('label', { for: 'trait' }, t('portrait.trait')), select));
    if (ok && select.value !== now) await pin(slot, select.value);
  }

  async function swapText(category) {
    const now = figure.current.character.pins[category] ?? '';
    const options = [{ id: '', text: t('portrait.auto') }, ...read().entries.filter(e => e.category === category && !e.status)];
    const picked = options.some(o => o.id === now) ? now : '';
    let chosen = picked;
    const group = h('m3e-radio-group', { 'aria-label': t(`category.${category}`), class: 'options' }, options.map(({ id, text }) =>
      h('label', { class: 'option' }, h('m3e-radio', { value: id || 'auto', checked: id === picked, 'aria-label': text }), h('span', {}, text))));
    group.addEventListener('change', e => { chosen = e.target.value === 'auto' ? '' : e.target.value; });
    if (await choose(group) && chosen !== picked) await pin(category, chosen);
  }

  /** Die Karte liegt neben der App und ist nur beim Drucken zu sehen. Das Geheimnis fehlt, weil die Karte offen auf dem Tisch liegt. */
  let sheet;
  function buildSheet() {
    const { character } = figure.current, { traits, texts } = read(), { role, look } = character.notes;
    sheet?.remove();
    sheet = h('article', { class: 'sheet' }, h('h1', {}, character.name), role && h('p', { class: 'role' }, role), look && h('p', { class: 'narrative' }, look),
      traits.length > 0 && h('h2', {}, t('portrait.is')), traits.length > 0 && h('dl', {}, traits.flatMap(id => [h('dt', {}, about(id).short, h('small', {}, names.get(id))), h('dd', {}, about(id).medium)])),
      h('h2', {}, t('portrait.says')), h('dl', {}, texts.filter(x => x.entry).flatMap(({ category, entry }) => [h('dt', {}, t(`category.${category}`), entry.trait && h('small', {}, about(entry.trait).short)), h('dd', { class: 'narrative' }, entry.text)])));
    document.body.append(sheet);
  }
  addEventListener('beforeprint', buildSheet, { signal });   // auch über das Menü des Browsers
  signal.addEventListener('abort', () => sheet?.remove());

  const profile = h('div', { class: 'stack' }), traitList = h('ul', { class: 'plain portrait' }), textList = h('ul', { class: 'plain portrait' }), reset = h('m3e-button', { onclick: act(() =>
    figure.save(() => setPins(figure.current.character, Object.fromEntries(Object.keys(figure.current.character.pins).map(place => [place, '']))))) }, t('portrait.reset'));
  const open = new Set(), folds = h('div', { class: 'actions' }, [['portrait.unfold', true], ['portrait.fold', false]].map(([key, all]) => button(t(key), () => {
    for (const { category } of read().texts) open[all ? 'add' : 'delete'](category);
    paint();
  })));
  const paint = () => {
    const { character } = figure.current, { traits, texts, entries } = read(), { role, look } = character.notes;
    profile.hidden = !role && !look;
    profile.replaceChildren(...[role && h('p', {}, h('strong', {}, role)), look && h('p', { class: 'narrative' }, look)].filter(Boolean));
    traitList.replaceChildren(...traits.map((id, slot) => h('li', { class: 'row' },
      h('div', {}, h('p', {}, h('strong', {}, about(id).short), ' ', h('span', { class: 'meta' }, names.get(id))), h('p', {}, about(id).medium)),
      Object.keys(character.results).length > traits.length && swap(names.get(id), slot, () => swapTrait(slot)))));
    const line = ({ category, entry }, title) => h('div', { class: 'row' },
      h('div', {}, title, h('p', { class: 'narrative' }, entry?.text ?? t('analyse.none'))),
      entries.filter(e => e.category === category && !e.status).length > 1 && swap(t(`category.${category}`), category, () => swapText(category)));
    folds.hidden = traits.length > 0;   // nur mit Eigenschaft daneben sagt ein zugeklappter Abschnitt etwas
    textList.replaceChildren(...texts.map(item => {
      const { category, entry } = item, name = t(`category.${category}`);
      return h('li', {}, traits.length ? line(item, h('h3', {}, name)) : disclosure(open, category, h('h3', {}, name, ...(entry.trait ? [': ', h('strong', {}, about(entry.trait).short)] : [])), () => [line(item)]));
    }));
    first.hidden = !traits.length && profile.hidden;
    first.querySelector('h2').textContent = t(traits.length ? 'portrait.is' : 'notes.title');
    reset.hidden = !Object.keys(character.pins).length;
  };

  const first = card(t('portrait.is'), profile, traitList);
  return { paint, content: [
    h('div', { class: 'cards' }, first, card(t('portrait.says'), folds, textList)),
    h('div', { class: 'actions' }, button(t('portrait.print'), () => { buildSheet(); print(); }, 'tonal'), reset),
    h('p', { class: 'meta' }, t('portrait.hint'))] };
}
