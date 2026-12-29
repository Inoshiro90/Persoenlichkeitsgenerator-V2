// Gemeinsame Bausteine der Arbeitsbereiche.
import { emit } from '../core/events.js';
import { report } from '../core/log.js';
import { count, t } from '../core/text.js';
import { getSettings, OPTIONS, setSetting } from '../infrastructure/settings.js';
import { currentMethod } from '../domain/methods.js';
import { h } from './dom.js';

export const card = (title, ...content) => h('m3e-card', { variant: 'filled' }, h('div', { slot: 'content' }, h('h2', {}, title), content));
export const button = (label, onclick, variant = 'outlined') => h('m3e-button', { variant, onclick: act(onclick) }, label);
export const formatDate = at => new Date(at).toLocaleString('de', { dateStyle: 'medium', timeStyle: 'short' });

/** Auswahl für eine Geräteeinstellung, wirkt sofort. */
export function choice(name) {
  const buttons = h('m3e-segmented-button', { 'aria-label': t(`look.${name}`) },
    OPTIONS[name].map(value => h('m3e-button-segment', { value, checked: getSettings()[name] === value }, t(`look.${value}`))));
  buttons.addEventListener('change', () => setSetting(name, [buttons.value].flat()[0]));
  return h('div', { class: 'field' }, h('span', { 'aria-hidden': 'true' }, t(`look.${name}`)), buttons);
}

/** Wie `choice`, aber kombinierbar. `every` wählt alle Werte, ohne Auswahl gilt es ebenfalls. */
export function combine(name, every) {
  const chips = [every, ...every].map(value => h('m3e-filter-chip', { value }, t(`look.${value}`)));
  const show = () => chips.forEach(c => { c.selected = getSettings()[name].includes(c.value); });
  const group = h('m3e-filter-chip-set', { multi: true, 'aria-label': t(`look.${name}`) }, chips);
  group.addEventListener('change', () => {
    const everyTapped = chips[0].selected && getSettings()[name] !== every;   // das Ereignis nennt nicht, welcher Chip es war
    setSetting(name, everyTapped ? every : chips.slice(1).filter(c => c.selected).map(c => c.value).join(''));
    show();
  });
  group.updateComplete.then(() => group.removeAttribute('aria-orientation'));   // setzt M3E, ist an einer Gruppe aber nicht erlaubt
  show();
  return h('div', { class: 'field' }, h('span', { 'aria-hidden': 'true' }, t(`look.${name}`)), group);
}

/** Figuren als Liste, ein Tippen öffnet sie. */
export const figureList = characters => h('m3e-list', {}, characters.map(c => h('m3e-list-action', { href: `#/figure/${c.id}` }, c.name,
  h('span', { slot: 'supporting-text' }, `${count('size.traits', Object.keys(c.results ?? {}).length)} · ${formatDate(c.changedAt)}`))));

/** Zeichnet neu und gibt dem Knopf mit demselben `data-key` den Fokus zurück. */
export function keepFocus(root, paint) {
  const key = document.activeElement?.dataset.key;
  paint();
  const rebuilt = key && root.querySelector(`[data-key="${key}"]`);
  if (rebuilt) Promise.resolve(rebuilt.updateComplete).then(() => rebuilt.focus({ preventScroll: true }));   // erst dann nimmt der neue Knopf den Fokus an
}

/** Meldet Fehler einer Aktion verständlich. Unbrauchbare Dateien sind kein Fall für das Fehlerprotokoll. */
export const act = fn => async event => {
  try { await fn(event); } catch (error) {
    if (error.key?.startsWith('error.import.')) emit('notice', { key: error.key });
    else report(error, error.key);
  }
};

/** Stufe zum Antippen, öffnet ihre Erklärung. */
export const levelButton = (text, signal) => h('button', { type: 'button', class: 'level', onclick: () => ask({
  title: t('levels.title'), cancel: t('app.close'), signal,
  body: [h('p', {}, t('levels.sign')), h('p', {}, t('levels.sum')), h('ul', { class: 'plain' }, currentMethod.levels.map(({ min, max, level }) => h('li', {}, t('levels.range', { min, max, level: t(`level.${level}`) })))),
    h('p', {}, h('a', { href: '#/about' }, t('about.link')))],
}) }, text);

/** Aufklappbarer Teil, der erst beim Öffnen gefüllt wird. `open` merkt sich, was beim Neuzeichnen offen bleibt. */
export function disclosure(open, key, label, fill) {
  const box = h('div', { class: 'stack' }), details = h('details', { open: open.has(key) }, h('summary', { 'data-key': key }, label), box);
  const update = () => { if (details.open && !box.hasChildNodes()) box.append(...fill()); };
  details.addEventListener('toggle', () => { open[details.open ? 'add' : 'delete'](key); update(); });
  update();
  return details;
}

/** Fragt nach und löst mit `true` auf, wenn bestätigt wurde. Verlassen des Bereichs gilt als Nein. */
export function ask({ title, body, confirm, cancel, signal }) {
  return new Promise(resolve => {
    const dialog = h('m3e-dialog', {}, h('span', { slot: 'header' }, title), h('div', { class: 'stack' }, body),
      h('div', { slot: 'actions', end: true },
        h('m3e-button', { onclick: () => dialog.hide('') }, cancel),
        confirm && h('m3e-button', { variant: 'filled', onclick: () => dialog.hide('ok') }, confirm)));
    const close = () => { resolve(false); dialog.remove(); };
    signal.addEventListener('abort', close, { once: true });
    dialog.addEventListener('closed', () => {
      signal.removeEventListener('abort', close);
      resolve(dialog.returnValue === 'ok');
      setTimeout(() => dialog.remove(), 500);   // erst nach der Schließbewegung
    });
    document.querySelector('m3e-theme').append(dialog);
    dialog.show();
  });
}

/** Bereiche im Raster. Stehen aufgeklappte nebeneinander, sind ihre Unterpunkte paarweise gleich hoch. CSS reicht dafür nicht, weil jeder Bereich ein eigenes Schattendokument hat. */
export function areaGrid(panels) {
  const grid = h('div', { class: 'areas' }, panels), parts = panel => panel.querySelectorAll('.area, .trait');
  const align = () => {
    panels.forEach(panel => parts(panel).forEach(part => { part.style.minHeight = ''; }));
    const open = panels.filter(panel => panel.open).map(panel => ({ top: panel.offsetTop, parts: [...parts(panel)] }));
    const heights = open.map(({ top, parts }) => parts.map((_, i) => Math.max(...open.filter(o => o.top === top && o.parts[i]).map(o => o.parts[i].getBoundingClientRect().height))));
    open.forEach(({ top, parts }, n) => open.some((o, m) => m !== n && o.top === top) && parts.forEach((part, i) => { part.style.minHeight = `${heights[n][i]}px`; }));
  };
  new MutationObserver(align).observe(grid, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] });
  const resized = new ResizeObserver(() => requestAnimationFrame(align));   // Fensterbreite und nachgeladene Schrift
  panels.forEach(panel => resized.observe(panel));
  return grid;
}
