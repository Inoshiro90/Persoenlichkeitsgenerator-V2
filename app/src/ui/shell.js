// Gerüst: Navigation (Schiene oder Leiste, je nach Breite), Kopfzeile, Arbeitsbereiche und Meldungen.
import { M3eSnackbar } from '../../vendor/m3e-2.14.1/all.min.js';
import { on } from '../core/events.js';
import { report } from '../core/log.js';
import { t } from '../core/text.js';
import { getSettings } from '../infrastructure/settings.js';
import { h } from './dom.js';
import { icon } from './icons.js';
import { renderAbout } from './views/about.js';
import { renderCompare } from './views/compare.js';
import { renderConfigure } from './views/configure.js';
import { renderCreate } from './views/create.js';
import { renderFigure } from './views/figure.js';
import { renderManage } from './views/manage.js';
import { renderShape } from './views/shape.js';

/** Module der Oberfläche. `render(main, signal, { param, tab, setTitle })` füllt den Bereich, `signal` endet beim Verlassen, `param` und `tab` stehen in der Adresse dahinter. */
const AREAS = [
  { id: 'create', icon: 'dices', render: renderCreate },
  { id: 'shape', parent: 'create', render: renderShape },
  { id: 'manage', icon: 'users', render: renderManage },
  { id: 'figure', parent: 'manage', render: renderFigure },
  { id: 'compare', parent: 'manage', render: renderCompare },
  { id: 'configure', icon: 'settings', render: renderConfigure },
  { id: 'about', parent: 'configure', render: renderAbout },
];

const navItems = () => AREAS.filter(a => !a.parent).map(a => h('m3e-nav-item', { href: `#/${a.id}`, 'data-area': a.id }, h('span', { slot: 'icon' }, icon(a.icon)), t(`area.${a.id}`)));

export function mountShell(root) {
  const title = h('h1', { slot: 'title', tabindex: '-1' });
  const main = h('main', { id: 'main', tabindex: '-1' });
  const theme = h('m3e-theme', { color: '#0075de', variant: 'fidelity', 'strong-focus': true },
    h('button', { class: 'skip', type: 'button', onclick: () => main.focus() }, t('app.skip')),
    h('div', { class: 'shell' },
      h('div', { class: 'rail' }, h('m3e-nav-rail', { 'aria-label': t('app.nav') }, navItems())),
      h('div', { class: 'content' }, h('m3e-app-bar', {}, title), main),
      h('div', { class: 'bar' }, h('m3e-nav-bar', { 'aria-label': t('app.nav') }, navItems()))));

  // „auto“ löst die App selbst auf: Solange ein Druckfenster offen ist, meldet Chrome „hell“, und m3e-theme würde umschalten
  const dark = matchMedia('(prefers-color-scheme: dark)'), printing = matchMedia('print');
  const paint = () => {
    if (printing.matches) return;
    const { scheme: wanted, contrast, levelColors } = getSettings(), scheme = wanted === 'auto' ? (dark.matches ? 'dark' : 'light') : wanted;
    Object.assign(theme, { scheme, contrast });
    theme.classList.toggle('colored', levelColors === 'shown');
    document.documentElement.style.colorScheme = scheme;
  };
  paint();
  on('settings', paint);
  dark.addEventListener('change', paint);
  on('notice', ({ key, message = t(key), action, run }) => {
    if (action) M3eSnackbar.open(message, t(action), true, { duration: 10_000, actionCallback: run, closeLabel: t('app.close') });
    else M3eSnackbar.open(message, true, { duration: 8000, closeLabel: t('app.close') });
  });

  let leave = null;
  async function show(focus) {
    const old = location.hash.match(/^#\/analyse(?:\/(.+))?$/);   // bis Version 0.6 ein eigener Bereich
    if (old) history.replaceState(null, '', old[1] ? `#/figure/${old[1]}/texts` : '#/manage');
    const [, id, param, tab] = location.hash.split('/'), area = AREAS.find(a => a.id === id) ?? AREAS[0], nav = area.parent ?? area.id;
    leave?.abort();
    const { signal } = leave = new AbortController();
    const setTitle = text => {
      if (signal.aborted) return;
      title.textContent = text;
      document.title = `${text} – ${t('app.name')}`;
    };
    setTitle(t(`area.${area.id}`));
    root.querySelectorAll('m3e-nav-item').forEach(i => { i.selected = i.dataset.area === nav; });
    main.replaceChildren();
    main.scrollTop = 0;
    if (focus) title.focus();
    try { await area.render(main, signal, { param, tab, setTitle }); } catch (error) {   // ein kaputter Bereich lässt die übrigen laufen
      if (signal.aborted) return;
      main.replaceChildren(h('p', { class: 'empty', role: 'alert' }, t(error.key ?? 'error.view')));
      report(error, error.key ?? 'error.view');
    }
  }
  root.replaceChildren(theme);
  root.removeAttribute('aria-busy');
  addEventListener('hashchange', () => show(true));
  return show(false);
}
