// Erzeugt die PNG-Symbole aus icons/icon.svg. Nur nach einer Änderung am Symbol nötig.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const dir = fileURLToPath(new URL('../icons/', import.meta.url));
const browser = await chromium.launch();
for (const [name, size] of [['icon-192', 192], ['icon-512', 512], ['apple-touch-icon', 180]]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:100vw}</style>${readFileSync(dir + 'icon.svg', 'utf8')}`);
  await page.screenshot({ path: `${dir}${name}.png` });
}
await browser.close();
