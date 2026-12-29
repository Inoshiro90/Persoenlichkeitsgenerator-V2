import { on } from '../../core/events.js';
import { t } from '../../core/text.js';
import { clearLog, readLog } from '../../infrastructure/error-log.js';
import { applyUpdate, installApp, offlineState } from '../../infrastructure/offline.js';
import { report } from '../../core/log.js';
import { CHANGES } from '../../texts/changes.js';
import { h } from '../dom.js';
import { card, choice } from '../parts.js';

function offline(box) {
  const { status, update, install } = offlineState();
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const safari = 'standalone' in navigator;   // gibt es nur in Safari
  box.replaceChildren(...[
    h('p', { role: 'status' }, t(`offline.${status}`)),
    update && h('m3e-button', { variant: 'filled', onclick: applyUpdate }, t('offline.update')),
    install && h('m3e-button', { variant: 'tonal', onclick: () => installApp().catch(report) }, t('offline.install')),
    !install && !installed && h('p', {}, t('offline.installHint')),
    !installed && safari && h('p', {}, t('offline.safari')),
  ].filter(Boolean));
}

async function log(box, signal) {
  const entries = await readLog();
  if (signal.aborted) return;
  box.replaceChildren(...(entries.length ? [
    h('p', {}, t('log.hint')),
    h('ul', { class: 'plain' }, entries.map(e => h('li', {},
      h('details', {}, h('summary', {}, `${new Date(e.at).toLocaleString('de')}: ${e.message}`), h('pre', { tabindex: '0' }, e.detail))))),
    h('m3e-button', { variant: 'outlined', onclick: () => clearLog().catch(e => report(e, e.key)) }, t('log.clear')),
  ] : [h('p', {}, t('log.empty'))]));
}

export async function renderConfigure(main, signal) {
  const offlineBox = h('div', { class: 'stack' }), logBox = h('div', { class: 'stack' });
  main.append(h('div', { class: 'cards' },
    card(t('look.title'), choice('scheme'), choice('contrast')),
    card(t('offline.title'), h('p', {}, t('version.current', CHANGES[0])), offlineBox, h('details', {}, h('summary', {}, t('version.news')),
      CHANGES.map(({ version, date, points }) => [h('h3', {}, t('version.current', { version, date })), h('ul', {}, points.map(p => h('li', {}, p)))]).flat())),
    card(t('about.title'), h('p', {}, t('about.lead')), h('a', { href: '#/about' }, t('about.link'))),
    card(t('log.title'), logBox)));
  offline(offlineBox);
  const stop = [on('offline', () => offline(offlineBox)), on('db:log', () => log(logBox, signal).catch(console.error))];
  signal.addEventListener('abort', () => stop.forEach(fn => fn()));
  // Ohne Datenbank bleiben Darstellung und Offline-Betrieb bedienbar
  await log(logBox, signal).catch(e => logBox.replaceChildren(h('p', { role: 'alert' }, t(e.key ?? 'error.db.unavailable'))));
}
