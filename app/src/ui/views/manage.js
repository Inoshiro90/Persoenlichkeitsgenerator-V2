// Gespeicherte Figuren, Sicherung als Datei, Papierkorb und frühere Stände.
import { listPresets } from '../../application/presets.js';
import { emptyTrash, listBackups, listCharacters, restoreBackup } from '../../application/characters.js';
import { applyImport, backupState, FILE_MAX, parseFile, planImport, saveFile } from '../../application/transfer.js';
import { emit, on } from '../../core/events.js';
import { count, t } from '../../core/text.js';
import { fail } from '../../domain/errors.js';
import { readMigrationBackups } from '../../infrastructure/db.js';
import { keepStorage, pickFile, storageState } from '../../infrastructure/files.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { act, ask, button, card, figureList, formatDate, keepFocus } from '../parts.js';
import { fileName } from './figure.js';

const PAGE = 50;   // so viele Figuren oder Stände auf einmal

/** Zeigt, was übernommen würde, und schreibt erst nach der Bestätigung. */
async function importList(list, signal, presets) {
  const plan = await planImport(list, presets), names = characters => characters.map(c => c.name).join(', ');
  const compare = c => t('import.compare', { name: c.name, here: formatDate(plan.stored.get(c.id).changedAt), file: formatDate(c.changedAt) });
  if (signal.aborted) return;
  const replace = h('m3e-checkbox'), usable = plan.added.length + plan.different.length + plan.lists.length > 0;
  const ok = await ask({
    title: t(usable ? 'import.title' : 'import.nothing'), confirm: usable && t('import.apply'), cancel: t(usable ? 'import.cancel' : 'app.close'), signal,
    body: [
      plan.added.length > 0 && h('p', {}, t('import.added', { names: names(plan.added) })),
      plan.different.length > 0 && h('p', {}, t('import.different')), plan.different.length > 0 && h('ul', {}, plan.different.map(c => h('li', {}, compare(c)))),
      plan.same.length > 0 && h('p', {}, t('import.same', { names: names(plan.same) })),
      plan.lists.length > 0 && h('p', {}, t('import.lists', { names: names(plan.lists) })),
      ...plan.skipped.map(s => h('p', {}, t('import.skipped', { name: s.name || t('import.unnamed'), reason: t(s.key) }))),
      plan.different.length > 0 && h('label', { class: 'option' }, replace, h('span', {}, t('import.replace'))),
    ],
  });
  if (!ok) return;
  await applyImport(plan, replace.checked, t('import.copy'));
  keepStorage();
  emit('notice', { key: 'import.done' });
}

export async function renderManage(main, signal) {
  const figures = h('div', { class: 'stack' }), saved = h('p', { role: 'status' }), storage = h('p', { class: 'meta' }), bin = h('div', { class: 'stack' }), history = h('div', { class: 'stack' });
  const open = new Set();
  let characters = [], presets = [], shown = PAGE, listed = PAGE;
  const query = h('input', { slot: 'input', type: 'search', placeholder: t('manage.search'), 'aria-label': t('manage.search'), autocomplete: 'off' });
  const search = h('m3e-search-bar', { clearable: true, 'clear-label': t('manage.searchClear') }, h('span', { slot: 'leading' }, icon('search')), query), found = h('p', { class: 'meta', role: 'status' });
  const paintFigures = () => {
    const wanted = query.value.trim().toLocaleLowerCase('de'), hits = characters.filter(c => c.name.toLocaleLowerCase('de').includes(wanted));
    search.hidden = !characters.length;
    found.textContent = wanted ? t('manage.found', { n: hits.length, all: characters.length }) : '';
    figures.replaceChildren(...(characters.length ? [figureList(hits.slice(0, listed)),
      hits.length > listed && button(t('manage.moreFigures', { n: hits.length - listed }), () => { listed += PAGE; paintFigures(); })].filter(Boolean) : [h('p', {}, t('manage.empty'))]));
  };
  const filter = () => { listed = PAGE; paintFigures(); };
  query.addEventListener('input', filter);
  search.addEventListener('clear', () => queueMicrotask(filter));

  /** Aufklappbare Liste von Ständen. Sie entsteht erst beim Öffnen, weil es Tausende sein können. */
  function stateList(key, label, rows, more) {
    const box = h('div', { class: 'stack' }), details = h('details', { open: open.has(key) }, h('summary', { 'data-key': key }, label), box);
    const fill = () => {
      if (!details.open || box.hasChildNodes()) return;
      box.append(h('ul', { class: 'plain' }, rows.map(r => h('li', { class: 'row' },
        h('span', {}, r.name, h('small', {}, `${formatDate(r.at)} · ${r.text}`)),
        h('m3e-button', { 'aria-label': t('manage.restoreLabel', { name: r.name, date: formatDate(r.at) }), onclick: act(r.run) }, t('manage.restore'))))), more || '');
    };
    details.addEventListener('toggle', () => { open[details.open ? 'add' : 'delete'](key); fill(); });
    fill();
    return details;
  }
  const row = state => ({ at: state.at, name: state.character.name, text: t(`manage.reason.${state.reason}`), run: async () => { await restoreBackup(state); emit('notice', { key: 'manage.restored' }); } });

  async function clearBin(trash) {
    const ok = await ask({ title: t('manage.emptyTitle'), body: h('p', {}, count('manage.emptyBody', trash.length)), confirm: t('manage.emptyTrash'), cancel: t('import.cancel'), signal });
    if (ok) await emptyTrash(trash.map(s => s.character.id));
  }

  async function paint() {
    const [list, lists, { trash, states, total }, migrations, { persisted, usage }] = await Promise.all([listCharacters(), listPresets(), listBackups(shown), readMigrationBackups(), storageState()]);
    if (signal.aborted) return;
    [characters, presets] = [list, lists];
    exportAll.disabled = saved.hidden = !list.length && !lists.length;
    const { at, open: unsaved, lists: unsavedLists } = backupState(list, lists);
    saved.textContent = `${at ? t('manage.savedAt', { date: formatDate(at) }) : t('manage.savedNever')} ${[unsaved && count('manage.unsaved', unsaved), unsavedLists && count('manage.unsavedLists', unsavedLists)].filter(Boolean).join(' ') || t('manage.allSaved')}`;
    storage.textContent = [t(`manage.storage.${persisted ?? 'unknown'}`), usage > 0 && t('manage.usage', { n: (usage / 1e6).toLocaleString('de', { maximumFractionDigits: 1 }) })].filter(Boolean).join(' ');
    const copies = migrations.filter(m => m.data.characters?.length).map(m => ({
      at: m.at, name: t('manage.migration'), text: count('size.characters', m.data.characters.length), run: () => importList(m.data.characters.map(([, c]) => c), signal),
    }));
    keepFocus(main, () => {
      paintFigures();
      bin.replaceChildren(h('p', {}, t('manage.trashHint')), ...(trash.length ? [
        stateList('trash', t('manage.trashShow', { n: trash.length }), trash.map(row)), button(t('manage.emptyTrash'), () => clearBin(trash)),
      ] : [h('p', {}, t('manage.trashEmpty'))]));
      const more = states.length < total && button(t('manage.more', { n: total - states.length }), () => { shown += PAGE; return paint(); });
      history.replaceChildren(h('p', {}, t('manage.historyHint')), total + copies.length ? stateList('history', t('manage.historyShow', { n: total + copies.length }), [...states.map(row), ...copies], more) : h('p', {}, t('manage.historyEmpty')));
    });
  }

  const exportAll = button(t('manage.exportAll'), () => { saveFile(characters, fileName('alle-figuren'), presets); return paint(); }, 'tonal');
  const readFile = async () => {
    const file = await pickFile('.json,application/json');
    if (!file) return;
    if (file.size > FILE_MAX) fail('error.import.size', file.size);
    const data = parseFile(await file.text());
    await importList(data.characters, signal, data.presets);
  };
  await paint();
  if (signal.aborted) return;
  main.append(h('div', { class: 'cards' },
    card(t('manage.figures'), saved, search, found, figures),
    card(t('manage.backup'), h('p', {}, t('manage.backupHint')), h('div', { class: 'actions' }, exportAll, button(t('manage.import'), readFile)), storage),
    card(t('manage.trash'), bin),
    card(t('manage.history'), history)));
  const stop = ['characters', 'presets'].map(name => on(`db:${name}`, act(paint)));
  signal.addEventListener('abort', () => stop.forEach(fn => fn()));
}
