// Server, Browser und Handgriffe für die Tests der ganzen App.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { after, before } from 'node:test';
import { fileURLToPath } from 'node:url';
import playwright from 'playwright';

export const root = fileURLToPath(new URL('..', import.meta.url));
export const axeSource = await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
/** Browser-Engine: chromium, firefox oder webkit. */
export const engine = process.env.ENGINE ?? 'chromium';
export let base;
let browser, server, swOverride = null;
/** Liefert statt der echten Datei diesen Service Worker aus. */
export const overrideSw = text => { swOverride = text; };
let offline = false;
/** Trennt jede Verbindung. Die Offline-Schaltung von Playwright bricht in WebKit auch den Service Worker ab. */
export const setOffline = value => { offline = value; };

before(async () => {
  // Unterordner wie bei GitHub Pages, damit absolute Pfade auffallen
  server = createServer(async (req, res) => {
    if (offline) return req.socket.destroy();
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const rel = normalize(path.replace(/^\/app\//, '')).replace(/^\/|^\.$|^\.\/$/, '') || 'index.html';
    try {
      if (!path.startsWith('/app/') || rel.startsWith('..')) throw new Error('außerhalb');
      const body = rel === 'sw.js' && swOverride ? swOverride : await readFile(join(root, rel));
      res.writeHead(200, { 'Content-Type': MIME[extname(rel)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/app/`;
  browser = await playwright[engine].launch();
});
after(async () => { await browser?.close(); server?.close(); });

/** Frisches Profil. Jeder Seitenfehler und jede fremde Anfrage lässt den Test scheitern. */
export async function open(t, { path = '', init, expectErrors = false, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'de', ...options });
  const problems = [];
  context.on('request', r => { if (!r.url().startsWith(base)) problems.push(`fremde Anfrage ${r.url()}`); });
  // Firefox meldet Fehlerobjekte sonst nur als „JSHandle@object“
  await context.addInitScript(() => { const log = console.error; console.error = (...args) => log(args.map(a => a instanceof Error || a instanceof DOMException ? `${a}\n${a.stack}` : a).join(' ')); });
  if (init) await context.addInitScript(init);
  context.setDefaultTimeout(8000);
  const page = await context.newPage();
  page.on('pageerror', e => problems.push(e.message));
  page.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
  t.after(async () => { await context.close(); if (!expectErrors) assert.deepEqual(problems, []); });
  await page.goto(base + path);
  await page.locator('#app:not([aria-busy])').waitFor();
  return { page, context, problems };
}

/** Prüft Überlauf und Barrierefreiheit der ganzen Seite. */
export async function audit(page, where) {
  await page.waitForTimeout(500);
  assert.ok(await page.evaluate(() => document.querySelector('main').scrollWidth <= document.querySelector('main').clientWidth && document.documentElement.scrollWidth <= innerWidth), `${where}: ragt heraus`);
  await page.evaluate(axeSource);
  const found = await page.evaluate(() => globalThis.axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }));
  assert.deepEqual(found.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target).join(' | ')}`), [], where);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${where}.png` });
}
export const stored = page => page.evaluate(async () => (await import('./src/application/characters.js')).listCharacters());
export const press = (page, name) => page.locator('main').getByRole('button', { name, exact: true }).click();
/** Klappt einen Bereich auf und wartet das Ende der Bewegung ab. Vorher trifft ein Klick unter Last daneben, weil der Knopf noch wandert. */
export async function unfold(page, name) {
  const area = page.locator('.area:visible').getByText(name), panel = page.locator('m3e-expansion-panel:visible').filter({ has: page.locator('.area').getByText(name) });
  await panel.evaluate(p => p.addEventListener('opened', () => p.setAttribute('data-ready', ''), { once: true }));
  await area.click();
  await panel.and(page.locator('[data-ready]')).waitFor();
}
/** Wechselt den Reiter der Figurenseite. */
export const tab = (page, name) => page.locator('m3e-tab').getByText(name, { exact: true }).click();
/** Wählt einen Eintrag aus einem Menü der Figurenseite. */
export const pick = async (page, menu, item) => { await press(page, menu); await page.locator('m3e-menu-item').getByText(item, { exact: true }).click(); };
export const dialog = page => page.locator('m3e-dialog[open]');
