// Eine vorhandene Figur ändern: Bereiche hinzufügen, eine Stufe anpassen, auf die neueste Methode umstellen. Alles mit Vorschau.
import { adjustCharacter, applyReroll, applyNext, extendCharacter, upgradeCharacter } from '../../application/characters.js';
import { textChanges } from '../../application/narrative.js';
import { capitalize, count, t } from '../../core/text.js';
import { traitsOf } from '../../domain/engine.js';
import { describe, getMethod } from '../../domain/methods.js';
import { LEVELS } from '../../domain/shape.js';
import { h } from '../dom.js';
import { ask, button, disclosure } from '../parts.js';
import { option } from './create.js';

/** Aufklappbare Listen der Erzähltexte, die dazukommen und entfallen. */
export function textLists(changes) {
  const open = new Set();
  return ['added', 'removed'].filter(key => changes[key].length).map(key => disclosure(open, key, count(`rules.${key}`, changes[key].length), () => [h('ul', {}, changes[key].map(text => h('li', {}, text)))]));
}

/** Welche Eigenschaften ihre Stufe ändern und wie viele nur neue Augenzahlen bekommen. */
export function levelChanges(changes, adjective) {
  const levels = changes.filter(c => c.before.level !== c.after.level), sums = changes.length - levels.length;
  return [
    h('p', {}, levels.length ? count('preview.changes', levels.length) : t('preview.none')),
    levels.length > 0 && h('ul', { tabindex: '0' }, levels.map(c => h('li', {},
      t('preview.change', { name: c.name, before: adjective(c.id, c.before.level), after: adjective(c.id, c.after.level) })))),
    sums > 0 && h('p', {}, count('preview.sums', sums)),
  ].filter(Boolean);
}

/** Adjektive der genannten Eigenschaften mit ihrem Namen. */
const words = ({ methodVersion, instruments, results }, wanted) => traitsOf(getMethod(methodVersion), instruments).filter(({ id }) => wanted(id))
  .map(({ id, name }) => `${describe(methodVersion, id, results[id].level).short} (${name})`);

/** Erst die Bereiche wählen, dann würfeln, dann die Vorschau bestätigen. */
export async function addAreas({ current: { character: base }, method, signal, save }) {
  const missing = method.instruments.filter(i => !base.instruments.includes(i.id));
  const boxes = missing.map(i => h('m3e-checkbox', { value: i.id })), status = h('p', { role: 'status' }), chosen = () => missing.filter((_, n) => boxes[n].checked).map(i => i.id);
  const paint = () => { status.textContent = chosen().length ? count('extend.chosen', chosen().length) : t('create.none'); };
  const list = h('div', { class: 'options', role: 'group', 'aria-label': t('create.areas') }, missing.map((i, n) => option(boxes[n], capitalize(i.subject), `${i.name} · ${count('size.traits', i.traits.length)}`)));
  list.addEventListener('change', paint);
  paint();
  const ok = await ask({ title: t('extend.open'), confirm: t('extend.roll'), cancel: t('import.cancel'), signal, body: [
    h('p', {}, t('extend.hint')), button(t('extend.all'), () => { boxes.forEach(box => { box.checked = true; }); paint(); }), status, list] });
  if (!ok || !chosen().length) return;
  const result = extendCharacter(base, chosen());
  const apply = await ask({ title: t('extend.title'), confirm: t('preview.apply'), cancel: t('preview.discard'), signal, body: [
    h('p', {}, t('extend.rolled', { rolled: count('size.dice', result.rolled.length), kept: count('size.traits', Object.keys(base.results).length) })),
    h('p', {}, t('extend.new', { words: words(result.next, id => !(id in base.results)).join(', ') })), ...textLists(textChanges(base, result.next))] });
  if (apply) await save(() => applyNext(base, result, 'extend'));
}

/** Alle sechs Stufen zur Wahl, mit den Folgen für andere Eigenschaften. `apply` übernimmt das Ergebnis, im Verlauf anders als hier. */
export async function adjust({ current: { character: base }, signal, save }, trait, adjective, apply = result => applyReroll(base, result, 'adjust')) {
  const now = base.results[trait.id].level, results = new Map(LEVELS.map(level => [level, adjustCharacter(base, trait.id, level)]));
  const others = level => results.get(level).changes.filter(c => c.id !== trait.id && c.before.level !== c.after.level).length;
  let chosen = now;
  const effects = h('div', { class: 'stack', 'aria-live': 'polite' });
  const group = h('m3e-radio-group', { 'aria-label': t('adjust.level'), class: 'options' }, LEVELS.map(level => {
    const hint = level === now ? t('adjust.now') : results.get(level) ? count('adjust.others', others(level)) : t('adjust.locked');
    return option(h('m3e-radio', { value: level, checked: level === now, disabled: !results.get(level) }), `${adjective(trait.id, level)}, ${t(`level.${level}`)}`, hint);
  }));
  const paint = () => effects.replaceChildren(...(chosen === now ? [] : [h('p', {}, count('adjust.dice', results.get(chosen).fields.length)), ...levelChanges(results.get(chosen).changes, adjective)]));
  group.addEventListener('change', e => { chosen = Number(e.target.value); paint(); });
  const ok = await ask({ title: t('adjust.title', { name: trait.name }), confirm: t('preview.apply'), cancel: t('import.cancel'), signal, body: [h('p', {}, t('adjust.hint')), group, effects] });
  if (ok && chosen !== now) await save(() => apply(results.get(chosen)));
}

/** Stellt auf die neueste Methode um. Anders wird nur, was sich in ihr geändert hat. */
export async function upgrade({ current: { character: base }, signal, save }) {
  const result = upgradeCharacter(base), changed = result.renewed.length > 0;
  const lists = c => words(c, id => result.renewed.includes(id)).join(', ');
  const ok = await ask({ title: t('method.title'), confirm: t('rules.apply'), cancel: t('import.cancel'), signal, body: [
    h('p', {}, t(changed ? 'method.hint' : 'method.same')),
    changed && h('p', {}, t('method.before', { words: lists(base) })), changed && h('p', {}, t('method.after', { words: lists(result.next) })),
    result.rolled.length > 0 && h('p', {}, count('method.rolled', result.rolled.length)), ...textLists(textChanges(base, result.next))] });
  if (ok) await save(() => applyNext(base, result, 'method'));
}
