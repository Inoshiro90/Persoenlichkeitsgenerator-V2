// Phase D, zweiter Teil: Bereiche hinzufügen, Stufen anpassen, auf die neueste Methode umstellen, Vorgabenlisten.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { adjustCharacter, calculateCharacter, checkCharacter, extendCharacter, generateCharacter, resetCharacter, settleCharacter, upgradeCharacter } from '../src/application/characters.js';
import { changeNarrative, narrativeEntries } from '../src/application/narrative.js';
import { checkPreset } from '../src/application/presets.js';
import { calculate, fieldsOf, lockedFields, ownFields, rollDice } from '../src/domain/engine.js';
import { clash } from '../src/domain/clashes.js';
import { chooseSentences, currentMethod as method, getMethod } from '../src/domain/methods.js';
import { LEVELS } from '../src/domain/shape.js';
import { audit, base, dialog, open, press, stored, tab, unfold } from './browser.mjs';

const { quick, full } = method.scopes;
/** Eine Figur der Methode 1, wie ältere Versionen sie gespeichert haben. */
function oldFigure(instruments) {
  const m = getMethod(1), dice = { ...rollDice(m, instruments) }, calculated = calculate(m, instruments, dice);
  return { ...generateCharacter('Alt', instruments), methodVersion: 1, dice, results: Object.fromEntries(calculated.map(({ id, sum, level }) => [id, { sum, level }])),
    sentences: chooseSentences(1, calculated), narrative: { version: 25, edits: {}, own: [], log: [] } };
}

test('Bereiche hinzufügen: alles Vorhandene bleibt, nur fehlende Würfel sind neu', () => {
  for (let n = 0; n < 20; n++) {
    const figure = { ...generateCharacter('Mira', quick), locks: ['H1', 'H1.1'] }, { next, rolled } = extendCharacter(figure, full), whole = checkCharacter(next);
    assert.deepEqual([whole.instruments, Object.keys(whole.results).length, whole.locks], [[...full], 191, figure.locks]);
    for (const part of ['dice', 'results', 'sentences']) for (const [key, value] of Object.entries(figure[part])) assert.deepEqual(whole[part][key], value, `${part} ${key}`);
    assert.deepEqual(new Set([...rolled, ...Object.keys(figure.dice)]), new Set(fieldsOf(method, full)));
    assert.equal(rolled.length + Object.keys(figure.dice).length, method.fields.length);
  }
});

test('Ausgleichen: deutlich weniger Widersprüche mit wenigen Würfeln, der Wurf bleibt erhalten, Sperren gelten', () => {
  const clashes = ({ results }) => { const all = Object.entries(results); return all.flatMap(([a, x], n) => all.slice(n + 1).filter(([b, y]) => clash(a, x.level, b, y.level))).length; };
  let before = 0, after = 0, dice = 0;
  for (let n = 0; n < 20; n++) {
    const figure = { ...generateCharacter('Mira', full), locks: ['H1', 'KU1'] }, next = settleCharacter(figure), locked = lockedFields(method, figure.locks);
    assert.deepEqual(checkCharacter(next), next);
    assert.deepEqual({ ...next.dice, ...next.origin }, figure.dice);
    assert.ok(Object.keys(next.origin).every(f => !locked.has(f)));
    assert.deepEqual(settleCharacter(figure).dice, next.dice, 'gleicher Wurf, gleiche Figur');
    before += clashes(figure); after += clashes(next); dice += Object.keys(next.origin).length;
  }
  assert.ok(after < before / 2 && dice < 20 * 20, `${before} ${after} ${dice}`);
});

test('Stufe anpassen: trifft jede Stufe, hält Sperren ein, Zurückstellen ergibt genau den Wurf', () => {
  for (const figure of [generateCharacter('A', full), generateCharacter('B', quick), oldFigure([1, 4])]) for (const id of ['H1', 'X3', 'I1']) for (const level of LEVELS) {
    const once = adjustCharacter(figure, id, level), next = checkCharacter({ ...figure, ...once });
    assert.equal(next.results[id].level, level);
    assert.deepEqual({ ...next.dice, ...next.origin }, figure.dice);
    assert.ok(once.fields.every(f => once.changes.some(c => c.id === id) && f in next.origin));
    for (const key of Object.keys(next.results)) if (next.results[key].level * figure.results[key].level > 0) assert.equal(next.sentences[key], figure.sentences[key], 'gleiche Seite, gleicher Satz');
    const twice = checkCharacter({ ...next, ...adjustCharacter(next, id, -level) });
    assert.deepEqual({ ...twice.dice, ...twice.origin }, figure.dice, 'der Ursprung ist der erste Wurf');
    const back = checkCharacter({ ...twice, ...resetCharacter(twice, id) });
    assert.deepEqual([back.dice, back.origin, back.results], [figure.dice, {}, figure.results]);
  }
  const figure = generateCharacter('C', full), trait = method.instruments[0].traits[0];
  assert.equal(adjustCharacter({ ...figure, locks: ['H1'] }, 'H1', -Math.sign(figure.results.H1.level) * 3), null);
  const locked = { ...figure, locks: ['H2', 'H1.3'] }, held = lockedFields(method, locked.locks);
  for (const level of LEVELS) for (const field of adjustCharacter(locked, 'H1', level)?.fields ?? []) assert.ok(!held.has(field) && ownFields(trait).includes(field));
});

test('Umstellen auf Methode 2: nur die Moral ändert sich, bearbeitete Texte und gültige Sperren bleiben', () => {
  assert.equal(upgradeCharacter(generateCharacter('Neu', quick)), undefined);
  for (const instruments of [quick, [4], [1, 4], full]) {
    let figure = oldFigure(instruments);
    const answer = narrativeEntries(figure).find(e => /^T-M\d/.test(e.id));
    if (answer) figure = { ...figure, narrative: changeNarrative(figure.narrative, 'edit', { ...answer, text: 'Mein Text' }), pins: { belief: answer.id }, locks: [answer.trait] };
    const { next, rolled, renewed } = upgradeCharacter(figure), checked = checkCharacter(next);
    assert.deepEqual([checked.methodVersion, checked.narrative.version], [2, 28]);
    assert.deepEqual(renewed, instruments.includes(4) ? ['M1', 'M2', 'M3', 'M4', 'M5', 'M6'] : []);
    for (const [id, result] of Object.entries(figure.results)) if (!/^M\d$/.test(id)) assert.deepEqual([checked.results[id], checked.sentences[id]], [result, figure.sentences[id]]);
    for (const [field, value] of Object.entries(checked.dice)) assert.ok(rolled.includes(field) || figure.dice[field] === value);
    if (instruments === full) assert.deepEqual([rolled, checked.dice], [[], figure.dice]);
    if (answer) assert.deepEqual([checked.narrative.edits, checked.narrative.own.map(o => [o.category, o.text]), checked.pins], [{}, [[answer.category, 'Mein Text']], {}]);
    calculateCharacter(checked);
  }
});

const preset = { id: 'a', name: 'Wache', createdAt: 1, methodVersion: 2, wishes: [['H1', { lo: 2, hi: 3, picked: true }], ['C1', { lo: 1, hi: 3, why: 'plant gern', source: true }]], archetype: 'Krieger', shadows: false, letters: ['E', null, null, 'J'], dice: method.fields.map(() => 3) };
test('Vorgabenlisten aus Dateien werden geprüft', () => {
  assert.deepEqual(checkPreset({ ...preset, fremd: 1 }), preset);
  for (const bad of [null, { ...preset, id: '<b>' }, { ...preset, name: ' ' }, { ...preset, wishes: [] }, { ...preset, wishes: [['XX', { lo: 1, hi: 1 }]] }, { ...preset, wishes: [['H1', { lo: 3, hi: 1 }]] }, { ...preset, wishes: [['H1', null]] },
    { ...preset, wishes: [preset.wishes[0], preset.wishes[0]] }, { ...preset, archetype: 'toString' }, { ...preset, letters: ['I', 'E', null, null] }, { ...preset, dice: [1] }]) assert.throws(() => checkPreset(bad), { key: 'error.preset.damaged' });
  assert.throws(() => checkPreset({ ...preset, methodVersion: 99 }), { key: 'error.character.method' });
});

const put = (page, figure) => page.evaluate(async figure => { const { saveNewCharacter } = await import('./src/application/characters.js'); await saveNewCharacter(figure); }, figure);
const reasons = page => page.evaluate(async () => (await (await import('./src/application/characters.js')).listBackups()).states.map(s => s.reason));
const apply = (page, name) => dialog(page).getByText(name, { exact: true }).click();

for (const [device, width, height, colorScheme] of [['smartphone', 360, 740, 'dark'], ['desktop', 1280, 800, 'light']]) {
  test(`Figur ändern auf ${device}: Bereiche hinzufügen, Stufe anpassen, zurückstellen`, async t => {
    const { page } = await open(t, { viewport: { width, height }, colorScheme }), figure = generateCharacter('Mira', quick);
    await put(page, figure);
    await page.goto(`${base}#/figure/${figure.id}/traits`);
    await press(page, 'Bereiche hinzufügen');
    await apply(page, 'Alle auswählen');
    await dialog(page).getByText('37 Bereiche gewählt').waitFor();
    await audit(page, `${device}-erweitern-auswahl`);
    await apply(page, 'Würfeln');
    await dialog(page).getByText(/^Neu dabei: /).waitFor();
    await page.waitForFunction(() => document.querySelectorAll('m3e-dialog').length === 1);
    await audit(page, `${device}-erweitern-vorschau`);
    await apply(page, 'Übernehmen');
    await page.locator('.area:visible').getByText('Die Werte').waitFor();   // die Seite ist neu aufgebaut, der Reiter bleibt
    const [whole] = await stored(page);
    assert.equal(Object.keys(whole.results).length, 191);
    for (const [id, result] of Object.entries(figure.results)) assert.deepEqual(whole.results[id], result);
    assert.equal(await page.getByRole('button', { name: 'Bereiche hinzufügen' }).count(), 0);

    await unfold(page, 'Das Temperament');
    const level = whole.results.H1.level > 0 ? -3 : 3, word = level > 0 ? 'wahrhaftig' : 'heuchlerisch';
    await press(page, 'Stufe von Aufrichtigkeit anpassen');
    await dialog(page).getByText(word).click();
    await dialog(page).getByText(/^\d+ Würfel ändern sich\.$/).waitFor();
    await audit(page, `${device}-anpassen`);
    await apply(page, 'Übernehmen');
    await page.locator('.trait strong').getByText(word).waitFor();
    const [shaped] = await stored(page);
    assert.equal(shaped.results.H1.level, level);
    await page.waitForFunction(() => !document.querySelector('m3e-dialog'));
    await page.getByText('Würfel zu Aufrichtigkeit').click();
    await press(page, 'Auf den Wurf zurückstellen');
    await apply(page, 'Auf den Wurf zurückstellen');
    await page.waitForFunction(async () => !Object.keys((await (await import('./src/application/characters.js')).listCharacters())[0].origin).length);
    assert.deepEqual((await stored(page))[0].dice, whole.dice);
    assert.deepEqual(await reasons(page), ['adjust', 'adjust', 'extend']);
    await page.goto(`${base}#/manage`);
    await page.locator('summary').getByText(/^Stände anzeigen/).click();
    await page.locator('main').getByText('vor neuen Bereichen').waitFor();
  });

  test(`Vorgabenlisten auf ${device}: speichern, laden, löschen, sichern und einlesen`, async t => {
    const { page } = await open(t, { path: '#/shape/kit', viewport: { width, height }, colorScheme }), lists = () => page.evaluate(async () => (await import('./src/application/presets.js')).listPresets());
    await page.getByText('Noch keine. Wähle').waitFor();
    assert.ok(await page.getByRole('button', { name: 'Vorgaben als Liste speichern' }).isDisabled());
    await page.locator('m3e-filter-chip').getByText('Krieger', { exact: true }).click();
    await page.locator('.shaped').nth(8).waitFor();
    const wishes = await page.locator('.shaped').count();
    await press(page, 'Vorgaben als Liste speichern');
    await page.getByLabel('Name der Liste').fill('Wache');
    await apply(page, 'Speichern');
    await page.getByText(`${wishes} Vorgaben ·`).waitFor();
    await audit(page, `${device}-vorgabenlisten`);
    await page.reload();   // die Vorgaben selbst sind danach weg
    await page.goto(`${base}#/shape`);
    await press(page, 'Liste Wache laden');
    await page.locator('.shaped').nth(wishes - 1).waitFor();
    assert.ok(await page.locator('m3e-filter-chip').filter({ hasText: 'Krieger' }).evaluate(chip => chip.selected));
    const [saved] = await lists();
    assert.equal(saved.wishes.length, wishes);

    await page.goto(`${base}#/manage`);
    await page.getByText('1 Vorgabenliste ist noch nicht gesichert.').waitFor();
    const [file] = await Promise.all([page.waitForEvent('download'), press(page, 'Alle Figuren sichern')]), path = await file.path();
    await page.getByText('Seitdem hat sich nichts geändert.').waitFor();
    await page.goto(`${base}#/shape/kit`);
    await press(page, 'Liste Wache löschen');
    await page.locator('main').getByText('Noch keine.', { exact: true }).waitFor();
    await page.goto(`${base}#/manage`);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), press(page, 'Datei einlesen')]);
    await chooser.setFiles({ name: 'figuren.json', mimeType: 'application/json', buffer: await readFile(path) });
    await dialog(page).getByText('Neue Vorgabenlisten: Wache').waitFor();
    await apply(page, 'Übernehmen');
    await page.getByText('Datei übernommen.').waitFor();
    assert.deepEqual(await lists(), [saved]);
  });
}

test('Ältere Figur auf die neueste Methode umstellen: Vorschau, Abbrechen, Übernehmen, früherer Stand', async t => {
  const { page } = await open(t), figure = oldFigure(full);
  await put(page, figure);
  await page.goto(`${base}#/figure/${figure.id}/traits`);
  await press(page, 'Umstellung ansehen');
  await dialog(page).getByText(/^Neu: .*\(Verhältnismäßigkeit\)\.$/).waitFor();
  await dialog(page).getByText(/^Bisher: .*\(Fairness\)/).waitFor();
  await audit(page, 'umstellen-vorschau');
  await apply(page, 'Abbrechen');
  await page.waitForFunction(() => !document.querySelector('m3e-dialog'));
  assert.equal((await stored(page))[0].methodVersion, 1);
  await press(page, 'Umstellung ansehen');
  await apply(page, 'Übernehmen');
  await page.getByRole('button', { name: 'Umstellung ansehen' }).waitFor({ state: 'hidden' });
  await unfold(page, 'Die moralischen Grundlagen');
  await page.locator('.trait').getByText('Verhältnismäßigkeit', { exact: true }).waitFor();
  const [next] = await stored(page);
  assert.deepEqual([next.methodVersion, next.dice, await reasons(page)], [2, figure.dice, ['method']]);
});
