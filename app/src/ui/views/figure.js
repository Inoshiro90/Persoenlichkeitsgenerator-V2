// Eine Figur: Übersicht, Bereiche mit Eigenschaften, Neuwürfeln und Sperren.
import { applyReroll, deleteCharacter, loadCharacter, NAME_MAX, readStored, renameCharacter, rerollCharacter, restoreBackup, setLocks, setSentence } from '../../application/characters.js';
import { adjectiveList, documentText } from '../../application/document.js';
import { saveFile } from '../../application/transfer.js';
import { emit, on } from '../../core/events.js';
import { report } from '../../core/log.js';
import { capitalize, count, t } from '../../core/text.js';
import { dependents, fieldsOf, lockedFields, ownFields } from '../../domain/engine.js';
import { describe, getMethod, sentenceCount } from '../../domain/methods.js';
import { download } from '../../infrastructure/files.js';
import { getSettings, setSetting } from '../../infrastructure/settings.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { act, ask, button, card, choice, combine, formatDate, keepFocus } from '../parts.js';

export const fileName = (name, extension = 'json') => `${name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'figur'}-${new Date().toLocaleDateString('sv')}.${extension}`;

async function remove(character) {
  await deleteCharacter(character);
  location.hash = '#/manage';
  emit('notice', { key: 'figure.deleted', action: 'figure.undo', run: act(() => restoreBackup({ character })) });
}

export async function renderFigure(main, signal, { param: id, setTitle }) {
  const load = () => loadCharacter(id);
  let current;
  try { current = await load(); } catch (error) {
    if (!error.key?.startsWith('error.character')) throw error;
    const stored = await readStored(id);
    if (signal.aborted) return;
    report(error, error.key);
    main.append(h('p', { role: 'alert' }, t(error.key)), h('div', { class: 'actions' },
      button(t('figure.json'), () => saveFile([stored], fileName('figur'))), button(t('figure.delete'), () => remove(stored))));
    return;
  }
  if (signal.aborted) return;
  if (!current) {
    main.append(h('p', { class: 'empty' }, t('figure.missing')), h('m3e-button', { href: '#/manage' }, t('figure.toList')));
    return;
  }

  const method = getMethod(current.character.methodVersion), { instruments } = current.character;
  const areas = method.instruments.filter(i => instruments.includes(i.id)), fields = fieldsOf(method, instruments);
  const names = new Map(method.instruments.flatMap(i => i.traits).map(trait => [trait.id, trait.name]));
  const fieldName = field => { const [trait, place] = field.split('.'); return t('figure.field', { name: names.get(trait), place }); };
  const adjective = (trait, level) => describe(method.version, trait, level).short;
  const refresh = async () => {
    const next = await load();
    if (signal.aborted || !next) return;   // gelöscht: `remove` wechselt gerade zur Liste
    current = next;
    paint();
  };
  /** Speichert eine Änderung. Scheitert sie, zeigt die Ansicht wieder den gespeicherten Stand. */
  const save = async change => { try { await change(); } catch (error) { await refresh(); throw error; } };
  const lock = (ids, locked) => save(() => setLocks(current.character, ids, locked));
  const lockButton = (name, ids, { selected, disabled, key }) => h('m3e-icon-button', {
    toggle: true, selected, disabled, 'data-key': key, 'aria-label': t('figure.lock', { name }), onclick: act(() => lock(ids, !selected)),
  }, icon('lock-open'), h('span', { slot: 'selected' }, icon('lock')));

  async function roll(wanted) {
    const base = current.character, result = rerollCharacter(base, wanted);
    if (!result.rolled.length) return emit('notice', { key: 'figure.allLocked' });
    const levels = result.changes.filter(c => c.before.level !== c.after.level), sums = result.changes.length - levels.length;
    const ok = await ask({
      title: t('preview.title'), confirm: t('preview.apply'), cancel: t('preview.discard'), signal,
      body: [
        h('p', {}, t('preview.rolled', { rolled: count('size.dice', result.rolled.length), locked: result.locked })),
        h('p', {}, levels.length ? count('preview.changes', levels.length) : t('preview.none')),
        levels.length > 0 && h('ul', { tabindex: '0' }, levels.map(c => h('li', {},
          t('preview.change', { name: c.name, before: adjective(c.id, c.before.level), after: adjective(c.id, c.after.level) })))),
        sums > 0 && h('p', {}, count('preview.sums', sums)),
      ],
    });
    if (ok) await save(() => applyReroll(base, result));
  }

  async function rename() {
    const input = h('input', { id: 'rename', maxlength: NAME_MAX, autocomplete: 'off', autofocus: true, value: current.character.name });
    const ok = await ask({ title: t('figure.rename'), confirm: t('figure.save'), cancel: t('import.cancel'), signal,
      body: h('m3e-form-field', {}, h('label', { slot: 'label', for: 'rename' }, t('figure.name')), input) });
    if (ok && input.value.trim()) await save(() => renameCharacter(current.character, input.value.trim()));
  }

  /** Zeigt alle Kernsätze derselben Seite mit ihrem Zusatz zur Auswahl. */
  async function chooseSentence(trait, level) {
    const now = current.character.sentences[trait.id];
    let chosen = now;
    const group = h('m3e-radio-group', { 'aria-label': t('figure.sentence'), class: 'options' }, Array.from({ length: sentenceCount(method.version, trait.id, level) }, (_, n) => {
      const text = describe(method.version, trait.id, level, n).long;
      return h('label', { class: 'option' }, h('m3e-radio', { value: n, checked: n === now, 'aria-label': text }), h('span', {}, text));
    }));
    group.addEventListener('change', e => { chosen = Number(e.target.value); });
    const ok = await ask({ title: t('figure.sentenceTitle', { name: trait.name }), body: group, confirm: t('preview.apply'), cancel: t('import.cancel'), signal });
    if (ok && chosen !== now) await save(() => setSentence(current.character, trait.id, chosen));
  }

  const openDice = new Set();
  function dice({ id: traitId, parts }) {
    const { locks } = current.character;
    return [h('p', { class: 'meta' }, t('figure.diceHint')), h('ul', { class: 'plain' }, parts.map(({ field, mirrored, rolled, value }) => {
      const name = fieldName(field), users = dependents(method, instruments, [field]);
      const holders = users.filter(trait => locks.includes(trait.id)).map(trait => trait.name);
      return h('li', { class: 'row' },
        h('span', {}, `${name}: ${t(mirrored ? 'figure.mirrored' : 'figure.value', { rolled, value })}`,
          h('small', {}, count('figure.usedBy', users.length), holders.length > 0 && ` · ${t('figure.lockedBy', { names: holders.join(', ') })}`)),
        // Hält eine gesperrte Eigenschaft den Würfel fest, lässt er sich nur dort lösen
        lockButton(name, [field], { selected: locks.includes(field) || holders.length > 0, disabled: holders.length > 0, key: `lock ${traitId} ${field}` }),
        h('m3e-icon-button', { 'data-key': `roll ${traitId} ${field}`, 'aria-label': t('figure.rollField', { name }), onclick: act(() => roll([field])) }, icon('dices')));
    }))];
  }

  function traitView(trait) {
    const result = current.calculated.find(r => r.id === trait.id), { textLength } = getSettings();
    const text = describe(method.version, trait.id, result.level, current.character.sentences[trait.id]);
    const box = h('div', { class: 'stack' });
    const details = h('details', { open: openDice.has(trait.id) }, h('summary', { 'data-key': `dice ${trait.id}` }, t('figure.dice', { name: trait.name })), box);
    const fill = () => { if (details.open && !box.hasChildNodes()) box.append(...dice(result)); };
    details.addEventListener('toggle', () => { openDice[details.open ? 'add' : 'delete'](trait.id); fill(); });
    fill();
    return h('section', { class: 'trait' },
      h('div', { class: 'row' },
        h('div', {}, h('h3', {}, trait.name), h('p', { class: 'meta' }, t('figure.level', { level: t(`level.${result.level}`), sum: result.sum }))),
        lockButton(trait.name, [trait.id], { selected: current.character.locks.includes(trait.id), key: `lock ${trait.id}` })),
      h('p', {}, h('strong', {}, text.short)),
      textLength !== 'short' && h('p', {}, text[textLength]),
      textLength === 'long' && sentenceCount(method.version, trait.id, result.level) > 1 && h('m3e-button', {
        'data-key': `sentence ${trait.id}`, 'aria-label': t('figure.sentenceFor', { name: trait.name }), onclick: act(() => chooseSentence(trait, result.level)),
      }, t('figure.sentence')),
      details);
  }

  const panels = areas.map(area => {
    const body = h('div', { class: 'stack' });
    const ids = area.traits.map(trait => trait.id);
    const panel = h('m3e-expansion-panel', { 'data-area': area.id },
      h('span', { slot: 'header', class: 'area' }, capitalize(area.subject), h('small', {}, `${count('size.traits', ids.length)} · ${area.name}`)), body);
    const paint = () => {   // geschlossene Bereiche bleiben leer, sonst wären es bis zu 190 Eigenschaften auf einmal
      if (!panel.open) return body.replaceChildren();
      const locked = ids.every(trait => current.character.locks.includes(trait));
      body.replaceChildren(
        h('div', { class: 'actions' },
          button(t('figure.rollArea'), () => roll([...new Set(area.traits.flatMap(ownFields))]), 'filled'),
          h('m3e-button', { variant: 'outlined', 'data-key': `area ${area.id}`, onclick: act(() => lock(ids, !locked)) }, t(locked ? 'figure.unlockArea' : 'figure.lockArea'))),
        ...area.traits.map(traitView));
    };
    panel.addEventListener('opening', () => queueMicrotask(paint));
    panel.addEventListener('closed', paint);
    return { panel, paint };
  });

  const toggle = h('m3e-switch', { checked: getSettings().traitNames === 'shown', 'aria-label': t('figure.traitNames') });
  toggle.addEventListener('change', () => setSetting('traitNames', toggle.checked ? 'shown' : 'hidden'));
  const traitNames = h('label', { class: 'option' }, toggle, h('span', {}, t('figure.traitNames')));

  const asText = markdown => documentText(current, getSettings(), markdown);
  const copy = async () => {
    try { await navigator.clipboard.writeText(asText(false)); } catch (error) { throw Object.assign(error, { key: 'error.copy' }); }
    emit('notice', { key: 'figure.copied' });
  };
  const saveAs = (extension, type, text) => () => download(fileName(current.character.name, extension), text(), type);
  const menu = h('m3e-menu', { id: 'export' }, [
    ['copy', copy],
    ['txt', saveAs('txt', 'text/plain', () => asText(false))],
    ['md', saveAs('md', 'text/markdown', () => asText(true))],
    ['json', () => saveFile([current.character], fileName(current.character.name))],
  ].map(([key, run]) => h('m3e-menu-item', { onclick: act(run) }, t(`figure.${key}`))));

  const overview = h('div', { class: 'stack' }), shown = h('p', { class: 'meta', role: 'status' }), adjectives = h('p', { class: 'adjectives' });
  const paint = () => keepFocus(main, () => {
    const { character, calculated } = current;
    setTitle(character.name);
    overview.replaceChildren(
      h('p', {}, [count('size.instruments', areas.length), count('size.traits', calculated.length), count('size.dice', fields.length),
        count('size.locked', fields.filter(f => lockedFields(method, character.locks).has(f)).length)].join(' · ')),
      h('p', { class: 'meta' }, t('figure.changed', { date: formatDate(character.changedAt) })));
    const list = adjectiveList(current, getSettings());
    shown.textContent = t('figure.shown', { n: list.length, all: calculated.length });
    adjectives.textContent = list.join(', ');
    panels.forEach(p => p.paint());
  });

  main.append(
    card(t('figure.overview'), overview, h('div', { class: 'actions' },
      button(t('figure.rollAll'), () => roll(fields), 'filled'),
      h('m3e-button', { variant: 'tonal', href: `#/analyse/${id}` }, t('figure.analyse')),
      button(t('figure.rename'), rename),
      h('m3e-button', { variant: 'outlined' }, h('m3e-menu-trigger', { for: 'export' }, t('figure.export'))), menu,
      button(t('figure.delete'), () => save(() => remove(current.character)))),
    h('h3', {}, t('figure.adjectives')), combine('adjectives', '123'), traitNames, shown, adjectives),
    h('h2', {}, t('figure.areas')), choice('textLength'),
    h('div', { class: 'areas' }, panels.map(p => p.panel)));
  paint();

  const stop = [on('settings', paint), on('db:characters', act(refresh))];
  signal.addEventListener('abort', () => stop.forEach(fn => fn()));
}
