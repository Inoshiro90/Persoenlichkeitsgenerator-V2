// Reiter „Erzähltexte“: Ableitungen mit Begründung und redaktionellen Änderungen, dazu Zusammenhänge zwischen den Bereichen.
import { saveNarrative } from '../../application/characters.js';
import { labels } from '../../application/document.js';
import { changeNarrative, narrativeEntries, TEXT_MAX, visibleEntries } from '../../application/narrative.js';
import { emit } from '../../core/events.js';
import { count, t } from '../../core/text.js';
import { connections } from '../../domain/analysis.js';
import { describe } from '../../domain/methods.js';
import { getRules } from '../../domain/narrative.js';
import { getSettings } from '../../infrastructure/settings.js';
import { h } from '../dom.js';
import { act, areaGrid, ask, card, choice, disclosure, formatDate, levelButton } from '../parts.js';

const PAIRS_MAX = 10;

export function textsTab(figure) {
  const { method, names, signal } = figure, now = () => figure.current.character;
  const order = [...names.keys()], place = r => (r.role === 'required' ? 0 : order.length) + order.indexOf(r.id);   // Voraussetzungen zuerst, sonst wie in der Methode
  const about = trait => describe(method.version, trait, now().results[trait].level, now().sentences[trait]);
  const change = (action, values) => figure.save(() => saveNarrative(now(), changeNarrative(now().narrative, action, values)));

  /** Fragt einen Text ab. Ohne Änderung oder nach Abbruch kommt nichts zurück. */
  async function write(title, text = '') {
    const input = h('textarea', { id: 'text', rows: 5, maxlength: TEXT_MAX, autofocus: true }, text);
    const ok = await ask({ title, confirm: t('figure.save'), cancel: t('import.cancel'), signal,
      body: h('m3e-form-field', { class: 'wide' }, h('label', { slot: 'label', for: 'text' }, t('analyse.text')), input) });
    const next = input.value.trim();
    return ok && next && next !== text ? next : undefined;
  }

  const open = new Set();
  const fold = (key, label, fill) => disclosure(open, key, label, fill);
  const action = (label, entry, run) => h('m3e-button', { variant: 'outlined', 'data-key': `${label} ${entry.id}`, onclick: act(run) }, t(`analyse.${label}`));

  function why(entry) {
    if (entry.origin === 'own') return [];
    if (entry.trait) return [
      h('p', { class: 'meta' }, t('analyse.answer', { n: entry.of })),
      h('div', { class: 'row' }, h('span', {}, about(entry.trait).medium), levelButton(t(`level.${entry.reasons[0].level}`), signal)),
      entry.origin === 'edited' && h('p', { class: 'meta' }, t('analyse.original', { text: entry.original })),
    ].filter(Boolean);
    return [
      h('p', { class: 'meta' }, t(entry.stale ? 'analyse.staleHint' : `evidence.${entry.evidence}.hint`)),
      entry.reasons.length > 0 && h('ul', { class: 'plain reasons' }, entry.reasons.toSorted((a, b) => place(a) - place(b)).map(r => h('li', {},
        `${names.get(r.id)}: ${about(r.id).short}`, h('div', { class: 'row' }, levelButton(t(`level.${r.level}`), signal), h('small', {}, t(`reason.${r.role}`))), h('small', {}, about(r.id).medium)))),
      entry.displaced && h('p', { class: 'meta' }, t('analyse.displaced', { texts: entry.displaced.map(text => `„${text}“`).join(' ') })),
      entry.origin === 'edited' && h('p', { class: 'meta' }, t('analyse.original', { text: entry.original })),
      !entry.id.startsWith('T-') && h('p', { class: 'meta' }, t('analyse.rule', { id: entry.id, version: now().narrative.version })),
    ].filter(Boolean);
  }

  function entryView(entry) {
    const own = entry.origin === 'own';
    const edit = async () => {
      const text = await write(t('analyse.edit'), entry.text);
      if (text) await change(own ? 'change' : text === entry.original ? 'reset' : 'edit', { ...entry, text });
    };
    const remove = async () => {
      await change('remove', entry);
      emit('notice', { key: 'analyse.removed', action: 'figure.undo', run: act(() => change('add', entry)) });
    };
    return h('section', { class: 'trait' },
      entry.trait && h('h3', {}, about(entry.trait).short, ' ', h('span', { class: 'meta' }, names.get(entry.trait))),
      h('p', { class: 'narrative' }, entry.text), h('p', { class: 'meta' }, labels(entry)),
      fold(`why ${entry.id}`, t(own ? 'analyse.manage' : 'analyse.why'), () => [
        ...why(entry),
        h('div', { class: 'actions' }, action('edit', entry, edit),
          entry.origin === 'edited' && action('reset', entry, () => change('reset', entry)),
          ...(own ? [action('remove', entry, remove)] : ['hide', 'unfit'].map(a => action(a, entry, () => change(a, entry))))),
      ]));
  }

  /** Die Abschnitte hängen vom Regelwerk ab und werden beim Umstellen neu gebaut. */
  const build = ({ categories, retired = [] }) => categories.map(category => {
    const body = h('div', { class: 'stack' }), info = h('small');
    const panel = h('m3e-expansion-panel', { 'data-area': category }, h('span', { slot: 'header', class: 'area' }, t(`category.${category}`), info), body);
    let entries = [];
    const fill = () => body.replaceChildren(...(panel.open ? [
      ...(entries.length ? entries.map(entryView) : [h('p', {}, t('analyse.none'))]),
      h('div', { class: 'actions' }, h('m3e-button', { variant: 'outlined', 'data-key': `add ${category}`, onclick: act(async () => {
        const text = await write(t(`category.${category}`));
        if (text) await change('add', { id: crypto.randomUUID(), category, text });
      }) }, t('analyse.add'))),
    ] : []));
    panel.addEventListener('opening', () => queueMicrotask(fill));
    panel.addEventListener('closed', fill);
    return { panel, paint: all => { entries = all.filter(e => e.category === category); panel.hidden = retired.includes(category) && !entries.length; info.textContent = count('size.texts', entries.length); fill(); } };
  });

  const pair = ({ a, b, shared }) => h('li', {}, t('analyse.pair', { a: names.get(a), aText: about(a).short, b: names.get(b), bText: about(b).short }),
    h('small', {}, t(shared > 0 ? 'analyse.together' : 'analyse.opposed', { n: Math.abs(shared) })));
  function links() {
    const all = connections(method, now().instruments, now().results);
    return [h('p', {}, t('analyse.linksHint')), ...[['unusual', false], ['typical', true]].map(([key, expected]) => {
      const list = all.filter(c => c.expected === expected);
      return fold(key, t(`analyse.${key}`, { n: list.length }), () => [
        h('p', { class: 'meta' }, t(list.length ? `analyse.${key}Hint` : 'analyse.noLinks')),
        list.length > PAIRS_MAX && h('p', { class: 'meta' }, t('analyse.strongest', { n: PAIRS_MAX })),
        h('ul', { class: 'plain reasons' }, list.slice(0, PAIRS_MAX).map(pair)),
      ].filter(Boolean));
    })];
  }

  let built, panels;
  const areas = h('div');
  const summary = h('p', { role: 'status' }), linkBox = h('div', { class: 'stack' }), sorted = h('div', { class: 'stack' }), log = h('div', { class: 'stack' });
  const paint = () => {
    const all = narrativeEntries(now()), visible = visibleEntries(all, getSettings().evidence), out = all.filter(e => e.status);
    const filtered = all.length - visible.length - out.length;
    summary.textContent = [count('size.texts', visible.length), filtered > 0 && t('analyse.filtered', { n: filtered })].filter(Boolean).join(' · ');
    const rules = getRules(now().narrative.version);
    if (rules !== built) {
      built = rules;
      panels = build(rules);
      areas.replaceChildren(areaGrid(panels.map(p => p.panel)));
    }
    panels.forEach(p => p.paint(visible));
    linkBox.replaceChildren(...links());
    sorted.replaceChildren(h('p', {}, t('analyse.sortedHint')), fold('sorted', t('analyse.sorted', { n: out.length }), () => [h('ul', { class: 'plain' }, out.map(e => h('li', { class: 'row' },
      h('span', {}, e.text, h('small', {}, `${t(`category.${e.category}`)} · ${t(`status.${e.status}`)}`)), action('restore', e, () => change('restore', e)))))]));
    const entries = now().narrative.log.toReversed();
    log.replaceChildren(h('p', {}, t('analyse.logHint')), fold('log', t('analyse.log', { n: entries.length }), () => [h('ul', { class: 'plain reasons' }, entries.map(l => h('li', {},
      t(`log.${l.action}`), h('small', {}, `${formatDate(l.at)} · ${t(`category.${l.category}`)}`),
      l.before && h('small', {}, t(l.after ? 'analyse.before' : 'analyse.about', { text: l.before })), l.after && h('small', {}, t('analyse.after', { text: l.after })))))]));
  };

  return { paint, content: [
    card(t('analyse.title'), h('p', {}, t('analyse.hint')), summary, choice('evidence')),
    areas,
    h('div', { class: 'cards' }, card(t('analyse.links'), linkBox), card(t('analyse.sortedTitle'), sorted), card(t('analyse.logTitle'), log))] };
}
