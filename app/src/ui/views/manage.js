// Gespeicherte Figuren, Sicherung als Datei, Papierkorb und frühere Stände.
import { listPresets } from '../../application/presets.js';
import { deleteCollection, listCollections, putCollections } from '../../application/collections.js';
import { deleteCharacters, emptyTrash, listBackups, listCharacters, restoreBackup, restoreCharacters } from '../../application/characters.js';
import { applyImport, backupState, FILE_MAX, parseFile, planImport, saveFile } from '../../application/transfer.js';
import { emit, on } from '../../core/events.js';
import { count, t } from '../../core/text.js';
import { fail } from '../../domain/errors.js';
import { readMigrationBackups } from '../../infrastructure/db.js';
import { keepStorage, pickFile, storageState } from '../../infrastructure/files.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { act, ask, button, card, figureList, formatDate, keepFocus } from '../parts.js';
import { chooseCollections, collectionForm } from './collections.js';
import { option } from './create.js';
import { fileName } from './figure.js';
import { addEventTo } from './timeline.js';

const PAGE = 50;   // so viele Figuren oder Stände auf einmal
let collection = '';   // gewählte Sammlung, bleibt beim Öffnen einer Figur erhalten

/** Zeigt, was übernommen würde, und schreibt erst nach der Bestätigung. */
async function importList(list, signal, presets, collections) {
  const plan = await planImport(list, presets, collections), names = characters => characters.map(c => c.name).join(', ');
  const compare = c => t('import.compare', { name: c.name, here: formatDate(plan.stored.get(c.id).changedAt), file: formatDate(c.changedAt) });
  if (signal.aborted) return;
  const replace = h('m3e-checkbox'), usable = plan.added.length + plan.different.length + plan.lists.length + plan.collections.length > 0;
  const ok = await ask({
    title: t(usable ? 'import.title' : 'import.nothing'), confirm: usable && t('import.apply'), cancel: t(usable ? 'import.cancel' : 'app.close'), signal,
    body: [
      plan.added.length > 0 && h('p', {}, t('import.added', { names: names(plan.added) })),
      plan.different.length > 0 && h('p', {}, t('import.different')), plan.different.length > 0 && h('ul', {}, plan.different.map(c => h('li', {}, compare(c)))),
      plan.same.length > 0 && h('p', {}, t('import.same', { names: names(plan.same) })),
      plan.lists.length > 0 && h('p', {}, t('import.lists', { names: names(plan.lists) })),
      plan.collections.length > 0 && h('p', {}, t('import.collections', { names: names(plan.collections) })),
      ...plan.skipped.map(s => h('p', {}, t('import.skipped', { name: s.name || t('import.unnamed'), reason: t(s.key) }))),
      (plan.different.length > 0 || plan.renamed) && h('label', { class: 'option' }, replace, h('span', {}, t('import.replace'))),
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
  let characters = [], presets = [], collections = [], shown = PAGE, listed = PAGE, picked = null;   // `picked`: Kennungen bei der Auswahl mehrerer Figuren, sonst null
  const query = h('input', { slot: 'input', type: 'search', placeholder: t('manage.search'), 'aria-label': t('manage.search'), autocomplete: 'off' });
  const search = h('m3e-search-bar', { clearable: true, 'clear-label': t('manage.searchClear') }, h('span', { slot: 'leading' }, icon('search')), query), found = h('p', { class: 'meta', role: 'status' });
  const select = h('select', { id: 'collection' }), about = h('div', { class: 'stack' }), many = h('div', { class: 'stack' });
  const chosen = () => collections.find(c => c.id === collection), members = c => characters.filter(x => c.members.includes(x.id));
  select.addEventListener('change', () => { collection = select.value; if (picked) picked = new Set(); listed = PAGE; paintFigures(); });

  /** Die gewählte Sammlung mit Notiz und ihren Aktionen. */
  function paintCollection() {
    const now = chosen();
    collection = now?.id ?? '';
    select.replaceChildren(h('option', { value: '' }, t('collection.every')), ...collections.map(c => h('option', { value: c.id }, `${c.name} (${members(c).length})`)));
    select.value = collection;
    about.hidden = !now;
    about.replaceChildren(...(now ? [now.note && h('p', { class: 'narrative' }, now.note), h('div', { class: 'actions' },
      button(t('collection.edit'), () => collectionForm(signal, now)),
      button(t('collection.save'), () => { saveFile(members(now), fileName(now.name), [], [now]); return paint(); }),
      button(t('collection.delete'), async () => {
        await deleteCollection(now.id);
        emit('notice', { key: 'collection.deleted', action: 'figure.undo', run: act(() => putCollections([now])) });
      }))].filter(Boolean) : []));
  }

  /** Aktionen für die angekreuzten Figuren. */
  function paintMany(hits) {
    const list = characters.filter(c => picked?.has(c.id)), ids = list.map(c => c.id);
    const action = (key, run, enabled) => h('m3e-button', { variant: 'outlined', 'data-key': key, disabled: !enabled, onclick: act(run) }, t(key));
    const done = () => { picked = null; paintFigures(); };
    many.replaceChildren(h('div', { class: 'actions' }, button(t('collection.new'), async () => {
      const id = await collectionForm(signal);
      if (id) { collection = id; await paint(); }
    }), characters.length > 0 && action(picked ? 'many.done' : 'many.start', () => { picked = picked ? null : new Set(); paintFigures(); }, true)),
    ...(picked ? [h('p', { role: 'status' }, count('many.picked', ids.length)), h('div', { class: 'actions' },
      action('many.all', () => { picked = new Set(hits.map(c => c.id)); paintFigures(); }, hits.length > 0),
      h('m3e-button', { variant: 'tonal', 'data-key': 'many.with', disabled: !ids.length }, h('m3e-menu-trigger', { for: 'with' }, t('many.with'))),
      h('m3e-menu', { id: 'with' }, [
        ['assign', () => chooseCollections(ids, signal)],
        ['event', async () => { if (await addEventTo(ids, signal)) { done(); emit('notice', { key: 'timeline.added' }); } }],
        ids.length === 2 && ['compare', () => { location.hash = `#/compare/${ids.join('/')}`; }],
        ['save', () => { saveFile(list, fileName('auswahl')); return paint(); }],
        ['delete', async () => {
          const ok = await ask({ title: t('many.deleteTitle'), body: h('p', {}, count('many.deleteBody', ids.length)), confirm: t('many.delete'), cancel: t('import.cancel'), signal });
          if (!ok) return;
          await deleteCharacters(list);
          done();
          emit('notice', { key: 'many.deleted', action: 'figure.undo', run: act(() => restoreCharacters(list)) });
        }],
      ].filter(Boolean).map(([key, run]) => h('m3e-menu-item', { onclick: act(run) }, t(`many.${key}`)))))] : []));
  }
  const pickList = list => {
    const box = h('div', { class: 'options' }, list.map(c => option(h('m3e-checkbox', { value: c.id, checked: picked.has(c.id), 'data-key': `pick ${c.id}` }), c.name, t('figure.changed', { date: formatDate(c.changedAt) }))));
    box.addEventListener('change', e => { picked[e.target.checked ? 'add' : 'delete'](e.target.getAttribute('value')); paintMany(hitsNow()); });
    return box;
  };
  const hitsNow = () => {
    const wanted = query.value.trim().toLocaleLowerCase('de'), inside = chosen() && new Set(chosen().members);
    return characters.filter(c => c.name.toLocaleLowerCase('de').includes(wanted) && (!inside || inside.has(c.id)));
  };
  const paintFigures = () => keepFocus(main, () => {
    paintCollection();
    const hits = hitsNow(), wanted = query.value.trim();
    if (picked) picked = new Set(characters.filter(c => picked.has(c.id)).map(c => c.id));
    paintMany(hits);
    search.hidden = !characters.length;
    found.textContent = wanted || collection ? t('manage.found', { n: hits.length, all: characters.length }) : '';
    figures.replaceChildren(...(characters.length ? [hits.length > 0 ? picked ? pickList(hits.slice(0, listed)) : figureList(hits.slice(0, listed)) : h('p', {}, t(collection && !wanted ? 'collection.empty' : 'manage.noHits')),
      hits.length > listed && button(t('manage.moreFigures', { n: hits.length - listed }), () => { listed += PAGE; paintFigures(); })].filter(Boolean) : [h('p', {}, t('manage.empty'))]));
  });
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
    const [list, lists, groups, { trash, states, total }, migrations, { persisted, usage }] = await Promise.all([listCharacters(), listPresets(), listCollections(), listBackups(shown), readMigrationBackups(), storageState()]);
    if (signal.aborted) return;
    [characters, presets, collections] = [list, lists, groups];
    exportAll.disabled = saved.hidden = !list.length && !lists.length && !groups.length;
    const { at, open: unsaved, lists: unsavedLists, collections: unsavedCollections } = backupState(list, lists, groups);
    saved.textContent = `${at ? t('manage.savedAt', { date: formatDate(at) }) : t('manage.savedNever')} ${[unsaved && count('manage.unsaved', unsaved), unsavedLists && count('manage.unsavedLists', unsavedLists), unsavedCollections && count('manage.unsavedCollections', unsavedCollections)].filter(Boolean).join(' ') || t('manage.allSaved')}`;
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

  const exportAll = button(t('manage.exportAll'), () => { saveFile(characters, fileName('alle-figuren'), presets, collections); return paint(); }, 'tonal');
  const readFile = async () => {
    const file = await pickFile('.json,application/json');
    if (!file) return;
    if (file.size > FILE_MAX) fail('error.import.size', file.size);
    const data = parseFile(await file.text());
    await importList(data.characters, signal, data.presets, data.collections);
  };
  await paint();
  if (signal.aborted) return;
  main.append(h('div', { class: 'cards' },
    card(t('manage.figures'), saved, h('div', { class: 'field' }, h('label', { for: 'collection' }, t('collection.title')), select), about, many, search, found, figures),
    card(t('manage.backup'), h('p', {}, t('manage.backupHint')), h('div', { class: 'actions' }, exportAll, button(t('manage.import'), readFile)), storage),
    card(t('manage.trash'), bin),
    card(t('manage.history'), history)));
  const stop = ['characters', 'presets', 'collections'].map(name => on(`db:${name}`, act(paint)));
  signal.addEventListener('abort', () => stop.forEach(fn => fn()));
}
