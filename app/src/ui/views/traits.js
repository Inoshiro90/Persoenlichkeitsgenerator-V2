// Reiter „Eigenschaften“: Adjektive, Bereiche mit Beschreibungen, Neuwürfeln und Sperren.
import { applyReroll, rerollCharacter, resetCharacter, setLocks, setSentence } from '../../application/characters.js';
import { adjectiveList } from '../../application/document.js';
import { emit } from '../../core/events.js';
import { capitalize, count, t } from '../../core/text.js';
import { fitsFilter, sorted } from '../../domain/analysis.js';
import { dependents, fieldsOf, lockedFields, ownFields } from '../../domain/engine.js';
import { describe, descriptionLines, sentenceCount } from '../../domain/methods.js';
import { getSettings, setSetting } from '../../infrastructure/settings.js';
import { areaCharts } from '../charts.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { act, areaGrid, ask, button, card, choice, combine, disclosure, dropdown, levelButton, switchFor } from '../parts.js';
import { addAreas, adjust, levelChanges } from './adjust.js';

export function traitsTab(figure) {
  const { method, names, signal, save } = figure, { instruments } = figure.current.character;
  const areas = method.instruments.filter(i => instruments.includes(i.id)), fields = fieldsOf(method, instruments);
  const fieldName = field => { const [trait, place] = field.split('.'); return t('figure.field', { name: names.get(trait), place }); };
  const adjective = (trait, level) => describe(method.version, trait, level).short;
  const lock = (ids, locked) => save(() => setLocks(figure.current.character, ids, locked));
  const lockButton = (name, ids, { selected, disabled, key }) => h('m3e-icon-button', {
    toggle: true, selected, disabled, 'data-key': key, 'aria-label': t('figure.lock', { name }), onclick: act(() => lock(ids, !selected)),
  }, icon('lock-open'), h('span', { slot: 'selected' }, icon('lock')));

  const diceButton = (name, wanted, key) => h('m3e-icon-button', { 'data-key': key, 'aria-label': t('figure.rollField', { name }), onclick: act(() => roll(wanted)) }, icon('dices'));

  async function roll(wanted) {
    const base = figure.current.character, result = rerollCharacter(base, wanted);
    if (!result.rolled.length) return emit('notice', { key: 'figure.allLocked' });
    const ok = await ask({
      title: t('preview.title'), confirm: t('preview.apply'), cancel: t('preview.discard'), signal,
      body: [
        h('p', {}, t('preview.rolled', { rolled: count('size.dice', result.rolled.length), locked: result.locked })),
        ...levelChanges(result.changes, adjective),
      ],
    });
    if (ok) await save(() => applyReroll(base, result));
  }

  /** Stellt die angepassten Würfel einer Eigenschaft auf den Wurf zurück. */
  async function reset(name, traitId) {
    const base = figure.current.character, result = resetCharacter(base, traitId);
    if (!result.fields.length) return emit('notice', { key: 'figure.allLocked' });
    const ok = await ask({ title: t('adjust.resetTitle', { name }), confirm: t('adjust.reset'), cancel: t('import.cancel'), signal,
      body: [h('p', {}, count('adjust.resetDice', result.fields.length)), ...levelChanges(result.changes, adjective)] });
    if (ok) await save(() => applyReroll(base, result, 'adjust'));
  }

  /** Zeigt alle Kernsätze derselben Seite mit ihrem Zusatz zur Auswahl. */
  async function chooseSentence(trait, level) {
    const now = figure.current.character.sentences[trait.id];
    let chosen = now;
    const group = h('m3e-radio-group', { 'aria-label': t('figure.sentence'), class: 'options' }, Array.from({ length: sentenceCount(method.version, trait.id, level) }, (_, n) => {
      const text = describe(method.version, trait.id, level, n).long;
      return h('label', { class: 'option' }, h('m3e-radio', { value: n, checked: n === now, 'aria-label': text }), h('span', {}, text));
    }));
    group.addEventListener('change', e => { chosen = Number(e.target.value); });
    const ok = await ask({ title: t('figure.sentenceTitle', { name: trait.name }), body: group, confirm: t('preview.apply'), cancel: t('import.cancel'), signal });
    if (ok && chosen !== now) await save(() => setSentence(figure.current.character, trait.id, chosen));
  }

  const openDice = new Set();
  function dice({ id: traitId, parts }) {
    const { locks, origin } = figure.current.character;
    return [h('p', { class: 'meta' }, t('figure.diceHint')), h('ul', { class: 'plain' }, parts.map(({ field, mirrored, rolled, value }) => {
      const name = fieldName(field), users = dependents(method, instruments, [field]);
      const holders = users.filter(trait => locks.includes(trait.id)).map(trait => trait.name);
      return h('li', { class: 'row' },
        h('span', {}, `${name}: ${t(mirrored ? 'figure.mirrored' : 'figure.value', { rolled, value })}${field in origin ? t('figure.origin', { n: origin[field] }) : ''}`,
          h('small', {}, count('figure.usedBy', users.length), holders.length > 0 && ` · ${t('figure.lockedBy', { names: holders.join(', ') })}`)),
        // Hält eine gesperrte Eigenschaft den Würfel fest, lässt er sich nur dort lösen
        lockButton(name, [field], { selected: locks.includes(field) || holders.length > 0, disabled: holders.length > 0, key: `lock ${traitId} ${field}` }),
        diceButton(name, [field], `roll ${traitId} ${field}`));
    })), parts.some(({ field }) => field in origin) && button(t('adjust.reset'), () => reset(names.get(traitId), traitId))].filter(Boolean);
  }

  function traitView(trait) {
    const result = figure.current.calculated.find(r => r.id === trait.id), { textLength } = getSettings();
    const text = describe(method.version, trait.id, result.level, figure.current.character.sentences[trait.id]);
    return h('section', { class: 'trait' },
      h('div', { class: 'row title' }, h('h3', {}, trait.name),
        h('m3e-icon-button', { 'data-key': `adjust ${trait.id}`, 'aria-label': t('adjust.open', { name: trait.name }), onclick: act(() => adjust(figure, trait, adjective)) }, icon('sliders-vertical')),
        diceButton(trait.name, ownFields(trait), `roll ${trait.id}`),
        lockButton(trait.name, [trait.id], { selected: figure.current.character.locks.includes(trait.id), key: `lock ${trait.id}` })),
      levelButton(t('figure.level', { level: t(`level.${result.level}`), sum: result.sum }), signal),
      h('p', {}, h('strong', {}, text.short)),
      descriptionLines(text, textLength).map(line => h('p', {}, line)),
      textLength === 'long' && sentenceCount(method.version, trait.id, result.level) > 1 && h('m3e-button', { class: 'sentence',
        'data-key': `sentence ${trait.id}`, 'aria-label': t('figure.sentenceFor', { name: trait.name }), onclick: act(() => chooseSentence(trait, result.level)),
      }, h('span', { slot: 'icon' }, icon('replace')), t('figure.sentence')),
      disclosure(openDice, `dice ${trait.id}`, t('figure.dice', { name: trait.name }), () => dice(result)));
  }

  const panels = areas.map(area => {
    const body = h('div', { class: 'stack' });
    const ids = area.traits.map(trait => trait.id);
    const size = h('small');
    const panel = h('m3e-expansion-panel', { 'data-area': area.id }, h('span', { slot: 'header', class: 'area' }, capitalize(area.subject), size), body);
    const paint = () => {   // geschlossene Bereiche bleiben leer, sonst wären es bis zu 190 Eigenschaften auf einmal
      const { results } = figure.current.character, settings = getSettings(), fits = trait => fitsFilter(results[trait.id], settings);
      const kept = sorted(area.traits.filter(fits).map(trait => ({ ...trait, sum: results[trait.id].sum })), settings.sort);
      size.textContent = `${kept.length < ids.length ? t('figure.shownOf', { n: kept.length, all: count('size.traits', ids.length) }) : count('size.traits', ids.length)} · ${area.name}`;
      if (!panel.open) return body.replaceChildren();
      const none = kept.length ? [] : [h('p', { class: 'chart' }, t('figure.noneFits'))];
      if (settings.view === 'charts') return body.replaceChildren(...areaCharts(area, { results, adjective, fits, sort: settings.sort,
        ends: trait => [method.levels[0], method.levels.at(-1)].map(({ level }) => adjective(trait, level)) }), ...none);
      const locked = ids.every(trait => figure.current.character.locks.includes(trait));
      body.replaceChildren(
        h('div', { class: 'actions' },
          button(t('figure.rollArea'), () => roll([...new Set(area.traits.flatMap(ownFields))]), 'filled'),
          h('m3e-button', { variant: 'outlined', 'data-key': `area ${area.id}`, onclick: act(() => lock(ids, !locked)) }, t(locked ? 'figure.unlockArea' : 'figure.lockArea'))),
        ...kept.map(traitView), ...none);
    };
    panel.addEventListener('opening', () => queueMicrotask(paint));
    panel.addEventListener('closed', paint);
    return { panel, paint };
  });


  const overview = h('p'), shown = h('p', { class: 'meta', role: 'status' }), adjectives = h('p', { class: 'adjectives' });
  const texts = [card(t('figure.adjectives'), combine('adjectives', '123'), switchFor('traitNames'), shown, adjectives), h('div', { class: 'actions' }, button(t('figure.rollAll'), () => roll(fields), 'filled'), areas.length < method.instruments.length && button(t('extend.open'), () => addAreas(figure))), choice('textLength')];   // fehlen in der Ansicht der Diagramme
  const charts = [switchFor('levelColors'), h('p', { class: 'meta' }, t('chart.hint'))];
  const paint = () => {
    const { view } = getSettings();
    texts.forEach(el => { el.hidden = view === 'charts'; });
    charts.forEach(el => { el.hidden = view !== 'charts'; });
    const { character, calculated } = figure.current;
    overview.textContent = [count('size.instruments', areas.length), count('size.traits', calculated.length), count('size.dice', fields.length),
      count('size.locked', fields.filter(f => lockedFields(method, character.locks).has(f)).length), Object.keys(character.origin).length > 0 && count('size.shaped', Object.keys(character.origin).length)].filter(Boolean).join(' · ');
    const list = adjectiveList(figure.current, getSettings());
    shown.textContent = t('figure.shown', { n: list.length, all: calculated.length });
    adjectives.textContent = list.join(', ');
    panels.forEach(p => p.paint());
  };

  return { paint, content: [
    choice('view'), texts[0], h('h2', {}, t('figure.areas')), overview, texts[1], texts[2],
    h('div', { class: 'controls' }, dropdown('sort'), combine('strengths', '123'), choice('side')), ...charts,
    areaGrid(panels.map(p => p.panel))] };
}
