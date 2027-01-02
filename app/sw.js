// Die Liste zwischen den Markierungen schreibt tests/make-precache.mjs. Nach jeder Änderung an App-Dateien ausführen.
// <precache>
const VERSION = '545ff6737ab5';
const FILES = [
  "./",
  "icons/apple-touch-icon.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon.svg",
  "index.html",
  "manifest.webmanifest",
  "src/application/characters.js",
  "src/application/collections.js",
  "src/application/document.js",
  "src/application/narrative.js",
  "src/application/presets.js",
  "src/application/transfer.js",
  "src/core/events.js",
  "src/core/log.js",
  "src/core/text.js",
  "src/domain/analysis.js",
  "src/domain/answers-behaviour.js",
  "src/domain/answers-belief.js",
  "src/domain/answers-love.js",
  "src/domain/answers-motive.js",
  "src/domain/answers-need.js",
  "src/domain/answers-self.js",
  "src/domain/answers-social.js",
  "src/domain/answers-stress.js",
  "src/domain/archetypes.js",
  "src/domain/clashes.js",
  "src/domain/engine.js",
  "src/domain/errors.js",
  "src/domain/excludes.js",
  "src/domain/method-1.js",
  "src/domain/method-2.js",
  "src/domain/methods.js",
  "src/domain/narrative.js",
  "src/domain/portrait.js",
  "src/domain/rules-1.js",
  "src/domain/rules-10.js",
  "src/domain/rules-11.js",
  "src/domain/rules-12.js",
  "src/domain/rules-13.js",
  "src/domain/rules-14.js",
  "src/domain/rules-15.js",
  "src/domain/rules-16.js",
  "src/domain/rules-17.js",
  "src/domain/rules-18.js",
  "src/domain/rules-19.js",
  "src/domain/rules-2.js",
  "src/domain/rules-20.js",
  "src/domain/rules-21.js",
  "src/domain/rules-22.js",
  "src/domain/rules-23.js",
  "src/domain/rules-24.js",
  "src/domain/rules-25.js",
  "src/domain/rules-26.js",
  "src/domain/rules-27.js",
  "src/domain/rules-28.js",
  "src/domain/rules-3.js",
  "src/domain/rules-4.js",
  "src/domain/rules-5.js",
  "src/domain/rules-6.js",
  "src/domain/rules-7.js",
  "src/domain/rules-8.js",
  "src/domain/rules-9.js",
  "src/domain/sections-2.js",
  "src/domain/sections.js",
  "src/domain/sentence-counts.js",
  "src/domain/shape.js",
  "src/domain/similar-2.js",
  "src/domain/similar.js",
  "src/domain/texts-1.js",
  "src/domain/texts-2.js",
  "src/domain/timeline.js",
  "src/infrastructure/db.js",
  "src/infrastructure/error-log.js",
  "src/infrastructure/files.js",
  "src/infrastructure/offline.js",
  "src/infrastructure/settings.js",
  "src/main.js",
  "src/texts/changes.js",
  "src/texts/de.js",
  "src/ui/charts.js",
  "src/ui/dom.js",
  "src/ui/icons.js",
  "src/ui/parts.js",
  "src/ui/shell.js",
  "src/ui/views/about.js",
  "src/ui/views/adjust.js",
  "src/ui/views/collections.js",
  "src/ui/views/compare.js",
  "src/ui/views/configure.js",
  "src/ui/views/create.js",
  "src/ui/views/figure.js",
  "src/ui/views/manage.js",
  "src/ui/views/notes.js",
  "src/ui/views/portrait.js",
  "src/ui/views/shape.js",
  "src/ui/views/texts.js",
  "src/ui/views/timeline.js",
  "src/ui/views/traits.js",
  "styles/app.css",
  "vendor/fonts/fonts.css",
  "vendor/fonts/inter-latin-400-normal.woff2",
  "vendor/fonts/inter-latin-500-normal.woff2",
  "vendor/fonts/inter-latin-700-normal.woff2",
  "vendor/fonts/inter-latin-ext-400-normal.woff2",
  "vendor/fonts/inter-latin-ext-500-normal.woff2",
  "vendor/fonts/inter-latin-ext-700-normal.woff2",
  "vendor/m3e-2.14.1/all.min.js"
];
// </precache>

const PREFIX = 'pg-app-';
const CACHE = PREFIX + VERSION;

self.addEventListener('install', e => {
  // „reload“ umgeht den HTTP-Cache, damit eine neue Version nicht aus alten Dateien besteht
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(request, { ignoreSearch: true })) ?? fetch(request);
  })());
});
