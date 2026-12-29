// Phase A: Kein früherer Stand geht verloren, keine Beschreibung ändert sich von selbst. Ganze Abläufe.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { audit, base, dialog, open, pick, press, stored, tab } from './browser.mjs';

test('150 ersetzte Figuren hinterlassen 150 wiederherstellbare Stände', async t => {
  const { page } = await open(t);
  assert.deepEqual(await page.evaluate(async () => {
    const c = await import('./src/application/characters.js'), { applyImport, planImport } = await import('./src/application/transfer.js');
    const old = Array.from({ length: 150 }, (_, i) => c.generateCharacter(`Alt ${i}`, [40]));
    await c.putCharacters(old, 'import');
    await applyImport(await planImport(old.map(f => ({ ...f, name: f.name.replace('Alt', 'Neu') }))), true, '');
    const { states } = await c.listBackups();
    for (const state of states) await c.restoreBackup(state);
    return [states.length, new Set(states.map(s => s.character.id)).size, (await c.listCharacters()).filter(f => f.name.startsWith('Alt')).length];
  }), [150, 150, 150]);
});

test('Eine gelöschte Figur übersteht 100-maliges Neuwürfeln einer anderen, je Figur bleiben 20 Stände', async t => {
  const { page } = await open(t);
  assert.deepEqual(await page.evaluate(async () => {
    const c = await import('./src/application/characters.js');
    const roll = async (id, times) => { for (let i = 0; i < times; i++) { const { character } = await c.loadCharacter(id); await c.applyReroll(character, c.rerollCharacter(character, Object.keys(character.dice))); } };
    const [gone, other] = [c.generateCharacter('Gelöscht', [40]), c.generateCharacter('Andere', [40])];
    for (const f of [gone, other]) await c.saveNewCharacter(f);
    await roll(gone.id, 25);
    const last = (await c.loadCharacter(gone.id)).character;
    await c.deleteCharacter(last);
    await roll(other.id, 100);
    const { trash, states, total } = await c.listBackups(), of = id => states.filter(s => s.character.id === id).length;
    const out = [trash.map(s => s.character.name), of(gone.id), of(other.id), total];
    await c.restoreBackup(trash[0]);
    const back = (await c.loadCharacter(gone.id)).character;
    return [...out, JSON.stringify(back) === JSON.stringify(last), (await c.listBackups()).trash.length];
  }), [['Gelöscht'], 20, 20, 40, true, 0]);
});

for (const from of [1, 2, 3, 4]) test(`Migration von Version ${from} auf 5 hält die gezeigten Sätze fest, auch in früheren Ständen`, async t => {
  const version = from < 4 ? 1 : 2, read = async name => JSON.parse(await readFile(new URL(name, import.meta.url), 'utf8'));
  const figures = await read(`reference-${version}.json`), expected = (await read('sentences-before.json'))[version];
  const { page } = await open(t, { expectErrors: true });
  const out = await page.evaluate(async ({ from, version, figures }) => {
    const { createDatabase, db } = await import('./src/infrastructure/db.js'), { getMethod } = await import('./src/domain/methods.js'), c = await import('./src/application/characters.js');
    const { documentText } = await import('./src/application/document.js'), { getSettings } = await import('./src/infrastructure/settings.js');
    const old = figures.map(({ dice, results }, i) => ({
      id: `f${i}`, name: `Figur ${i}`, createdAt: 1000 + i, methodVersion: version, instruments: getMethod(version).instruments.map(a => a.id), dice,
      results: Object.fromEntries(Object.entries(results).map(([id, [, sum, level]]) => [id, { sum, level }])),
      ...(from > 1 && { locks: ['H1'], changedAt: 2000 + i }), ...(from > 3 && { narrative: { version, edits: {}, own: [], log: [] } }),
    }));
    const broken = { ...old[0], id: 'kaputt', dice: { ...old[0].dice, 'H1.1': 9 } };
    await db.close();
    await new Promise((r, reject) => { const q = indexedDB.deleteDatabase('persoenlichkeitsgenerator'); q.onsuccess = r; q.onerror = q.onblocked = reject; });
    const stores = d => { d.createObjectStore('characters', { keyPath: 'id' }); d.createObjectStore('log', { autoIncrement: true }); if (from > 1) d.createObjectStore('backups', { autoIncrement: true }); };
    const before = createDatabase('persoenlichkeitsgenerator', [stores, ...Array(from - 1).fill(() => {})]);
    await before.write(from > 1 ? ['characters', 'backups'] : ['characters'], tx => {
      for (const f of [...old, broken]) tx.objectStore('characters').add(f);
      if (from > 1) for (const f of old) tx.objectStore('backups').add({ at: 1, reason: 'reroll', character: f });
    });
    await before.close();
    const after = await db.getAll('characters'), of = f => f.sentences && Object.values(f.sentences);
    const checked = [];
    for (const f of old) checked.push(documentText(await c.loadCharacter(f.id), getSettings(), false).length > 10_000);
    return {
      version: (await db.open()).version, figures: old.map(f => of(after.find(a => a.id === f.id))), broken: of(after.find(a => a.id === 'kaputt')) ?? null,
      states: from > 1 ? (await c.listBackups()).states.toReversed().map(s => of(s.character)) : null, same: after.every(a => JSON.stringify(a.dice) === JSON.stringify([...old, broken].find(f => f.id === a.id).dice)), checked: checked.every(Boolean),
      damaged: await c.loadCharacter('kaputt').catch(e => e.key),
    };
  }, { from, version, figures });
  assert.deepEqual(out, { version: 5, figures: expected, broken: null, states: from > 1 ? expected : null, same: true, checked: true, damaged: 'error.character.damaged' });
});

test('Vor Migrationen bleiben die letzten drei Kopien', async t => {
  const { page } = await open(t);
  assert.deepEqual(await page.evaluate(async () => {
    const { createDatabase, readMigrationBackups } = await import('./src/infrastructure/db.js'), steps = [d => d.createObjectStore('characters', { keyPath: 'id' })];
    for (let i = 0; i < 6; i++) { const db = createDatabase('t3', steps); await db.open(); await db.close(); steps.push(() => {}); }
    return (await readMigrationBackups('t3')).map(b => b.version);
  }), [5, 4, 3]);
});

test('Voller Speicher: der alte Stand bleibt, die Meldung nennt den Ausweg', async t => {
  const { page } = await open(t, { expectErrors: true });
  await press(page, 'Figur würfeln');
  await page.getByText('Zuletzt geändert').waitFor();
  const before = await stored(page);
  for (const late of [false, true]) {
    const key = await page.evaluate(async late => {
      const c = await import('./src/application/characters.js'), [base] = await c.listCharacters(), put = IDBObjectStore.prototype.put, full = () => new DOMException('voll', 'QuotaExceededError');
      IDBObjectStore.prototype.put = function (...args) {
        if (!late) throw full();
        Object.defineProperty(this.transaction, 'error', { get: full });   // der Browser bricht erst beim Abschließen ab
        const request = put.apply(this, args);
        this.transaction.abort();
        return request;
      };
      try { await c.applyReroll(base, c.rerollCharacter(base, Object.keys(base.dice))); } catch (error) { return error.key; } finally { IDBObjectStore.prototype.put = put; }
    }, late);
    assert.equal(key, 'error.db.full');
    assert.deepEqual(await stored(page), before);
    assert.equal(await page.evaluate(async () => (await (await import('./src/application/characters.js')).listBackups()).total), 0);
  }
});

for (const [device, width, height, colorScheme] of [['smartphone', 360, 740, 'dark'], ['desktop', 1280, 800, 'light']]) {
  test(`Papierkorb, Sicherungshinweis und anderer Satz auf ${device}`, async t => {
    const { page } = await open(t, { viewport: { width, height }, colorScheme });
    await page.getByLabel('Name (freiwillig)').fill('Mira');
    await press(page, 'Figur würfeln');
    await tab(page, 'Eigenschaften');
    await page.locator('m3e-expansion-panel').getByText('das Temperament').click();
    const [before] = await stored(page), text = () => page.locator('.trait').first().locator('p').nth(1).textContent(), old = await text();
    await press(page, 'Anderer Satz zu Aufrichtigkeit');
    const radios = dialog(page).locator('m3e-radio');
    assert.equal(await radios.count(), 4);
    await audit(page, `${device}-satz`);
    const other = (before.sentences.H1 + 1) % 4;
    await dialog(page).locator('.option').nth(other).click();
    await dialog(page).getByText('Übernehmen', { exact: true }).click();
    await page.waitForFunction(old => document.querySelectorAll('.trait p')[1].textContent !== old, old);
    const [after] = await stored(page);
    assert.deepEqual(after, { ...before, changedAt: after.changedAt, sentences: { ...before.sentences, H1: other } });
    const chosen = await text();
    await page.reload();
    await page.locator('m3e-expansion-panel').getByText('das Temperament').click();
    assert.equal(await text(), chosen);
    // Nur die lange Beschreibung hängt am Kernsatz, sonst gibt es nichts zu wählen
    for (const length of ['Mittel', 'Kurz']) {
      await page.getByText(length, { exact: true }).click();
      await page.waitForFunction(() => !document.querySelector('[data-key^="sentence"]'));
      await page.getByText('Lang', { exact: true }).click();
      await page.waitForFunction(() => document.querySelector('[data-key^="sentence"]'));
    }

    await page.goto(base + '#/manage');
    await page.getByText('Noch nie als Datei gesichert. 1 Figur ist neu oder geändert und noch nicht gesichert.').waitFor();
    await page.getByText(/^Der Browser .+ App und Daten belegen [\d.,]+ MB\.$/).waitFor();
    await Promise.all([page.waitForEvent('download'), press(page, 'Alle Figuren sichern')]);
    await page.getByText(/^Zuletzt als Datei gesichert: .+\. Seitdem hat sich nichts geändert\.$/).waitFor();
    await page.evaluate(async () => { const c = await import('./src/application/characters.js'); await c.renameCharacter((await c.listCharacters())[0], 'Mira zwei'); });
    await page.getByText(/^Zuletzt als Datei gesichert: .+ 1 Figur ist neu oder geändert/).waitFor();

    await page.getByText('Der Papierkorb ist leer.').waitFor();
    await page.locator('m3e-list-action').click();
    await pick(page, 'Mehr', 'Löschen');
    await page.locator('summary').getByText('Gelöschte Figuren anzeigen (1)').click();
    await page.getByText('Noch keine früheren Stände.').waitFor();
    await audit(page, `${device}-papierkorb`);
    await page.locator('main').getByRole('button', { name: /^Mira zwei vom .+ wiederherstellen$/ }).click();
    await page.getByText('Der Papierkorb ist leer.').waitFor();
    assert.equal((await stored(page))[0].name, 'Mira zwei');
    await page.locator('summary').getByText('Stände anzeigen (1)').waitFor();   // der gelöschte Stand zählt jetzt als früherer

    await page.locator('m3e-list-action').click();
    await pick(page, 'Mehr', 'Löschen');
    await press(page, 'Papierkorb leeren');
    await dialog(page).getByText('1 Figur und ihre früheren Stände werden endgültig gelöscht.').waitFor();
    await dialog(page).getByText('Abbrechen').click();
    await page.waitForFunction(() => !document.querySelector('m3e-dialog'));
    await page.locator('summary').getByText('Gelöschte Figuren anzeigen (1)').waitFor();
    await press(page, 'Papierkorb leeren');
    await dialog(page).getByText('Papierkorb leeren', { exact: true }).click();
    await page.getByText('Der Papierkorb ist leer.').waitFor();
    await page.getByText('Noch keine früheren Stände.').waitFor();
  });
}

test('Viele Stände erscheinen in Schritten von 50, Leeren verschont Wiederhergestelltes', async t => {
  const { page } = await open(t);
  await page.evaluate(async () => {
    const c = await import('./src/application/characters.js'), all = Array.from({ length: 60 }, (_, i) => c.generateCharacter(`F${i}`, [40]));
    await c.putCharacters(all, 'import');
    await c.putCharacters(all, 'import');
    for (const f of (await c.listCharacters()).slice(0, 2)) await c.deleteCharacter(f);
    const { trash } = await c.listBackups();
    await c.restoreBackup(trash[0]);
    await c.emptyTrash(trash.map(s => s.character.id));
  });
  await page.goto(base + '#/manage');
  await page.getByText('Der Papierkorb ist leer.').waitFor();
  await page.locator('summary').getByText('Stände anzeigen (60)').click();   // 59 ersetzte, dazu der gelöschte und wiederhergestellte
  await page.waitForFunction(() => document.querySelectorAll('.row').length === 50);
  await press(page, 'Ältere zeigen (10)');
  await page.waitForFunction(() => document.querySelectorAll('.row').length === 60);
});
