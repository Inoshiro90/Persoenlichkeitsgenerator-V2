// Prüft die echte App. Aufruf in tests/: npm test, andere Engine mit ENGINE=firefox oder ENGINE=webkit
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { audit, axeSource, base, dialog, engine, open, pick, press, root, stored, overrideSw, setOffline, tab, unfold } from './browser.mjs';

const heading = page => page.locator('h1');

test('Dateiliste des Service Workers ist aktuell', () => {
  execFileSync(process.execPath, [join(root, 'tests/make-precache.mjs'), '--check']);
});

test('Navigation: drei Bereiche, Adresse, Titel, Fokus und Zurück', async t => {
  const { page } = await open(t);
  assert.equal(await heading(page).textContent(), 'Erstellen');
  await page.locator('.rail').getByText('Verwalten').click();
  await page.getByText('Noch keine Figuren gespeichert.').waitFor();
  assert.match(page.url(), /#\/manage$/);
  assert.match(await page.title(), /^Verwalten/);
  assert.equal(await page.evaluate(() => document.activeElement.tagName), 'H1');
  await page.goBack();
  await page.waitForFunction(() => document.querySelector('h1').textContent === 'Erstellen');
  await page.reload();
  assert.equal(await page.locator('.rail m3e-nav-item[selected]').getAttribute('data-area'), 'create');
});

for (const [name, width, height, nav] of [['Smartphone', 360, 740, '.bar'], ['Smartphone quer', 740, 360, '.rail'], ['Tablet', 820, 1180, '.rail'], ['Desktop', 1280, 800, '.rail']]) {
  test(`${name}: passende Navigation, nichts ragt heraus, Barrierefreiheit hell und dunkel`, async t => {
    for (const colorScheme of ['light', 'dark']) {
      const { page } = await open(t, { path: '#/configure', viewport: { width, height }, colorScheme });
      await page.getByText('Keine Fehler aufgezeichnet.').waitFor();
      for (const s of ['.bar', '.rail']) assert.equal(await page.locator(s).isVisible(), s === nav, s);
      assert.ok(await page.evaluate(() => document.querySelector('main').scrollWidth <= document.querySelector('main').clientWidth && document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(await page.locator(`${nav} m3e-nav-item`).evaluateAll(items => items.map(i => i.getBoundingClientRect()).filter(r => r.left < 0 || r.right > innerWidth || r.bottom > innerHeight)), []);
      await page.waitForTimeout(500);   // Farbübergänge abwarten, sonst misst axe Zwischenwerte
      await page.evaluate(axeSource);
      const found = await page.evaluate(() => globalThis.axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }));
      assert.deepEqual(found.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target).join(' | ')}`), [], colorScheme);
      await page.evaluate(async () => (await import('./src/core/events.js')).emit('notice', { key: 'offline.updateReady', action: 'offline.update', run() {} }));
      await page.waitForTimeout(500);
      const [snack, limit] = [await page.locator('m3e-snackbar').boundingBox(), nav === '.bar' ? (await page.locator('.bar').boundingBox()).y : height];
      assert.ok(snack.x >= 0 && snack.x + snack.width <= width && snack.y + snack.height <= limit, `Meldung liegt frei: ${JSON.stringify(snack)}`);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${width}-${colorScheme}.png` });
    }
  });
}

test('Darstellung wirkt sofort und bleibt nach dem Neuladen', async t => {
  const { page } = await open(t, { path: '#/configure', colorScheme: 'light' });
  const background = () => page.evaluate(() => getComputedStyle(document.querySelector('m3e-theme')).backgroundColor);
  const light = await background();
  await page.getByText('Dunkel', { exact: true }).click();
  await page.waitForFunction(old => getComputedStyle(document.querySelector('m3e-theme')).backgroundColor !== old, light);
  await page.reload();
  await page.locator('m3e-button-segment[value=dark][checked]').waitFor();
  assert.notEqual(await background(), light);
});

test('Beschädigte Einstellungen fallen auf den Standard zurück', async t => {
  const { page } = await open(t, { init: () => localStorage.setItem('pg:settings', '{kaputt') });
  assert.equal(await page.evaluate(async () => (await import('./src/infrastructure/settings.js')).getSettings().scheme), 'auto');
});

test('Fehler: sichtbare Meldung, Eintrag im Protokoll, Protokoll leeren', async t => {
  const { page } = await open(t, { path: '#/configure', expectErrors: true });
  await page.getByText('Keine Fehler aufgezeichnet.').waitFor();
  await page.evaluate(() => { setTimeout(() => { throw new Error('Testfehler'); }); });
  await page.locator('m3e-snackbar').getByText('Unerwarteter Fehler').waitFor();
  await page.locator('summary').getByText('Unerwarteter Fehler').click();
  await page.locator('pre').getByText('Testfehler').waitFor();
  await page.reload();
  await page.locator('summary').getByText('Unerwarteter Fehler').waitFor();
  await page.getByText('Protokoll leeren').click();
  await page.getByText('Keine Fehler aufgezeichnet.').waitFor();
});

test('Meldungen werden auf dem Smartphone nicht abgeschnitten', async t => {
  const { page } = await open(t, { viewport: { width: 360, height: 740 } });
  assert.deepEqual(await page.evaluate(async () => {
    const texts = (await import('./src/texts/de.js')).default, { emit } = await import('./src/core/events.js'), cut = [];
    for (const key of ['offline.updateReady', 'offline.failed', 'figure.allLocked', 'figure.copied', 'manage.restored', 'import.done', 'figure.deleted', 'analyse.removed', ...Object.keys(texts).filter(k => k.startsWith('error.'))]) {
      emit('notice', { key, ...(key === 'offline.updateReady' && { action: 'offline.update', run() {} }) });
      let el;
      for (let i = 0; i < 100 && !el; i++) {
        await new Promise(r => setTimeout(r, 20));
        el = [...document.querySelectorAll('m3e-snackbar')].find(s => s.textContent === texts[key])?.shadowRoot.querySelector('.supporting-text');
      }
      if (!el || !el.clientHeight || el.scrollHeight > el.clientHeight + 1) cut.push(key);
    }
    return cut;
  }), []);
});

test('Ohne Datenbank läuft die Oberfläche weiter und sagt, was nicht geht', async t => {
  const { page } = await open(t, { path: '#/manage', expectErrors: true, init: () => { indexedDB.databases = () => Promise.reject(new Error('gesperrt')); } });
  await page.locator('main [role=alert]').getByText('Speicher des Browsers').waitFor();
  await page.locator('.rail').getByText('Einstellungen').click();
  await page.getByText('Farbschema').waitFor();
});

/** Führt `fn` mit dem Datenbankmodul in der Seite aus. */
const inDb = (page, fn) => page.evaluate(`(async () => { const { createDatabase } = await import('./src/infrastructure/db.js'); const { on } = await import('./src/core/events.js'); return (${fn})(createDatabase, on); })()`);

test('Schreiben gilt ganz oder gar nicht, gemeldet wird erst nach dem Commit', async t => {
  const { page } = await open(t);
  assert.deepEqual(await inDb(page, async (createDatabase, on) => {
    const db = createDatabase('t1'), events = [];
    on('db:characters', () => events.push('gemeldet'));
    await db.write('characters', tx => { tx.objectStore('characters').add({ id: 'a' }); });
    const failed = [];
    await db.write('characters', tx => { tx.objectStore('characters').add({ id: 'b' }); throw new Error('Abbruch'); }).catch(e => failed.push(e.message));
    await db.write(['characters', 'log'], tx => { tx.objectStore('log').add({}); tx.objectStore('characters').add({ id: 'a' }); }).catch(e => failed.push(e.name));
    return { ids: (await db.getAll('characters')).map(c => c.id), log: (await db.getAll('log')).length, events, failed };
  }), { ids: ['a'], log: 0, events: ['gemeldet'], failed: ['Abbruch', 'ConstraintError'] });
});

test('Migration: Sicherung vorher, bei Fehlern bleibt der alte Stand, neuere Daten werden nicht angefasst', async t => {
  const { page } = await open(t);
  assert.deepEqual(await inDb(page, async createDatabase => {
    const v1 = d => d.createObjectStore('characters', { keyPath: 'id' });
    const out = {}, first = createDatabase('t2', [v1]);
    await first.write('characters', tx => { tx.objectStore('characters').add({ id: 'a', name: 'Alt' }); });
    await first.close();
    out.failed = await createDatabase('t2', [v1, (d, tx) => { tx.objectStore('characters').clear(); throw new Error('kaputt'); }]).open().catch(e => e.key);
    const again = createDatabase('t2', [v1]);
    out.kept = await again.getAll('characters');
    await again.close();
    const second = createDatabase('t2', [v1, (d, tx) => { tx.objectStore('characters').clear(); d.createObjectStore('neu'); }]);
    out.migrated = await second.getAll('characters');
    await second.close();
    out.newer = await createDatabase('t2', [v1]).open().catch(e => e.key);
    const backup = await new Promise(r => { indexedDB.open('t2-backup').onsuccess = e => r(e.target.result); });
    out.backup = await new Promise(r => { backup.transaction('snapshots').objectStore('snapshots').getAll().onsuccess = e => r(e.target.result.at(-1)); });
    delete out.backup.at;
    return out;
  }), {
    failed: 'error.db.unavailable', kept: [{ id: 'a', name: 'Alt' }], migrated: [], newer: 'error.db.newer',
    backup: { version: 1, data: { characters: [['a', { id: 'a', name: 'Alt' }]] } },
  });
});

test('Installierbar, startet offline und lädt eine neue Version erst auf Wunsch', async t => {
  t.after(() => { overrideSw(null); setOffline(false); });
  const { page, context } = await open(t, { path: '#/configure' });
  await page.getByText('Die App startet auch ohne Internet.').waitFor();
  if (engine === 'chromium') {   // nur dort lässt sich die Installierbarkeit abfragen
    const cdp = await context.newCDPSession(page);
    // „in-incognito“ meldet Chromium in jedem Testprofil
    assert.deepEqual((await cdp.send('Page.getInstallabilityErrors')).installabilityErrors.map(e => e.errorId).filter(id => id !== 'in-incognito'), []);
  }
  setOffline(true);
  await page.reload();
  await page.getByText('Die App startet auch ohne Internet.').waitFor();
  assert.ok(await page.evaluate(() => document.fonts.load('400 16px Inter').then(f => f.length > 0)));
  setOffline(false);

  overrideSw((await readFile(join(root, 'sw.js'), 'utf8')).replace(/VERSION = '\w+'/, "VERSION = 'neu'"));
  await page.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update()));
  await page.locator('main').getByText('Laden', { exact: true }).waitFor();
  assert.ok(!(await page.evaluate(() => caches.keys())).every(k => k === 'pg-app-neu'));
  await Promise.all([page.waitForEvent('load'), page.locator('main').getByText('Laden', { exact: true }).click()]);
  await page.waitForFunction(async () => (await caches.keys()).join() === 'pg-app-neu');
});

test('Figur speichern und nach dem Neuladen gleich berechnen, vorhandene Würfel bleiben unberührt', async t => {
  const { page } = await open(t);
  const saved = await page.evaluate(async () => {
    const { generateCharacter, saveNewCharacter } = await import('./src/application/characters.js');
    const { currentMethod } = await import('./src/domain/methods.js');
    const figure = generateCharacter('Test', currentMethod.scopes.full);
    await saveNewCharacter(figure);
    const second = await saveNewCharacter({ ...generateCharacter('Andere', [1]), id: figure.id }).catch(e => e.name);
    return { figure, second };
  });
  assert.equal(saved.second, 'ConstraintError');
  await page.reload();
  const loaded = await page.evaluate(async id => {
    const { loadCharacter } = await import('./src/application/characters.js');
    return { ...await loadCharacter(id), missing: await loadCharacter('fehlt') === undefined };
  }, saved.figure.id);
  assert.deepEqual(loaded.character, saved.figure);
  assert.equal(loaded.calculated.length, 191);
  assert.ok(loaded.missing);
});

test('Eigene Auswahl, einzelner Würfel, Bereich, Verwerfen, Umbenennen, Textlänge', async t => {
  const { page } = await open(t);
  await page.getByText('Eigene Auswahl').click();
  await page.getByText('3 Bereiche · 40 Eigenschaften · 75 Würfel').last().waitFor();
  for (const name of ['das Temperament', 'die Motive', 'der Kommunikationsstil']) await page.getByRole('group').getByText(name).click();
  await page.getByText('Wähle mindestens einen Bereich.').waitFor();
  assert.ok(await page.locator('m3e-button[type=submit]').evaluate(b => b.disabled));
  await page.getByRole('group').getByText('die Ehre').click();
  await page.getByText('1 Bereich · 1 Eigenschaft · 9 Würfel').waitFor();
  await press(page, 'Figur würfeln');
  await tab(page, 'Eigenschaften');
  await page.getByText('1 Bereich · 1 Eigenschaft · 9 Würfel · 0 gesperrt').waitFor();
  const [first] = await stored(page);
  assert.match(first.name, /^Figur \d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
  assert.deepEqual([first.instruments, Object.keys(first.dice).length], [[40], 9]);

  await unfold(page, 'die Ehre');
  await page.locator('summary:visible').click();
  await press(page, 'Aufrichtigkeit, Platz 5 sperren');
  await page.getByText('9 Würfel · 1 gesperrt').waitFor();
  await press(page, 'Aufrichtigkeit, Platz 5 neu würfeln');
  await page.getByText('Hier sind alle Würfel gesperrt.').waitFor();
  for (const key of ['[data-key="roll KB1"]', 'm3e-button:has-text("Bereich neu würfeln")']) {   // eine Eigenschaft würfelt auch ihre geliehenen Würfel
    await page.locator(key).click();
    await dialog(page).getByText('Neu gewürfelt: 8 Würfel. Gesperrt geblieben: 1.').waitFor();
    await dialog(page).getByText('Verwerfen').click();
    await page.waitForFunction(() => !document.querySelector('m3e-dialog'));
  }
  assert.deepEqual((await stored(page))[0].dice, first.dice);
  await press(page, 'Bereich sperren');
  await page.getByText('9 Würfel · 9 gesperrt').waitFor();
  assert.ok(await page.locator('[data-key="lock KB1 H1.5"]').evaluate(b => b.disabled));
  await press(page, 'Bereich entsperren');
  await page.getByText('9 Würfel · 1 gesperrt').waitFor();

  const paragraphs = page.locator('.trait > p');
  const lines = await paragraphs.allTextContents();
  assert.ok(lines.length === 3 && /^[^„]+$/.test(lines[1]) && /^„.+“$/.test(lines[2]), `Adjektiv, mittlere Beschreibung, Zitat: ${lines}`);
  await page.getByText('Kurz', { exact: true }).click();
  await page.waitForFunction(() => document.querySelectorAll('.trait > p').length === 1);
  await pick(page, 'Mehr', 'Umbenennen');
  await page.getByLabel('Name', { exact: true }).fill('Ärger & Söhne <b>');
  await dialog(page).getByText('Speichern', { exact: true }).click();
  await page.waitForFunction(() => document.querySelector('h1').textContent === 'Ärger & Söhne <b>');
});

test('Datei: Hin- und Rückweg ohne Verlust, Vorschau, Kopie, Ersetzen, unbrauchbare Dateien', async t => {
  const { page } = await open(t);
  await page.getByLabel('Name (freiwillig)').fill('Mira');
  await press(page, 'Figur würfeln');
  await page.getByText('Zuletzt geändert').waitFor();
  const [original] = await stored(page);
  const saveAs = async label => { const [file] = await Promise.all([page.waitForEvent('download'), pick(page, 'Exportieren', label)]); return file; };
  const saved = await saveAs('Sicherung (.json)');
  assert.match(saved.suggestedFilename(), /^Mira-\d{4}-\d\d-\d\d\.json$/);
  const text = await readFile(await saved.path(), 'utf8');

  const txt = await saveAs('Text (.txt)'), md = await saveAs('Markdown (.md)');
  assert.match(txt.suggestedFilename() + md.suggestedFilename(), /^Mira-[\d-]+\.txtMira-[\d-]+\.md$/);
  const plain = await readFile(await txt.path(), 'utf8');
  const [traits, narrative] = plain.split('\n\nErzähltexte\n\n');
  assert.equal(traits.match(/^- /gm).length, 40);
  assert.match(narrative, /^- .+ \((Passt sehr gut|Passt gut|Idee) · automatisch\)$/m);
  assert.ok(plain.startsWith('Mira\n\n') && plain.includes('\n\nDas Temperament\n\n- Aufrichtigkeit: '));
  assert.match(await readFile(await md.path(), 'utf8'), /^# Mira\n[^]*\n## Das Temperament\n\n- \*\*Aufrichtigkeit\*\*: /);
  const readable = engine === 'chromium';   // nur dort darf ein Test die Zwischenablage lesen
  if (readable) await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await pick(page, 'Exportieren', 'Text kopieren');
  await page.locator('m3e-snackbar').getByText('Text kopiert.').waitFor();
  if (readable) assert.equal(await page.evaluate(() => navigator.clipboard.readText()), plain);

  await pick(page, 'Mehr', 'Löschen');
  await page.getByText('Noch keine Figuren gespeichert.').waitFor();
  await page.locator('m3e-snackbar').getByText('Rückgängig').click();
  await page.locator('m3e-list-action').getByText('Mira').waitFor();
  assert.deepEqual(await stored(page), [original]);

  const choose = async body => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), press(page, 'Datei einlesen')]);
    await chooser.setFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(body) });
  };
  const gone = () => page.waitForFunction(() => !document.querySelector('m3e-dialog'));
  await choose(text);
  await dialog(page).getByText('Schon vorhanden und gleich: Mira').waitFor();
  await dialog(page).getByText('Schließen').click();
  await gone();

  const data = JSON.parse(text), broken = structuredClone(original);
  Object.assign(broken, { id: 'kaputt', name: 'Kaputt' });
  broken.results.H1.sum++;
  data.characters = [{ ...original, name: 'Mira neu' }, broken, { ...original, id: 'neu', name: 'Neu' }];
  for (const [replace, names] of [[false, ['Mira', 'Mira neu (Kopie)', 'Neu']], [true, ['Mira neu', 'Mira neu (Kopie)', 'Neu']]]) {
    await choose(JSON.stringify(data));
    await dialog(page).getByText(/^Mira neu: hier geändert .+, in der Datei /).waitFor();
    await dialog(page).getByText('Ausgelassen: Kaputt. Die Daten dieser Figur sind beschädigt.').waitFor();
    if (replace) await dialog(page).getByText('Vorhandene ersetzen.').click();
    await dialog(page).getByText('Übernehmen', { exact: true }).click();
    await gone();
    assert.deepEqual((await stored(page)).map(c => c.name).sort(), names);
  }
  await page.locator('summary').getByText(/^Stände anzeigen/).click();
  await page.locator('main').getByText('vor dem Einlesen einer Datei').waitFor();
  for (const [body, message] of [['{', 'beschädigt oder keine Sicherung'], ['{}', 'nicht aus dieser App'], [JSON.stringify({ ...data, formatVersion: 6 }), 'neuere Version der App']]) {
    await choose(body);
    await page.locator('m3e-snackbar').getByText(message).waitFor();
  }

  await page.evaluate(async () => (await import('./src/infrastructure/db.js')).db.write('characters', tx => { tx.objectStore('characters').clear(); }));
  await page.getByText('Noch keine Figuren gespeichert.').waitFor();
  await choose(text);
  await dialog(page).getByText('Neu: Mira').waitFor();
  await dialog(page).getByText('Übernehmen', { exact: true }).click();
  await page.locator('m3e-list-action').getByText('Mira').waitFor();
  assert.deepEqual(await stored(page), [original]);
});

test('Zwei Tabs überschreiben sich nicht, beschädigte und fehlende Figuren bleiben bedienbar', async t => {
  const { page } = await open(t, { expectErrors: true });
  await press(page, 'Figur würfeln');
  await page.getByText('Zuletzt geändert').waitFor();
  assert.deepEqual(await page.evaluate(async () => {
    const c = await import('./src/application/characters.js'), [base] = await c.listCharacters();
    await c.renameCharacter(base, 'Anderer Tab');
    const errors = [];
    for (const run of [() => c.applyReroll(base, c.rerollCharacter(base, ['H1.1'])), () => c.deleteCharacter(base)]) await run().catch(e => errors.push(e.key));
    return [errors, (await c.listCharacters())[0].name, (await c.listBackups()).total];
  }), [['error.character.changed', 'error.character.changed'], 'Anderer Tab', 0]);
  await page.reload();
  await tab(page, 'Eigenschaften');
  const renamed = p => p.waitForFunction(() => document.querySelector('h1').textContent === 'Zweiter Tab');
  const second = await page.context().newPage();
  await second.goto(page.url());
  await second.locator('m3e-expansion-panel').first().waitFor();
  await page.getByText('Zuletzt geändert').waitFor();
  await second.evaluate(async () => { const c = await import('./src/application/characters.js'); await c.renameCharacter((await c.listCharacters())[0], 'Zweiter Tab'); });
  await unfold(page, 'Das Temperament');
  await press(page, 'Bereich sperren');
  await page.locator('m3e-snackbar').getByText('in einem anderen Tab geändert').waitFor();
  await renamed(page);
  await page.getByText('75 Würfel · 0 gesperrt').waitFor();
  await second.close();
  await page.evaluate(async () => {
    const { db } = await import('./src/infrastructure/db.js'), [c] = await db.getAll('characters');
    c.dice['H1.1'] = c.dice['H1.1'] % 6 + 1;
    await db.write('characters', tx => { tx.objectStore('characters').put(c); });
  });
  await page.reload();
  await page.locator('main [role=alert]').getByText('beschädigt').waitFor();
  await press(page, 'Löschen');
  await page.getByText('Noch keine Figuren gespeichert.').waitFor();
  await page.goto(base + '#/figure/fehlt');
  await page.getByText('Diese Figur gibt es auf diesem Gerät nicht.').waitFor();
});

test('Stand aus Phase 2 wird übernommen, die Sicherung davor lässt sich zurückspielen', async t => {
  const { page } = await open(t);
  await page.evaluate(async () => {
    const { db, createDatabase } = await import('./src/infrastructure/db.js'), { generateCharacter } = await import('./src/application/characters.js');
    const { changedAt, locks, narrative, ...old } = generateCharacter('Alt', [40]), createdAt = new Date(2026, 11, 27, 21, 4, 5).getTime();
    await db.close();
    await new Promise((r, reject) => { const q = indexedDB.deleteDatabase('persoenlichkeitsgenerator'); q.onsuccess = r; q.onerror = q.onblocked = reject; });
    const v1 = createDatabase('persoenlichkeitsgenerator', [d => { d.createObjectStore('characters', { keyPath: 'id' }); d.createObjectStore('log', { autoIncrement: true }); }]);
    await v1.write('characters', tx => { for (const [i, name] of ['Alt', 'Figur ohne Namen', 'Figur ohne Namen'].entries()) tx.objectStore('characters').add({ ...old, id: `${old.id}${i}`, name, createdAt });
    });
    await v1.close();
  });
  await page.goto(base + '#/manage');
  await page.locator('m3e-list-action').getByText('Alt').waitFor();
  assert.deepEqual((await stored(page)).map(c => c.name).sort(), ['Alt', 'Figur 2026-12-27 21:04:05', 'Figur 2026-12-27 21:04:05-2']);
  await page.locator('m3e-list-action').getByText('Alt').click();
  await tab(page, 'Eigenschaften');
  await page.getByText('9 Würfel · 0 gesperrt').waitFor();
  await pick(page, 'Mehr', 'Löschen');
  await page.locator('summary').getByText(/^Stände anzeigen/).click();
  await page.locator('main').getByRole('button', { name: /^Sicherung vor einer Aktualisierung/ }).click();
  await dialog(page).getByText('Neu: Alt').waitFor();
  assert.equal(await dialog(page).getByText(/^Figur ohne Namen: hier geändert/).count(), 2);
  await dialog(page).getByText('Übernehmen', { exact: true }).click();
  await page.locator('m3e-list-action').getByText('Alt').waitFor();
});

test('Automatische Namen: mehrere Figuren in einer Sekunde bekommen -2 und -3', async t => {
  const { page } = await open(t);
  assert.deepEqual(await page.evaluate(async () => {
    const c = await import('./src/application/characters.js'), createdAt = new Date(2026, 11, 27, 21, 4, 5).getTime();
    await Promise.all([1, 2, 3].map(() => c.saveNewCharacter({ ...c.generateCharacter('', [40]), createdAt })));
    return (await c.listCharacters()).map(f => f.name).sort();
  }), ['Figur 2026-12-27 21:04:05', 'Figur 2026-12-27 21:04:05-2', 'Figur 2026-12-27 21:04:05-3']);
});

test('Version und Änderungen stehen in den Einstellungen', async t => {
  const { page } = await open(t, { path: '#/configure' });
  await page.getByText(/^Version \d+\.\d+\.\d+ vom \d\d\.\d\d\.\d{4}$/).first().waitFor();
  await page.locator('summary').getByText('Was ist neu').click();
  await page.locator('main li').first().waitFor();
  await audit(page, 'was-ist-neu');
});

test('Nur mit der Tastatur: Figur würfeln, Bereich öffnen, sperren, neu würfeln, Vorschau verwerfen', async t => {
  const { page } = await open(t);
  /** Geht mit Tab weiter, bis das Element mit diesem Namen den Fokus hat, und prüft, dass er zu sehen ist. */
  const reach = async label => {
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press('Tab');
      const at = await page.evaluate(() => {
        let el = document.activeElement;
        while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
        const host = document.activeElement;
        return host.getAttribute('aria-label') ?? host.textContent.trim();
      });
      if (!at.startsWith(label)) continue;
      return page.waitForFunction(() => { const box = document.activeElement.getBoundingClientRect(); return box.bottom > 0 && box.top < innerHeight; });   // WebKit blättert erst kurz nach dem Fokus dorthin
    }
    assert.fail(`${label} ist mit Tab nicht erreichbar`);
  };
  await reach('Schnell');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  await reach('Figur würfeln');
  await page.keyboard.press('Enter');
  await reach('Kurzporträt');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await page.getByText('75 Würfel · 0 gesperrt').waitFor();
  const [{ dice }] = await stored(page);
  await reach('Das Temperament');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Bereich sperren' }).waitFor();
  await page.waitForTimeout(500);   // bis der Bereich aufgeklappt ist, überspringt Tab seinen Inhalt
  await reach('Bereich sperren');
  await page.keyboard.press('Enter');
  await page.getByText(/75 Würfel · [1-9]\d* gesperrt/).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), 'Bereich entsperren');
  await page.goto(page.url().replace(/#.*/, '#/create'));
  await page.goBack();
  await page.getByText(/75 Würfel · [1-9]\d* gesperrt/).waitFor();
  await reach('Neu würfeln');
  await page.keyboard.press('Enter');
  await dialog(page).getByText('Verwerfen').waitFor();
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('m3e-dialog'));
  assert.deepEqual((await stored(page))[0].dice, dice);
});
