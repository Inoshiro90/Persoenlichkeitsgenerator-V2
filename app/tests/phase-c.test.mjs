// Phase C: eine Seite je Figur mit Kurzporträt, Notizen, Spielkarte, neuen Erzählregeln und Suche. Ganze Abläufe.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { audit, base, dialog, engine, open, press, stored, tab, unfold } from './browser.mjs';

/** Speichert eine Figur mit den Würfeln der ersten Referenzfigur und öffnet sie. */
async function mira(page, changes = {}) {
  const { dice } = JSON.parse(await readFile(new URL('reference-2.json', import.meta.url), 'utf8'))[0];
  const id = await page.evaluate(async ({ dice, changes }) => {
    const { generateCharacter, saveNewCharacter } = await import('./src/application/characters.js'), { currentMethod } = await import('./src/domain/methods.js');
    const values = currentMethod.fields.map(f => dice[f]), figure = { ...generateCharacter('Mira', currentMethod.scopes.full, () => values.shift()), ...changes };
    await saveNewCharacter(figure);
    return figure.id;
  }, { dice, changes });
  await page.goto(`${base}#/figure/${id}`);
  await page.locator('m3e-tab').first().waitFor();
  return id;
}
const saved = (page, check, value) => page.waitForFunction(async ({ check, value }) => {
  const [c] = await (await import('./src/application/characters.js')).listCharacters();
  return JSON.stringify(c[check]) === JSON.stringify(value);
}, { check, value });

for (const [device, width, height, colorScheme] of [['smartphone', 390, 844, 'dark'], ['desktop', 1280, 800, 'light']]) {
  test(`Kurzporträt und Notizen auf ${device}: höchstens zwei Bildschirme, austauschen, von selbst speichern, Würfel bleiben`, async t => {
    const { page } = await open(t, { viewport: { width, height }, colorScheme });
    await mira(page);
    const [before] = await stored(page), items = page.locator('.portrait > li');
    await items.nth(9).waitFor();
    const pages = await page.evaluate(() => { const main = document.querySelector('main'); return main.scrollHeight / main.clientHeight; });
    assert.ok(pages <= 2, `${pages} Bildschirme`);
    const old = await items.allTextContents();
    await page.reload();
    await items.nth(9).waitFor();
    assert.deepEqual(await items.allTextContents(), old, 'gleiche Figur, gleiches Kurzporträt');

    await items.nth(1).locator('m3e-icon-button').click();
    await audit(page, `${device}-austauschen`);
    await dialog(page).locator('select').selectOption('KB1');
    await dialog(page).getByText('Übernehmen', { exact: true }).click();
    await saved(page, 'pins', { 1: 'KB1' });
    await page.waitForFunction(() => !document.querySelector('m3e-dialog'));
    await items.nth(5).locator('m3e-icon-button').click();
    await dialog(page).locator('.option').nth(3).click();
    const text = await dialog(page).locator('.option').nth(3).textContent();
    await dialog(page).getByText('Übernehmen', { exact: true }).click();
    await items.nth(5).getByText(text).waitFor();
    const now = await items.allTextContents();
    assert.deepEqual(now.map((x, i) => x !== old[i]), old.map((_, i) => i === 1 || i === 5), 'nur die ausgetauschten Plätze ändern sich');

    await tab(page, 'Notizen');
    await page.getByLabel('Rolle').fill('Wirtin im Grenzdorf');
    await page.getByLabel('Geheimnis').fill('Kennt den Weg durch den Berg.');
    await saved(page, 'notes', { role: 'Wirtin im Grenzdorf', secret: 'Kennt den Weg durch den Berg.' });
    await page.getByText('Gespeichert.', { exact: true }).waitFor();
    await audit(page, `${device}-notizen`);
    await page.getByLabel('Rolle').fill('Wirtin');
    await page.locator('m3e-nav-item:visible').getByText('Einstellungen').click();   // sofort weg, ohne auf das Speichern zu warten
    await saved(page, 'notes', { role: 'Wirtin', secret: 'Kennt den Weg durch den Berg.' });
    await page.goBack();
    await page.waitForFunction(() => document.querySelector('m3e-tab[selected]')?.dataset.tab === 'notes');
    assert.equal(await page.getByLabel('Rolle').inputValue(), 'Wirtin');
    await page.getByLabel('Geheimnis').fill('');
    await saved(page, 'notes', { role: 'Wirtin' });
    await tab(page, 'Kurzporträt');
    await page.getByText('Wirtin', { exact: true }).waitFor();
    await press(page, 'Alles automatisch wählen');
    await saved(page, 'pins', {});
    const [after] = await stored(page);
    assert.deepEqual([after.dice, after.results, after.sentences, after.narrative], [before.dice, before.results, before.sentences, before.narrative]);
  });
}

test('Spielkarte: eine Seite A4 ohne Geheimnis, im Druck steht nur sie', async t => {
  const { page } = await open(t, { init: () => { window.print = () => { window.printed = true; }; } });
  await mira(page, { notes: { role: 'R'.repeat(100), look: 'Aussehen mit Worten. '.repeat(23), secret: 'Verrat', text: 'Privat' } });
  await press(page, 'Spielkarte drucken');
  assert.ok(await page.evaluate(() => window.printed));
  await page.emulateMedia({ media: 'print' });
  assert.deepEqual(await page.evaluate(() => [...document.body.children].filter(e => e.getClientRects().length).map(e => e.className)), ['sheet']);
  const card = await page.locator('.sheet').innerText();
  assert.ok(card.startsWith('Mira') && !/Verrat|Privat/.test(card));
  assert.equal(await page.locator('.sheet dd').count(), 10);
  if (engine === 'chromium') assert.equal((await page.pdf({ preferCSSPageSize: true })).toString('latin1').match(/\/Type\s*\/Page\b/g).length, 1);   // nur dort lässt sich ein PDF erzeugen
  await page.emulateMedia({ media: 'screen' });
  await page.goto(base + '#/manage');
  await page.waitForFunction(() => !document.querySelector('.sheet'));
});

test('Beim Drucken bleibt der dunkle Modus stehen, sonst folgt die App dem Gerät', async t => {
  const { page } = await open(t, { colorScheme: 'dark' });
  const surface = () => page.evaluate(() => new Promise(done => setTimeout(() => done(getComputedStyle(document.querySelector('m3e-theme')).backgroundColor), 200)));
  const dark = await surface();
  await page.emulateMedia({ media: 'print' });   // einzeln, weil Playwright beides in Firefox nicht zugleich umstellt
  await page.emulateMedia({ colorScheme: 'light' });   // so meldet es Chrome, solange das Druckfenster offen ist
  assert.equal(await surface(), dark);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.emulateMedia({ media: 'screen' });
  assert.equal(await surface(), dark);
  await page.emulateMedia({ colorScheme: 'light' });
  assert.notEqual(await surface(), dark);
});

test('Bereiche füllen freien Platz: der Reihe nach, mit Bewegung, ohne Überlappung, zurück wie vorher', async t => {
  const { page } = await open(t, { viewport: { width: 1890, height: 900 } });
  await mira(page);
  await tab(page, 'Eigenschaften');
  const grid = page.locator('.areas:visible').first();
  /** Plätze im Raster, sobald sich eine halbe Sekunde lang nichts bewegt. */
  const places = () => grid.evaluate(async e => {
    const read = () => { const { left, top } = e.getBoundingClientRect(); return [...e.children].map(p => p.getBoundingClientRect()).map(b => ({ left: Math.round(b.left - left), right: b.right - left, top: Math.round(b.top - top), bottom: b.bottom - top })); };
    for (let old = '', still = 0; still < 5;) {
      await new Promise(done => setTimeout(done, 100));
      const now = JSON.stringify(read());
      still = now === old ? still + 1 : 0;
      old = now;
    }
    return read();
  });
  const closed = await places();
  assert.deepEqual(closed.slice(3, 6).map(p => p.left), closed.slice(0, 3).map(p => p.left), 'zu stehen immer drei in einer Reihe');
  await grid.evaluate(e => e.addEventListener('transitionrun', x => { if (x.propertyName === 'translate') window.moved = true; }));
  await unfold(page, 'das Temperament');
  const one = await places();
  assert.deepEqual([one[0].left, one[3].left, one[4].left], [closed[0].left, closed[1].left, closed[2].left], 'der vierte rückt unter den zweiten, der fünfte unter den dritten');
  assert.ok(await page.evaluate(() => window.moved));
  await unfold(page, 'der Selbstwert');
  const two = await places();
  assert.deepEqual(two.slice(0, 6).map(p => [p.left, p.top]), one.slice(0, 6).map(p => [p.left, p.top]), 'vor dem geöffneten Bereich bewegt sich nichts');
  two.forEach((a, i) => two.slice(i + 1).forEach(b => assert.ok(a.right <= b.left || b.right <= a.left || a.bottom < b.top || b.bottom < a.top, `überlappt: ${i}`)));
  for (const name of ['der Selbstwert', 'das Temperament']) await page.locator('.area:visible').getByText(name).click();
  assert.deepEqual(await places(), closed);
});

test('Neue Erzählregeln gelten für ältere Figuren nur auf Wunsch, der alte Stand bleibt', async t => {
  const { page } = await open(t);
  const edits = { M01: { status: 'hidden' } }, narrative = { version: 2, edits, own: [], log: [] };
  await mira(page, { narrative });
  await press(page, 'Änderungen ansehen');
  await dialog(page).getByText(/^\d+ Texte? entf(ällt|allen):$/).waitFor();
  await audit(page, 'regeln-vorschau');
  await dialog(page).getByText('Abbrechen').click();
  await page.waitForFunction(() => !document.querySelector('m3e-dialog'));
  assert.deepEqual((await stored(page))[0].narrative, narrative);
  await press(page, 'Änderungen ansehen');
  await dialog(page).getByText('Übernehmen', { exact: true }).click();
  await saved(page, 'narrative', { ...narrative, version: 4 });
  await page.getByRole('button', { name: 'Änderungen ansehen' }).waitFor({ state: 'hidden' });
  assert.deepEqual(await page.evaluate(async () => (await (await import('./src/application/characters.js')).listBackups()).states.map(s => [s.reason, s.character.narrative.version])), [['rules', 2]]);
});

test('Stufe erklärt sich beim Antippen und führt zur Erklärseite', async t => {
  const { page } = await open(t, { viewport: { width: 360, height: 740 } });
  await mira(page);
  assert.ok(await page.locator('m3e-tab').last().evaluate(e => e.getBoundingClientRect().right <= innerWidth), 'alle vier Reiter passen nebeneinander');
  await tab(page, 'Eigenschaften');
  await unfold(page, 'das Temperament');
  await page.locator('.level').first().click();
  await dialog(page).getByText('Es heißt nicht schlecht.').waitFor();
  assert.equal(await dialog(page).locator('li').count(), 6);
  await audit(page, 'stufen');
  await dialog(page).getByText('So entsteht deine Figur').click();
  await page.waitForFunction(() => document.querySelector('h1').textContent === 'So entsteht deine Figur' && !document.querySelector('m3e-dialog'));
  await audit(page, 'erklaerung');
});

test('1000 Figuren: erste Einträge unter einer Sekunde, Suche findet nach Namen', async t => {
  const { page } = await open(t);
  await page.evaluate(async () => {
    const c = await import('./src/application/characters.js'), { currentMethod } = await import('./src/domain/methods.js');
    await c.putCharacters(Array.from({ length: 1000 }, (_, i) => c.generateCharacter(`Figur Ä${i}`, currentMethod.scopes.full)), 'import');
  });
  const time = await page.evaluate(async () => {
    const start = performance.now();
    location.hash = '#/manage';
    while (!document.querySelector('m3e-list-action')) await new Promise(requestAnimationFrame);
    return performance.now() - start;
  });
  t.diagnostic(`Liste nach ${Math.round(time)} ms`);
  assert.ok(time < 1000, `${time} ms`);
  const rows = page.locator('m3e-list-action');
  assert.equal(await rows.count(), 50);
  await press(page, 'Weitere Figuren zeigen (950)');
  await page.waitForFunction(() => document.querySelectorAll('m3e-list-action').length === 100);
  await page.getByLabel('Figur suchen').fill('ä99');
  await page.getByText('11 von 1000 Figuren').waitFor();
  assert.equal(await rows.count(), 11);
  await audit(page, 'suche');
  await page.getByLabel('Figur suchen').fill('gibt es nicht');
  await page.getByText('0 von 1000 Figuren').waitFor();
  await page.getByRole('button', { name: 'Suche leeren' }).click();
  await page.waitForFunction(() => document.querySelectorAll('m3e-list-action').length === 50);
});

for (const [device, width, height, colorScheme] of [['smartphone', 360, 740, 'dark'], ['desktop', 1280, 900, 'light']]) {
  test(`Diagramme auf ${device}: jeder Punkt entspricht der gewürfelten Stufe, nur passende Bereiche haben ein Radialdiagramm`, async t => {
    const { page } = await open(t, { viewport: { width, height }, colorScheme });
    await mira(page);
    await tab(page, 'Eigenschaften');
    const [{ results }] = await stored(page), place = id => [-3, -2, -1, 1, 2, 3].indexOf(results[id].level);
    /** Leisten und Ringe eines Bereichs, aus der Zeichnung zurückgerechnet auf Plätze von 0 bis 5. */
    const drawn = async (name, area) => {
      await unfold(page, name);
      return page.locator(`[data-area="${area}"]`).evaluate(p => ({
        bars: [...p.querySelectorAll('.poles .new')].map(e => Math.round(parseFloat(e.style.left) / 20)),
        rings: [...p.querySelectorAll('.radar circle')].map(c => Math.hypot(c.getAttribute('cx'), c.getAttribute('cy')) / 100 * 6 - 1),
        list: [...p.querySelectorAll('.radar li')].map(e => e.textContent),
      }));
    };
    const close = (rings, expected) => { assert.equal(rings.length, expected.length); rings.forEach((r, i) => assert.ok(Math.abs(r - expected[i]) < .02, `Achse ${i + 1}: ${r} statt ${expected[i]}`)); };
    const ids = Object.fromEntries(await page.evaluate(async () => (await import('./src/domain/methods.js')).currentMethod.instruments.map(i => [i.id, i.traits.map(trait => trait.id)])));

    const temper = await drawn('das Temperament', 1);
    assert.deepEqual(temper.bars, ids[1].map(place));
    close(temper.rings, [...'HEXACO'].map(f => [1, 2, 3, 4].reduce((sum, n) => sum + place(f + n), 0) / 4));
    await audit(page, `${device}-diagramm-temperament`);
    const values = await drawn('die Werte', 2);
    assert.deepEqual(values.bars, ids[2].map(place));
    close(values.rings, 'DE HA ST HE LE DO RE AN SP SG TR KR KZ DM VE FS GE NA TO OB'.split(' ').map(place));
    const motives = await drawn('die Motive', 11);
    close(motives.rings, ids[11].map(place));
    assert.match(motives.list[0], /^Machtstreben(stark|moderat|leicht) (negativ|positiv)$/);
    for (const [name, area] of [['das Weltbild', 3], ['der Selbstwert', 6]]) {
      const { bars, rings } = await drawn(name, area);
      assert.deepEqual([bars, rings], [ids[area].map(place), []]);
    }
    await audit(page, `${device}-diagramme`);
  });
}
