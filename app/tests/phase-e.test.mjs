// Phase E: Sammlungen, Kopien, Vergleich, Verlauf, mehrere Figuren zugleich.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { adjustCharacter, characterAt, checkCharacter, eventChanges, generateCharacter, planTimeline, upgradeCharacter } from '../src/application/characters.js';
import { checkCollection, newCollection } from '../src/application/collections.js';
import { currentMethod as method } from '../src/domain/methods.js';
import { book, statesOf } from '../src/domain/timeline.js';
import { audit, base, dialog, open, pick, press, stored, tab, unfold } from './browser.mjs';

const { quick, full } = method.scopes;
const event = (id, sets = {}) => ({ id, when: '', title: id, text: '', sets });
/** Figur mit einem weiteren Ereignis, das eine Eigenschaft auf eine Stufe bringt. */
function live(figure, id, trait, level) {
  const { dice, fields } = adjustCharacter(figure, trait, level);
  return checkCharacter({ ...figure, ...pickParts(planTimeline(figure, steps => [...steps, event(id, Object.fromEntries(fields.map(f => [f, dice[f]])))])) });
}
const pickParts = ({ dice, results, sentences, origin, timeline }) => ({ dice, results, sentences, origin, timeline });
const look = ({ dice, results }) => ({ dice, results });

test('Verlauf: zehn Ereignisse später ist das Ausgangsprofil unverändert, jeder Stand ist abrufbar', () => {
  for (const instruments of [quick, full]) {
    const start = generateCharacter('Mira', instruments), traits = ['H1', 'X3', 'E1', 'C2', 'A4'], stages = [start];
    assert.deepEqual(look(characterAt(start, 0)), look(start), 'ohne Einträge');
    for (let n = 0; n < 10; n++) stages.push(live(stages.at(-1), `e${n}`, traits[n % 5], n % 2 ? 3 : -3));
    const now = stages.at(-1);
    stages.forEach((stage, n) => assert.deepEqual(look(characterAt(now, n)), look(stage), `Stand ${n}`));
    assert.equal(characterAt(now, 10).results.A4.level, 3);
    assert.ok(eventChanges(now, 9).some(c => c.id === 'A4'));
    const empty = planTimeline(now, () => []);
    assert.deepEqual([empty.dice, empty.timeline, empty.origin], [start.dice, [], {}], 'alle Ereignisse gelöscht');
  }
});

test('Verlauf: Umstellen geht hin und zurück, das Ausgangsprofil bleibt', () => {
  const start = generateCharacter('Mira', quick), now = live(live(live(start, 'a', 'H1', 3), 'b', 'H1', -3), 'c', 'X3', 2), swap = steps => [steps[1], steps[0], ...steps.slice(2)];
  const swapped = checkCharacter({ ...now, ...pickParts(planTimeline(now, swap)) });
  assert.deepEqual([swapped.timeline.map(e => e.id), statesOf(swapped)[0]], [['b', 'a', 'c'], start.dice]);
  assert.deepEqual(checkCharacter({ ...swapped, ...pickParts(planTimeline(swapped, swap)) }), now);
  const without = planTimeline(now, steps => steps.filter(s => s.id !== 'b'));
  assert.deepEqual(statesOf(without)[0], start.dice);
});

test('Änderungen außerhalb des Verlaufs zählen zum letzten Ereignis mit Würfeln', () => {
  const plain = [{ id: 'a', when: '', title: 'a', text: '' }];
  assert.deepEqual(book(plain, { x: 1 }, { x: 2 }), plain, 'ohne geänderte Stufen ändert sich das Ausgangsprofil selbst');
  const timeline = [{ id: 'a', dice: { x: 1, z: 4 } }, { id: 'b', dice: { y: 2 } }, { id: 'c' }];
  assert.deepEqual(book(timeline, { x: 3, y: 3, w: 5, z: 6 }, { x: 4, y: 5, w: 5 }), [{ id: 'a', dice: { x: 1 } }, { id: 'b', dice: { x: 3, y: 2 } }, { id: 'c' }]);
  assert.equal(upgradeCharacter(live(generateCharacter('Neu', quick), 'a', 'H1', 3)), undefined);
});

test('Verlauf, Herkunft und Sammlungen aus Dateien werden geprüft', () => {
  const figure = { ...live(generateCharacter('Mira', quick), 'a', 'H1', 3), copyOf: { id: 'x', name: 'Ada' } };
  assert.deepEqual(checkCharacter(figure), figure);
  const [e] = figure.timeline;
  for (const timeline of [null, [null], [{ ...e, id: '<b>' }], [{ ...e, title: '' }], [{ ...e, text: 'x'.repeat(5001) }], [e, e], [{ ...e, dice: {} }], [{ ...e, dice: { fremd: 1 } }], [{ ...e, dice: { 'H1.1': 7 } }]])
    assert.throws(() => checkCharacter({ ...figure, timeline }), { key: 'error.character.damaged' });
  for (const copyOf of [null, {}, { id: 'x', name: ' ' }]) assert.throws(() => checkCharacter({ ...figure, copyOf }), { key: 'error.character.damaged' });
  const c = newCollection('Nordwacht', '', ['a']);
  assert.deepEqual(checkCollection({ ...c, fremd: 1 }), c);
  for (const bad of [null, { ...c, id: '' }, { ...c, name: ' ' }, { ...c, note: null }, { ...c, members: ['a', 'a'] }, { ...c, members: ['<b>'] }, { ...c, changedAt: -1 }]) assert.throws(() => checkCollection(bad), { key: 'error.collection.damaged' });
});

const fill = (page, n, prefix = 'Wache') => page.evaluate(async ({ n, prefix, quick }) => {
  const c = await import('./src/application/characters.js');
  for (let i = 1; i <= n; i++) await c.saveNewCharacter(c.generateCharacter(`${prefix} ${String(i).padStart(2, '0')}`, quick));
}, { n, prefix, quick });
const groups = page => page.evaluate(async () => (await import('./src/application/collections.js')).listCollections());
const apply = (page, name) => dialog(page).getByText(name, { exact: true }).click();
const closed = page => page.waitForFunction(() => !document.querySelector('m3e-dialog'));
const load = async (page, path) => {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), press(page, 'Datei einlesen')]);
  await chooser.setFiles({ name: 'figuren.json', mimeType: 'application/json', buffer: await readFile(path) });
};

test('Kampagne mit 20 Figuren: anlegen, zuordnen, filtern, sichern, auf einem zweiten Gerät einlesen', async t => {
  const { page } = await open(t, { path: '#/manage' });
  await fill(page, 20); await fill(page, 2, 'Fremd');
  await page.getByText('Fremd 02').waitFor();
  await page.getByLabel('Figur suchen').fill('Wache');
  await page.getByText('20 von 22 Figuren').waitFor();
  await press(page, 'Mehrere auswählen');
  await press(page, 'Alle auswählen');
  await page.getByText('20 Figuren ausgewählt').waitFor();
  await pick(page, 'Mit Auswahl', 'Sammlungen zuordnen');
  await dialog(page).getByLabel('Neue Sammlung (freiwillig)').fill('Nordwacht');
  await apply(page, 'Speichern');
  await closed(page);
  await press(page, 'Auswahl beenden');
  await page.getByRole('searchbox').fill('');
  await page.getByLabel('Sammlung', { exact: true }).selectOption({ label: 'Nordwacht (20)' });
  await page.getByText('20 von 22 Figuren').waitFor();
  await press(page, 'Sammlung bearbeiten');
  await dialog(page).getByLabel('Notiz (freiwillig)').fill('Hüten den Pass');
  await apply(page, 'Speichern');
  await page.locator('main').getByText('Hüten den Pass').waitFor();
  const [group] = await groups(page), figures = (await stored(page)).filter(c => c.name.startsWith('Wache'));
  assert.equal(group.members.length, 20);
  const [file] = await Promise.all([page.waitForEvent('download'), press(page, 'Sammlung sichern')]), path = await file.path();

  const second = (await open(t, { path: '#/manage' })).page, sort = list => list.toSorted((a, b) => a.name.localeCompare(b.name));
  await load(second, path);
  await dialog(second).getByText('Neue oder ergänzte Sammlungen: Nordwacht').waitFor();
  await apply(second, 'Übernehmen');
  await second.getByText('Datei übernommen.').waitFor();
  assert.deepEqual([await groups(second), sort(await stored(second))], [[group], sort(figures)]);

  // dieselbe Datei noch einmal: nichts Neues
  await second.reload();
  await load(second, path);
  await dialog(second).getByText('Keine Figur übernommen').waitFor();
});

test('Sammlung: Papierkorb erhält die Zugehörigkeit, Leeren räumt auf, Löschen behält die Figuren', async t => {
  const { page } = await open(t, { path: '#/manage' });
  await fill(page, 3);
  const seen = await page.evaluate(async () => {
    const c = await import('./src/application/characters.js'), g = await import('./src/application/collections.js'), all = await c.listCharacters(), ids = all.map(x => x.id);
    await g.putCollections([g.newCollection('Nordwacht', '', ids)]);
    const members = async () => (await g.listCollections())[0].members.length, out = [];
    await c.deleteCharacters(all.slice(0, 2)); out.push(await members());
    await c.restoreCharacters([all[0]]);
    await c.emptyTrash(ids); out.push(await members());
    const failed = await c.deleteCharacters([all[2], all[1]]).catch(e => e.key); out.push(failed, (await c.listCharacters()).length);
    return out;
  });
  assert.deepEqual(seen, [3, 2, 'error.character.changed', 2]);
  await page.getByLabel('Sammlung', { exact: true }).selectOption({ label: 'Nordwacht (2)' });
  await press(page, 'Sammlung löschen');
  await page.getByText('Sammlung gelöscht, ihre Figuren bleiben.').waitFor();
  assert.deepEqual([(await groups(page)).length, (await stored(page)).length], [0, 2]);
  await page.getByText('Rückgängig').click();
  await page.waitForFunction(async () => (await (await import('./src/application/collections.js')).listCollections()).length === 1);
});

test('Abweichende Figur als Kopie eingelesen: auch die Kopie steht in der Sammlung, niemand fällt heraus', async t => {
  const { page } = await open(t, { path: '#/manage' });
  await fill(page, 2);
  const seen = await page.evaluate(async () => {
    const [c, g, f] = await Promise.all(['characters', 'collections', 'transfer'].map(name => import(`./src/application/${name}.js`))), all = await c.listCharacters(), ids = all.map(x => x.id);
    const group = g.newCollection('Nordwacht', '', ids), file = f.parseFile(f.exportText([all[0]], [], [{ ...group, name: 'Südwacht' }]));
    await g.putCollections([group]);
    await c.renameCharacter(all[0], 'Anders');
    const plan = await f.planImport(file.characters, [], file.collections);
    await f.applyImport(plan, false, ' (Kopie)');
    const [merged] = await g.listCollections();
    return [plan.renamed, plan.collections[0].members.length, merged.name, merged.members.length, (await c.listCharacters()).every(x => merged.members.includes(x.id))];
  });
  assert.deepEqual(seen, [true, 1, 'Nordwacht', 3, true]);
});

for (const [device, width, height, colorScheme] of [['smartphone', 360, 740, 'dark'], ['desktop', 1280, 800, 'light']]) {
  test(`Mehrere Figuren auf ${device}: Ereignis, Vergleich, Sammlung, Löschen und Rückgängig`, async t => {
    const { page } = await open(t, { path: '#/manage', viewport: { width, height }, colorScheme });
    await fill(page, 2);
    await press(page, 'Mehrere auswählen');
    await press(page, 'Alle auswählen');
    await audit(page, `${device}-auswahl`);
    await pick(page, 'Mit Auswahl', 'Ereignis eintragen');
    await dialog(page).getByLabel('Titel').fill('Der Pass fällt');
    await audit(page, `${device}-ereignis`);
    await apply(page, 'Speichern');
    await page.getByText('Ereignis eingetragen.').waitFor();
    const both = await stored(page);
    assert.deepEqual(both.map(c => c.timeline.map(e => e.title)), [['Der Pass fällt'], ['Der Pass fällt']]);
    await closed(page);

    await press(page, 'Mehrere auswählen');
    await press(page, 'Alle auswählen');
    await pick(page, 'Mit Auswahl', 'Sammlungen zuordnen');
    await dialog(page).getByLabel('Neue Sammlung (freiwillig)').fill('Nordwacht');
    await apply(page, 'Speichern');
    await closed(page);
    await page.getByLabel('Sammlung', { exact: true }).selectOption({ label: 'Nordwacht (2)' });
    await press(page, 'Alle auswählen');
    await pick(page, 'Mit Auswahl', 'Vergleichen');
    await page.getByText(/von \d+ gemeinsamen Eigenschaften haben verschiedene Stufen/).waitFor();
    const count = (await stored(page)).map(c => c.results), different = Object.keys(count[0]).filter(id => count[0][id].level !== count[1][id].level).length;
    await page.getByText(new RegExp(`^${different} von `)).waitFor();
    await unfold(page, 'Das Temperament');
    await audit(page, `${device}-vergleich`);

    await page.goto(`${base}#/manage`);
    await page.getByText('2 von 2 Figuren').waitFor();   // die Sammlung ist noch gewählt
    await press(page, 'Mehrere auswählen');
    await press(page, 'Alle auswählen');
    await pick(page, 'Mit Auswahl', 'Löschen');
    await apply(page, 'Löschen');
    await page.getByText('Auswahl gelöscht.').waitFor();
    assert.equal((await stored(page)).length, 0);
    await page.getByText('Rückgängig').click();
    await page.getByText('2 von 2 Figuren').waitFor();
  });

  test(`Verlauf und Kopie auf ${device}: eintragen, Stufe ändern, vergleichen, zurücknehmen, duplizieren`, async t => {
    const { page } = await open(t, { viewport: { width, height }, colorScheme }), figure = generateCharacter('Mira', quick), level = figure.results.H1.level > 0 ? -3 : 3, word = level > 0 ? 'wahrhaftig' : 'heuchlerisch';
    await page.evaluate(async figure => { await (await import('./src/application/characters.js')).saveNewCharacter(figure); }, figure);
    await page.goto(`${base}#/figure/${figure.id}/notes`);
    for (const title of ['Aufbruch', 'Verrat']) {
      await press(page, 'Ereignis eintragen');
      await dialog(page).getByLabel('Zeitpunkt (freiwillig)').fill('Jahr 3');
      await dialog(page).getByLabel('Titel').fill(title);
      await apply(page, 'Speichern');
      await page.getByRole('heading', { name: title }).waitFor();
      await closed(page);
    }
    await press(page, 'Stufe ändern durch Aufbruch');
    await dialog(page).getByLabel('Eigenschaft und bisheriges Adjektiv').selectOption('H1');
    await apply(page, 'Weiter');
    await dialog(page).getByText(word).click();
    await apply(page, 'Übernehmen');
    const summary = page.locator('summary').getByText(/Stufen? geändert$/);
    await summary.waitFor();
    await closed(page);
    await summary.click();
    await audit(page, `${device}-verlauf`);
    const [lived] = await stored(page);
    assert.deepEqual([lived.results.H1.level, statesOf(lived)[0]], [level, figure.dice]);

    await press(page, 'Mehr zu Aufbruch');
    await page.locator('m3e-menu-item').getByText('Nach unten').locator('visible=true').click();
    await page.waitForFunction(() => document.querySelector('.event h3').textContent === 'Verrat');
    await page.getByText('Mit dem Ausgangsprofil vergleichen').click();
    await page.getByText(/^Aufrichtigkeit: links .*, rechts /).waitFor();

    await page.getByLabel('Stand').first().selectOption({ label: 'jetzt' });
    await page.getByText(/^0 von /).waitFor();
    const older = await page.getByLabel('Stand').last().locator('option').allTextContents();
    assert.ok(older.some(text => text.endsWith('vor einer Änderung am Verlauf')));
    await page.getByLabel('Stand').last().selectOption({ index: older.length - 1 });
    await page.getByText(/^Aufrichtigkeit: links /).waitFor();

    await page.goto(`${base}#/figure/${figure.id}/notes`);
    await pick(page, 'Mehr', 'Duplizieren');
    await page.getByText('Kopie angelegt, das Original bleibt gleich.').waitFor();
    await page.getByRole('link', { name: 'Mira', exact: true }).waitFor();
    await pick(page, 'Mehr', 'Sammlungen');
    await dialog(page).getByLabel('Neue Sammlung (freiwillig)').fill('Nordwacht');
    await apply(page, 'Speichern');
    await page.getByText('Sammlungen: Nordwacht').waitFor();
    await closed(page);
    await tab(page, 'Notizen');
    await press(page, 'Mehr zu Aufbruch');
    await page.locator('m3e-menu-item').getByText('Stufen zurücknehmen').locator('visible=true').click();
    await apply(page, 'Stufen zurücknehmen');
    await summary.waitFor({ state: 'detached' });
    const all = await stored(page), copy = all.find(c => c.copyOf), original = all.find(c => c.id === figure.id);
    assert.deepEqual([copy.name, copy.dice, copy.copyOf], ['Mira (Kopie)', figure.dice, { id: figure.id, name: 'Mira' }]);
    assert.deepEqual([original.dice, original.timeline.length], [lived.dice, 2]);
  });
}
