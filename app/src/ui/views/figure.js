// Eine Figur auf einer Seite mit vier Reitern. Jeder Reiter liefert `{ content, paint }` und liest den Stand aus `figure.current`.
import { applyRules, deleteCharacter, loadCharacter, NAME_MAX, readStored, renameCharacter, restoreBackup } from '../../application/characters.js';
import { documentText } from '../../application/document.js';
import { newerRules } from '../../application/narrative.js';
import { saveFile } from '../../application/transfer.js';
import { emit, on } from '../../core/events.js';
import { report } from '../../core/log.js';
import { count, t } from '../../core/text.js';
import { getMethod } from '../../domain/methods.js';
import { download } from '../../infrastructure/files.js';
import { getSettings } from '../../infrastructure/settings.js';
import { h } from '../dom.js';
import { act, ask, button, formatDate, keepFocus } from '../parts.js';
import { notesTab } from './notes.js';
import { portraitTab } from './portrait.js';
import { textsTab } from './texts.js';
import { traitsTab } from './traits.js';

const TABS = { portrait: portraitTab, traits: traitsTab, texts: textsTab, notes: notesTab };

export const fileName = (name, extension = 'json') => `${name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'figur'}-${new Date().toLocaleDateString('sv')}.${extension}`;

async function remove(character) {
  await deleteCharacter(character);
  location.hash = '#/manage';
  emit('notice', { key: 'figure.deleted', action: 'figure.undo', run: act(() => restoreBackup({ character })) });
}

export async function renderFigure(main, signal, { param: id, tab, setTitle }) {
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

  const method = getMethod(current.character.methodVersion);
  const refresh = async () => {
    const next = await load();
    if (signal.aborted) return;
    if (!next) { location.hash = '#/manage'; return; }   // gelöscht, hier oder in einem anderen Tab
    current = next;
    paint();
  };
  const figure = {
    id, method, main, signal, get current() { return current; },
    names: new Map(method.instruments.flatMap(i => i.traits).map(trait => [trait.id, trait.name])),
    /** Speichert eine Änderung. Scheitert sie, zeigt die Ansicht wieder den gespeicherten Stand. */
    save: async change => { try { await change(); } catch (error) { await refresh(); throw error; } },
  };

  async function rename() {
    const input = h('input', { id: 'rename', maxlength: NAME_MAX, autocomplete: 'off', autofocus: true, value: current.character.name });
    const ok = await ask({ title: t('figure.rename'), confirm: t('figure.save'), cancel: t('import.cancel'), signal,
      body: h('m3e-form-field', {}, h('label', { slot: 'label', for: 'rename' }, t('figure.name')), input) });
    if (ok && input.value.trim()) await figure.save(() => renameCharacter(current.character, input.value.trim()));
  }

  /** Neue Regelwerke gelten für vorhandene Figuren nur auf Wunsch und nach einer Vorschau. */
  async function updateRules() {
    const base = current.character, { narrative, removed, added } = newerRules(base), list = texts => h('ul', {}, texts.map(text => h('li', {}, text)));
    const ok = await ask({ title: t('rules.title'), confirm: t('rules.apply'), cancel: t('import.cancel'), signal, body: [
      h('p', {}, t(removed.length || added.length ? 'rules.hint' : 'rules.same')),
      removed.length > 0 && h('p', {}, count('rules.removed', removed.length)), removed.length > 0 && list(removed),
      added.length > 0 && h('p', {}, count('rules.added', added.length)), added.length > 0 && list(added),
    ] });
    if (ok) await figure.save(() => applyRules(base, narrative));
  }

  const asText = markdown => documentText(current, getSettings(), markdown);
  const copy = async () => {
    try { await navigator.clipboard.writeText(asText(false)); } catch (error) { throw Object.assign(error, { key: 'error.copy' }); }
    emit('notice', { key: 'figure.copied' });
  };
  const saveAs = (extension, type, text) => () => download(fileName(current.character.name, extension), text(), type);
  const menu = (name, items) => [h('m3e-button', { variant: 'outlined' }, h('m3e-menu-trigger', { for: name }, t(`figure.${name}`))),
    h('m3e-menu', { id: name }, items.map(([key, run]) => h('m3e-menu-item', { onclick: act(run) }, t(`figure.${key}`))))];

  const changed = h('p', { class: 'meta' }), notice = h('div', { class: 'stack' });
  const views = Object.fromEntries(Object.entries(TABS).map(([name, view]) => [name, view(figure)]));
  let open = Object.hasOwn(TABS, tab) ? tab : 'portrait';
  const paint = () => keepFocus(main, () => {
    setTitle(current.character.name);
    changed.textContent = t('figure.changed', { date: formatDate(current.character.changedAt) });
    notice.hidden = !newerRules(current.character);
    views[open].paint();
  });
  notice.append(h('p', {}, t('rules.available')), button(t('rules.show'), updateRules, 'tonal'));

  const names = Object.keys(TABS);
  const tabs = h('m3e-tabs', { stretch: true, 'disable-swipe': true },
    names.map(name => h('m3e-tab', { for: `tab-${name}`, 'data-tab': name, selected: name === open }, t(`tab.${name}`))),
    names.map(name => h('m3e-tab-panel', { id: `tab-${name}` }, h('div', { class: 'tab' }, views[name].content))));
  tabs.addEventListener('change', event => {
    if (event.target !== tabs || !tabs.selectedTab) return;   // Auswahlen in den Reitern melden dasselbe Ereignis
    open = tabs.selectedTab.dataset.tab;
    history.replaceState(null, '', `#/figure/${id}/${open}`);   // bleibt beim Neuladen, ohne die Seite neu aufzubauen
    paint();
  });
  main.append(h('div', { class: 'row' }, changed, h('div', { class: 'actions' },
    ...menu('export', [
      ['copy', copy],
      ['txt', saveAs('txt', 'text/plain', () => asText(false))],
      ['md', saveAs('md', 'text/markdown', () => asText(true))],
      ['json', () => saveFile([current.character], fileName(current.character.name))],
    ]),
    ...menu('more', [['rename', rename], ['delete', () => figure.save(() => remove(current.character))]]))),
  notice, tabs);
  paint();

  const stop = [on('settings', paint), on('db:characters', act(refresh))];
  signal.addEventListener('abort', () => stop.forEach(fn => fn()));
}
