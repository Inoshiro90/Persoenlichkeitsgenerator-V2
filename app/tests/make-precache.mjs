// Schreibt Dateiliste und Version in sw.js. Aufruf: node tests/make-precache.mjs [--check]
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const files = ['icons', 'src', 'styles', 'vendor'].flatMap(dir => readdirSync(root + dir, { recursive: true }).map(f => `${dir}/${f.replaceAll('\\', '/')}`))
  .filter(f => statSync(root + f).isFile() && !/LICENSE|licenses\//.test(f));
files.push('index.html', 'manifest.webmanifest');
files.sort();
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(root + f));

const old = readFileSync(root + 'sw.js', 'utf8');
// Auch der Service Worker selbst zählt zur Version, seine erzeugte Liste nicht
const block = /\/\/ <precache>\n[^]*?\/\/ <\/precache>/;
hash.update(old.replace(block, ''));
const text = old.replace(block, `// <precache>\nconst VERSION = '${hash.digest('hex').slice(0, 12)}';\nconst FILES = ${JSON.stringify(['./', ...files], null, 2)};\n// </precache>`);
if (process.argv.includes('--check')) {
  if (text !== old) { console.error('sw.js ist veraltet: node tests/make-precache.mjs ausführen'); process.exit(1); }
} else writeFileSync(root + 'sw.js', text);
