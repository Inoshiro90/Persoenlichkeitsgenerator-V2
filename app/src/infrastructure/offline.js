// Service Worker, Aktualisierung und Installation. Eine neue Version wird erst auf Wunsch geladen.
import { emit } from '../core/events.js';
import { report } from '../core/log.js';

const state = { status: 'preparing', update: false, install: false };
let waiting = null, installEvent = null, reloading = false;

export const offlineState = () => ({ ...state });
function set(change) { Object.assign(state, change); emit('offline', offlineState()); }

export function applyUpdate() {
  reloading = true;
  waiting?.postMessage('skipWaiting');
}

export async function installApp() {
  const event = installEvent;
  installEvent = null;
  set({ install: false });
  await event?.prompt();
}

function watch(registration) {
  const check = () => {
    if (!registration.waiting || !navigator.serviceWorker.controller) return;   // ohne Controller ist es die erste Installation
    waiting = registration.waiting;
    set({ update: true });
    emit('notice', { key: 'offline.updateReady', action: 'offline.update', run: applyUpdate });
  };
  check();
  registration.addEventListener('updatefound', () => {
    const worker = registration.installing;
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed') check();
      if (worker.state === 'redundant' && !navigator.serviceWorker.controller) set({ status: 'failed' });
    });
  });
}

export async function startOffline() {
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; set({ install: true }); });
  addEventListener('appinstalled', () => { installEvent = null; set({ install: false }); });
  const sw = navigator.serviceWorker;
  if (!sw) return set({ status: 'unsupported' });   // auch ohne https
  sw.addEventListener('controllerchange', () => { if (reloading) location.reload(); });
  sw.ready.then(() => set({ status: 'ready' }));
  try { watch(await sw.register('sw.js')); } catch (error) { set({ status: 'failed' }); report(error, 'offline.failed'); }
}
