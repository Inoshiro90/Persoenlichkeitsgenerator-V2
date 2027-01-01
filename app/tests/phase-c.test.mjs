// Phase C: eine Seite je Figur mit Kurzporträt, Notizen, Spielkarte, neuen Erzählregeln und Suche. Ganze Abläufe.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { fitsFilter, sorted } from '../src/domain/analysis.js';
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

for (const [device, width, height, colorScheme, version] of [['smartphone', 390, 844, 'dark', 24], ['desktop', 1280, 800, 'light', 24], ['desktop-alt', 1280, 800, 'light', 4]]) {   // Regelwerk 4 haben ältere Figuren
  test(`Kurzporträt und Notizen auf ${device}: höchstens zwei Bildschirme, austauschen, von selbst speichern, Würfel bleiben`, async t => {
    const { page } = await open(t, { viewport: { width, height }, colorScheme });
    const last = version === 24 ? 7 : 9, fixed = version === 24 ? 'love' : 'motive', at = version === 24 ? 6 : 5;
    await mira(page, { narrative: { version, edits: {}, own: [], log: [] } });
    const [before] = await stored(page), items = page.locator('.portrait > li:visible');
    await items.nth(last).waitFor();
    if (version === 24) {
      const sentences = page.locator('.portrait .narrative:visible');
      assert.equal(await sentences.count(), 0, 'anfangs zugeklappt');
      assert.match(await items.nth(1).innerText(), /^Bedürfnisse: \S+, \S+$/);
      await audit(page, `${device}-zugeklappt`);
      await press(page, 'Alle aufklappen');
      await sentences.nth(15).waitFor();
      await press(page, 'Alle einklappen');
      await page.waitForFunction(() => !document.querySelector('.portrait details[open]'));
      await items.nth(1).locator('summary').click();
      await sentences.first().waitFor();
      assert.equal(await sentences.count(), 2, 'einzeln aufklappbar');
      await items.nth(1).locator('summary').click();
    }
    const pages = await page.evaluate(() => { const main = document.querySelector('main'); return main.scrollHeight / main.clientHeight; });
    assert.ok(pages <= 2, `${pages} Bildschirme`);
    const unfoldAll = async () => { if (version === 24) { await press(page, 'Alle aufklappen'); await page.locator('.portrait .narrative:visible').nth(15).waitFor(); } };
    await unfoldAll();
    const old = await items.allTextContents();
    await page.reload();
    await items.nth(last).waitFor();
    await unfoldAll();
    assert.deepEqual(await items.allTextContents(), old, 'gleiche Figur, gleiches Kurzporträt');

    if (version === 4) {
      await items.nth(1).locator('m3e-icon-button').click();
      await audit(page, `${device}-austauschen-eigenschaft`);
      await dialog(page).locator('select').selectOption('KB1');
      await dialog(page).getByText('Übernehmen', { exact: true }).click();
      await saved(page, 'pins', { 1: 'KB1' });
      await page.waitForFunction(() => !document.querySelector('m3e-dialog'));
    }
    await items.nth(at).locator('m3e-icon-button').first().click();
    await audit(page, `${device}-austauschen`);
    await dialog(page).locator('.option').nth(version === 24 ? 2 : 3).click();
    const text = await dialog(page).locator('.option').nth(version === 24 ? 2 : 3).textContent();
    await dialog(page).getByText('Übernehmen', { exact: true }).click();
    await items.nth(at).getByText(text).waitFor();
    assert.deepEqual(Object.keys((await stored(page))[0].pins).filter(k => k !== '1'), [fixed]);
    const now = await items.allTextContents();
    assert.deepEqual(now.map((x, i) => x !== old[i]), old.map((_, i) => (version === 4 && i === 1) || i === at), 'nur die ausgetauschten Plätze ändern sich');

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
  await mira(page, { notes: { role: 'Wirtin an der Grenze '.repeat(5).slice(0, 100), look: 'Aussehen mit Worten. '.repeat(23), secret: 'Verrat', text: 'Privat' } });
  await press(page, 'Spielkarte drucken');
  assert.ok(await page.evaluate(() => window.printed));
  await page.emulateMedia({ media: 'print' });
  assert.deepEqual(await page.evaluate(() => [...document.body.children].filter(e => e.getClientRects().length).map(e => e.className)), ['sheet']);
  const card = await page.locator('.sheet').innerText();
  assert.ok(card.startsWith('Mira') && !/Verrat|Privat/.test(card));
  assert.equal(await page.locator('.sheet dd').count(), 8);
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
  await dialog(page).getByText(/^\d+ Texte? entf(ällt|allen)$/).click();
  await dialog(page).locator('li').nth(5).waitFor();
  await audit(page, 'regeln-vorschau');
  await dialog(page).getByText('Abbrechen').click();
  await page.waitForFunction(() => !document.querySelector('m3e-dialog'));
  assert.deepEqual((await stored(page))[0].narrative, narrative);
  await press(page, 'Änderungen ansehen');
  await dialog(page).getByText('Übernehmen', { exact: true }).click();
  await saved(page, 'narrative', { ...narrative, version: 24, edits: {} });
  await page.getByRole('button', { name: 'Änderungen ansehen' }).waitFor({ state: 'hidden' });
  await tab(page, 'Erzähltexte');
  await page.locator('.area:visible').getByText('Überzeugungen').waitFor();
  for (const gone of ['Innere Konflikte', 'Mögliche Entwicklung']) assert.equal(await page.locator('.area:visible').getByText(gone).count(), 0);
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
  test(`Diagramme auf ${device}: eigene Ansicht, jeder Punkt entspricht der Stufe, je Dimension ein Diagramm, sortieren und filtern`, async t => {
    const { page } = await open(t, { viewport: { width, height }, colorScheme });
    await mira(page);
    await tab(page, 'Eigenschaften');
    const [{ results }] = await stored(page), place = id => [-3, -2, -1, 1, 2, 3].indexOf(results[id].level);
    const traits = Object.fromEntries(await page.evaluate(async () => (await import('./src/domain/methods.js')).currentMethod.instruments.map(i => [i.id, i.traits])));
    await page.locator('m3e-button-segment').getByText('Diagramme', { exact: true }).click();
    await page.locator('.adjectives').waitFor({ state: 'hidden' });
    /** Diagramme eines Bereichs, aus der Zeichnung zurückgerechnet auf Plätze von 0 bis 5. */
    const drawn = area => page.locator(`[data-area="${area}"]`).evaluate(p => [...p.querySelectorAll('.chart')].map(c => ({
      title: c.querySelector('h3')?.textContent, numbers: [...c.querySelectorAll('li')].map(e => e.value), names: [...c.querySelectorAll('.row > :first-child')].map(e => e.textContent),
      bars: [...c.querySelectorAll('.steps')].map(e => [...e.children].findIndex(i => i.matches('.at'))), filled: [...c.querySelectorAll('.steps')].map(e => e.querySelectorAll('.on').length),
      rings: [...c.querySelectorAll('circle')].map(e => Math.hypot(e.getAttribute('cx'), e.getAttribute('cy')) / 100 * 6 - 1),
    })));
    const close = (rings, expected) => { assert.equal(rings.length, expected.length); rings.forEach((r, i) => assert.ok(Math.abs(r - expected[i]) < .02, `Achse ${i + 1}: ${r} statt ${expected[i]}`)); };

    await unfold(page, 'das Temperament');
    const [all, ...factors] = await drawn(1);
    close(all.rings, [...'HEXACO'].map(f => [1, 2, 3, 4].reduce((sum, n) => sum + place(f + n), 0) / 4));
    assert.equal(factors.length, 7, 'sechs Dimensionen und Altruismus');
    [...'HEXACO'].forEach((f, i) => { const own = [1, 2, 3, 4].map(n => place(f + n)); assert.deepEqual([factors[i].title, factors[i].bars], [all.names[i], own]); close(factors[i].rings, own); });
    assert.deepEqual([factors[6].bars, factors[6].rings], [[place('I1')], []]);
    await audit(page, `${device}-diagramm-temperament`);
    const circle = 'DE HA ST HE LE DO RE AN SP SG TR KR KZ DM VE FS GE NA TO OB'.split(' ');
    await unfold(page, 'die Werte');
    const [values] = await drawn(2);
    assert.deepEqual(values.bars, circle.map(place));
    assert.deepEqual(values.filled, circle.map(id => Math.abs(results[id].level)), 'von der Mitte aus so viele Segmente wie die Stärke');
    close(values.rings, circle.map(place));
    /** Abstand des Kreises zum äußeren Ende seines Segments, negativ ragte er in die Lücke. */
    const inside = await page.locator('[data-area="2"] .at').evaluateAll(all => all.map(e => { const s = getComputedStyle(e, '::after'), [left, width] = [s.left, s.width].map(parseFloat); return e.matches(':nth-child(n + 4)') ? e.offsetWidth - left - width : left; }));
    assert.ok(inside.every(x => Math.abs(x) < .6), `der Kreis schließt mit dem Segment ab: ${inside}`);
    await unfold(page, 'das Weltbild');
    const [world] = await drawn(3);
    assert.deepEqual([world.bars, world.names, world.rings], [traits[3].map(x => place(x.id)), traits[3].map(x => x.name), []]);

    /** Farbe je Stufe, an allen gezeigten Leisten abgelesen. */
    const colors = () => page.locator('.areas:visible').evaluate(e => [...e.querySelectorAll('.steps')].reduce((all, p) => ({ ...all, [p.dataset.level]: [...new Set([...(all[p.dataset.level] ?? []), ...[...p.querySelectorAll('.on')].map(i => getComputedStyle(i).backgroundColor)])] }), {}));
    const colored = Object.values(await colors());
    assert.ok(colored.every(c => c.length === 1) && new Set(colored.flat()).size === 6, 'sechs Stufen, sechs Farben');
    await page.getByText('Leisten nach Stufe färben').click();
    await page.waitForFunction(() => !document.querySelector('.colored'));
    assert.equal(new Set(Object.values(await colors()).flat()).size, 1);
    await page.getByText('Leisten nach Stufe färben').click();

    await page.getByLabel('Reihenfolge in den Bereichen').selectOption('Stark positiv zuerst');
    const bySum = circle.toSorted((a, b) => results[b].sum - results[a].sum), names = ids => ids.map(id => traits[2].find(x => x.id === id).name);
    const [ranked] = await drawn(2);
    assert.deepEqual([ranked.names, ranked.numbers], [names(bySum), bySum.map(id => circle.indexOf(id) + 1)], 'die Nummern gehören weiter zu ihren Achsen');
    close(ranked.rings, circle.map(place));
    await page.locator('m3e-button-segment').getByText('Negativ', { exact: true }).click();
    const negative = bySum.filter(id => results[id].level < 0);
    assert.deepEqual((await drawn(2))[0].names, names(negative));
    await page.locator('.area').getByText(`${negative.length} von 20 Eigenschaften`).waitFor();
    await audit(page, `${device}-diagramme-gefiltert`);

    await page.locator('m3e-button-segment').getByText('Texte', { exact: true }).click();
    assert.deepEqual(await page.locator('[data-area="2"] .trait h3').allTextContents(), names(bySum.filter(id => results[id].level < 0).sort((a, b) => results[b].sum - results[a].sum)), 'gilt auch für die Texte');
    assert.equal(await page.locator('.chart svg').count(), 0);
    await page.reload();
    assert.equal(await page.getByLabel('Reihenfolge in den Bereichen').inputValue(), 'positive', 'bleibt auf dem Gerät gemerkt');
  });
}

test('Sortieren und filtern: nach Summe, auch innerhalb einer Stufe', () => {
  const items = [['a', 30, -1], ['b', 40, 3], ['c', 20, -3], ['d', 39, 3]].map(([id, sum, level]) => ({ id, sum, level })), ids = list => list.map(x => x.id).join('');
  assert.deepEqual(['method', 'positive', 'negative', 'strong'].map(sort => ids(sorted(items, sort))), ['abcd', 'bdac', 'cadb', 'cbda']);
  assert.equal(ids(items.filter(x => fitsFilter(x, { strengths: '13', side: 'negative' }))), 'ac');
  assert.equal(ids(items.filter(x => fitsFilter(x, { strengths: '3', side: 'both' }))), 'bcd');
});
