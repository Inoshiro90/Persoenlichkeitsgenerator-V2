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

/** Schalter für eine Geräteeinstellung mit den Werten `shown` und `hidden`. */
export function switchFor(name) {
  const toggle = h('m3e-switch', { checked: getSettings()[name] === 'shown', 'aria-label': t(`figure.${name}`) });
  toggle.addEventListener('change', () => setSetting(name, toggle.checked ? 'shown' : 'hidden'));
  return h('label', { class: 'option' }, toggle, h('span', {}, t(`figure.${name}`)));
}

/** Wie `choice`, als Auswahlliste für längere Beschriftungen. */
export function dropdown(name) {
  const select = h('select', { id: name }, OPTIONS[name].map(value => h('option', { value, selected: getSettings()[name] === value }, t(`${name}.${value}`))));
  select.addEventListener('change', () => setSetting(name, select.value));
  return h('div', { class: 'field' }, h('label', { for: name }, t(`look.${name}`)), select);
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

const GAP = 12, END = 8;   // Abstand der Bereiche und Rand unter dem Inhalt, wie in app.css

/** Bereiche in Spalten. Jeder rückt der Reihe nach in die Spalte, die am weitesten oben frei ist, bei Gleichstand nach links. So bewegt ein Bereich nur die, die nach ihm kommen.
 *  Beginnen aufgeklappte auf gleicher Höhe, sind ihre Unterpunkte paarweise gleich hoch. */
export function areaGrid(panels) {
  const grid = h('div', { class: 'areas' }, panels), height = el => el.getBoundingClientRect().height, stretch = (els, value) => els.forEach(el => { el.style.minHeight = value; });
  const items = panels.map(panel => ({ panel, head: panel.querySelector('.area'), body: panel.querySelector('.stack') })), heads = items.map(item => item.head);
  const place = count => {
    const ends = Array(count).fill(0);
    const places = items.map(({ panel, head, body }) => {
      const column = ends.findIndex(end => end < Math.min(...ends) + 1), top = ends[column];
      ends[column] += height(head) + (panel.open ? height(body) + END : 0) + GAP;   // die Höhe nach der Bewegung, nicht die augenblickliche
      return { column, top };
    });
    return { places, total: Math.max(...ends) - GAP };
  };
  const even = places => {
    const open = items.flatMap(({ panel, body }, i) => (panel.open ? [{ top: places[i].top, traits: [...body.querySelectorAll('.trait')] }] : []));
    open.forEach(({ traits }) => stretch(traits, ''));
    const rows = Object.values(Object.groupBy(open, ({ top }) => Math.round(top))).filter(row => row.length > 1).map(row => row.map(o => o.traits));
    const pairs = rows.flatMap(row => Array.from({ length: Math.max(...row.map(traits => traits.length)) }, (_, i) => row.map(traits => traits[i]).filter(Boolean)));
    pairs.map(pair => [pair, Math.max(...pair.map(height))]).forEach(([pair, max]) => stretch(pair, `${max}px`));
  };
  let width;
  const layout = () => {
    if (!grid.offsetWidth) return;
    const count = Number(getComputedStyle(grid).getPropertyValue('--columns'));
    stretch(heads, '');
    if (count > 1) stretch(heads, `${Math.max(...heads.map(height))}px`);
    let now = place(count);
    for (let pass = 0; pass < 3; pass++) {   // gleiche Höhen können spätere Bereiche verschieben, dann gelten andere Nachbarn
      const before = now;
      even(before.places);
      now = place(count);
      if (now.places.every(({ top }, i) => Math.abs(top - before.places[i].top) < 1)) break;
    }
    grid.classList.toggle('moving', width === grid.offsetWidth);   // beim ersten Mal und bei neuer Fensterbreite ohne Bewegung
    width = grid.offsetWidth;
    now.places.forEach(({ column, top }, i) => { panels[i].style.translate = `${column * (panels[i].offsetWidth + GAP)}px ${top}px`; });
    grid.style.height = `${now.total}px`;
  };
  new MutationObserver(layout).observe(grid, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] });
  const resized = new ResizeObserver(() => requestAnimationFrame(layout));   // Fensterbreite und nachgeladene Schrift
  [grid, ...items.flatMap(({ head, body }) => [head, body])].forEach(el => resized.observe(el));
  return grid;
}
