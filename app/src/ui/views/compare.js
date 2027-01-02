// Zwei Figuren oder zwei Stände vergleichen. Die Adresse nennt beide Seiten: Kennung, dahinter ~t2 für den Stand nach dem zweiten Ereignis oder ~b7 für einen früheren Stand.
import { characterAt, checkCharacter, listCharacters, listStates, loadCharacter } from '../../application/characters.js';
import { on } from '../../core/events.js';
import { capitalize, count, t } from '../../core/text.js';
import { describe, getMethod } from '../../domain/methods.js';
import { getSettings } from '../../infrastructure/settings.js';
import { areaCharts } from '../charts.js';
import { h } from '../dom.js';
import { act, areaGrid, card, formatDate, switchFor } from '../parts.js';

const TOP = 10;   // so viele der größten Unterschiede stehen oben
const SIDES = ['left', 'right'];

/** Alle Stände einer Figur: jetzt, das Ausgangsprofil, nach jedem Ereignis mit geänderten Stufen und die aufgehobenen. */
async function statesFor(id) {
  const [loaded, kept] = await Promise.all([loadCharacter(id), listStates(id)]), now = loaded?.character;
  if (!now) return [];
  const events = now.timeline.map((event, i) => [event, i + 1]).filter(([event]) => event.dice), last = events.at(-1)?.[1];
  return [
    { key: '', label: t('compare.now'), get: () => now },
    ...(last ? [{ key: 't0', label: t('compare.start'), get: () => characterAt(now, 0) }] : []),
    ...events.filter(([, n]) => n !== last).map(([event, n]) => ({ key: `t${n}`, label: t('compare.after', { title: event.title }), get: () => characterAt(now, n) })),
    ...kept.map(({ key, at, reason, character }) => ({ key: `b${key}`, label: `${formatDate(at)}, ${t(`manage.reason.${reason}`)}`, get: () => checkCharacter(character) })),
  ];
}

export async function renderCompare(main, signal, { param, tab }) {
  const refs = [param, tab].map((ref = '') => { const [id, state = ''] = ref.split('~'); return { id, state }; });
  const selects = SIDES.map(side => ['figure', 'state'].map(part => h('select', { id: `${side}-${part}` })));
  const result = h('div', { class: 'tab' });
  let run = 0;

  async function paint() {
    const turn = ++run, figures = await listCharacters(), states = await Promise.all(refs.map(({ id }) => (id ? statesFor(id) : [])));
    if (signal.aborted || turn !== run) return;
    refs.forEach((ref, i) => {
      if (!figures.some(c => c.id === ref.id)) ref.id = '';
      if (!states[i].some(s => s.key === ref.state)) ref.state = '';
      const [figure, state] = selects[i];
      figure.replaceChildren(...[h('option', { value: '' }, t('compare.choose')), ...figures.map(c => h('option', { value: c.id }, c.name))]);
      figure.value = ref.id;
      state.replaceChildren(...(states[i].length ? states[i] : [{ key: '', label: t('compare.now') }]).map(s => h('option', { value: s.key }, s.label)));
      state.value = ref.state;
      state.disabled = states[i].length < 2;
    });
    history.replaceState(null, '', `#/compare/${refs.map(({ id, state }) => id + (state && `~${state}`)).join('/')}`);   // bleibt beim Neuladen
    const picked = refs.map((ref, i) => ref.id && states[i].find(s => s.key === ref.state));
    result.replaceChildren(...(picked.every(Boolean) ? difference(picked.map(p => p.get()), picked.map((p, i) => `${figures.find(c => c.id === refs[i].id).name} (${p.label})`)) : [h('p', {}, t('compare.hint'))]));
  }

  selects.forEach(([figure, state], i) => {
    figure.addEventListener('change', act(() => { refs[i] = { id: figure.value, state: '' }; return paint(); }));
    state.addEventListener('change', act(() => { refs[i].state = state.value; return paint(); }));
  });
  await paint();
  if (signal.aborted) return;
  main.append(card(t('compare.title'), h('div', { class: 'sides' }, SIDES.map((side, i) => h('fieldset', {}, h('legend', {}, t(`compare.${side}`)),
    ...['figure', 'state'].map((part, n) => h('div', { class: 'field' }, h('label', { for: selects[i][n].id }, t(`compare.${part}`)), selects[i][n])))))), result);
  const stop = on('db:characters', act(paint));
  signal.addEventListener('abort', stop);
}

/** Verglichen wird, was beide haben. Gleiches bleibt weg. */
function difference([a, b], [nameA, nameB]) {
  const [methodA, methodB] = [a, b].map(c => getMethod(c.methodVersion)), nameIn = new Map(methodA.instruments.flatMap(i => i.traits).map(x => [x.id, x.name]));
  const areas = methodB.instruments.filter(i => a.instruments.includes(i.id) && b.instruments.includes(i.id))
    .map(i => ({ ...i, traits: i.traits.filter(x => nameIn.get(x.id) === x.name) }));   // gleiche Kennung, andere Eigenschaft: Methode 1 und 2 bei der Moral
  const word = (c, id) => describe(c.methodVersion, id, c.results[id].level).short, differs = ({ id }) => a.results[id].level !== b.results[id].level;
  const place = level => (level < 0 ? level + 1 : level), gap = ({ id }) => Math.abs(place(a.results[id].level) - place(b.results[id].level));
  const all = areas.flatMap(i => i.traits), different = all.filter(differs), turned = different.filter(({ id }) => a.results[id].level * b.results[id].level < 0).length;
  const missing = methodB.instruments.filter(i => a.instruments.includes(i.id) !== b.instruments.includes(i.id));
  const notes = [
    h('p', { role: 'status' }, all.length ? t('compare.sum', { n: different.length, all: all.length, turned }) : t('compare.nothing')),
    missing.length > 0 && h('p', { class: 'meta' }, t('compare.missing', { areas: missing.map(i => capitalize(i.subject)).join(', ') })),
  ];
  if (!different.length) return notes.filter(Boolean);
  const top = different.toSorted((x, y) => gap(y) - gap(x)).slice(0, TOP);
  const panels = areas.filter(i => i.traits.some(differs)).map(area => {
    const body = h('div', { class: 'stack' }), panel = h('m3e-expansion-panel', { 'data-area': area.id },
      h('span', { slot: 'header', class: 'area' }, capitalize(area.subject), h('small', {}, t('compare.of', { n: area.traits.filter(differs).length, all: count('size.traits', area.traits.length) }))), body);
    panel.addEventListener('opening', () => queueMicrotask(() => body.replaceChildren(...areaCharts(area, { results: b.results, before: a.results, fits: differs, sort: getSettings().sort,
      word: id => `${word(a, id)} → ${word(b, id)}`, ends: id => [methodB.levels[0], methodB.levels.at(-1)].map(({ level }) => describe(b.methodVersion, id, level).short) }))));
    panel.addEventListener('closed', () => body.replaceChildren());
    return panel;
  });
  return [...notes, card(t('compare.top'), h('ul', { class: 'plain changes' }, top.map(({ id, name }) => h('li', {}, t('compare.line', { name, a: word(a, id), b: word(b, id) }))))),
    h('h2', {}, t('figure.areas')), h('p', { class: 'meta' }, t('compare.legend', { a: nameA, b: nameB })), switchFor('levelColors'), areaGrid(panels)].filter(Boolean);
}
