// Phase D: Figur gezielt formen. Löser, Vorgabenlisten, Speichern mit Ursprung der Würfel und die drei Wege im Browser.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkCharacter, generateCharacter, rerollCharacter, shapeCharacter } from '../src/application/characters.js';
import { exportText, parseFile } from '../src/application/transfer.js';
import { rollDice } from '../src/domain/engine.js';
import { currentMethod as method } from '../src/domain/methods.js';
import { adjective, ARCHETYPES, levelIn, LEVELS, MBTI, openQuestions, searchAdjectives, sideFrom, solve, suggest, toDice, toList, TRAITS, withSources } from '../src/domain/shape.js';
import { audit, base, dialog, open, press, stored, tab, unfold } from './browser.mjs';

const roll = () => toList(rollDice(method, method.scopes.full));
const none = { archetype: null, shadows: false, letters: [null, null, null, null] };
const kept = (dice, wishes) => [...wishes].every(([id, { lo, hi }]) => levelIn(dice, id) >= lo && levelIn(dice, id) <= hi);

test('Jeder Archetyp und jeder MBTI-Typ ist erfüllbar und nennt nur Eigenschaften der Methode', () => {
  const ids = new Set(TRAITS.map(t => t.id));
  assert.equal(Object.keys(ARCHETYPES).length, 12);
  for (const { traits, shadows } of Object.values(ARCHETYPES)) for (const [id, level] of [...traits, ...shadows]) assert.ok(ids.has(id) && LEVELS.includes(level), id);
  for (const archetype of Object.keys(ARCHETYPES)) for (const shadows of [false, true]) for (let n = 0; n < 5; n++) {
    const rolled = roll(), wishes = withSources(new Map(), { ...none, archetype, shadows }), dice = solve(rolled, wishes);
    assert.ok(dice && kept(dice, wishes), archetype);
    assert.ok(dice.filter((v, i) => v !== rolled[i]).length < 40, `${archetype}: ändert zu viele Würfel`);
  }
  for (let n = 0; n < 16; n++) {
    const wishes = withSources(new Map(), { ...none, letters: MBTI.map((pair, i) => pair[n >> i & 1]) });
    assert.ok(kept(solve(roll(), wishes), wishes));
  }
});

test('Ohne Vorgaben bleibt der Wurf, Unmögliches wird abgelehnt, eigene Vorgaben überstehen den Wechsel des Archetyps', () => {
  const rolled = roll();
  assert.deepEqual(solve(rolled, new Map()), rolled);
  const all = new Map(TRAITS.map(({ id }) => [id, sideFrom(3)]));
  assert.equal(solve(rolled, all, { tries: 1 }), null);
  const own = new Map([['KM1', { lo: -3, hi: -3, picked: true }]]), warrior = withSources(own, { ...none, archetype: 'Krieger' });
  assert.deepEqual([warrior.get('KM1').lo, warrior.size], [-3, ARCHETYPES.Krieger.traits.length]);
  assert.deepEqual([...withSources(warrior, none).keys()], ['KM1']);
});

test('Viele Vorgaben nacheinander: Von der jetzigen Figur aus gerechnet bleiben alle erfüllt', () => {
  const rolled = roll();
  let wishes = new Map(), dice = rolled;
  for (let n = 0; n < 25; n++) {
    const [[id, level]] = suggest(wishes), next = new Map(wishes).set(id, { lo: level, hi: level }), found = solve(rolled, next, { tries: 1, start: dice });
    if (found) [wishes, dice] = [next, found];
    assert.ok(kept(dice, wishes));
  }
  assert.ok(wishes.size > 15);
});

test('Vorschläge: zwölf, höchstens einer je Bereich, beide Seiten gleich oft, nichts Gewähltes. Suche und Fragen', () => {
  const wishes = new Map(TRAITS.filter(t => t.id !== 'H1').slice(0, 24).map(t => [t.id, sideFrom(1)])), areaOf = id => method.instruments.find(i => i.traits.some(t => t.id === id)).id;
  for (let n = 0; n < 50; n++) {
    const found = suggest(wishes);
    assert.deepEqual([found.length, new Set(found.map(([id]) => areaOf(id))).size, found.filter(([, l]) => l > 0).length], [12, 12, 6]);
    assert.ok(found.every(([id, level]) => !wishes.has(id) && LEVELS.includes(level)));
  }
  assert.equal(adjective(...searchAdjectives('ehrlich')[0]), 'ehrlich');
  assert.deepEqual([openQuestions(new Map()).length, openQuestions(wishes).length, new Set(openQuestions(new Map())).size], [60, 36, 60]);
});

test('Der Ursprung geänderter Würfel übersteht Sicherung und Einlesen und verschwindet beim Neuwürfeln', () => {
  const rolled = roll(), dice = solve(rolled, new Map([['H1', levelIn(rolled, 'H1') > 0 ? sideFrom(-3) : sideFrom(3)]]));
  const character = shapeCharacter('Mira', toDice(rolled), toDice(dice)), changed = Object.keys(character.origin);
  assert.ok(changed.length > 0 && changed.every(f => character.origin[f] !== character.dice[f]));
  assert.deepEqual({ ...character.dice, ...character.origin }, toDice(rolled));
  assert.deepEqual(checkCharacter(parseFile(exportText([character])).characters[0]).origin, character.origin);
  assert.deepEqual(Object.keys(rerollCharacter(character, [changed[0]]).origin), changed.slice(1));
  const { origin, ...old } = generateCharacter('Alt', [1]);
  assert.deepEqual([origin, checkCharacter(old).origin], [{}, {}]);
  for (const bad of [{ [changed[0]]: 7 }, { [changed[0]]: character.dice[changed[0]] }, { X: 1 }, [1]]) assert.throws(() => checkCharacter({ ...character, origin: bad }), { key: 'error.character.damaged' });
});

for (const [device, width, height, colorScheme] of [['smartphone', 360, 740, 'dark'], ['tablet', 800, 1100, 'light'], ['desktop', 1280, 800, 'light']]) {
  test(`Figur formen auf ${device}: Baukasten, Mischpult, Entweder oder, speichern`, async t => {
    const { page } = await open(t, { path: '#/create', viewport: { width, height }, colorScheme }), chip = name => page.locator('m3e-filter-chip').getByText(name, { exact: true });
    const search = page.getByLabel('Adjektiv suchen'), hits = page.locator('m3e-list-action'), pills = page.locator('.pill'), wishes = page.locator('.shaped');
    await page.getByRole('link', { name: 'Figur gezielt formen' }).click();
    await page.locator('.way').nth(2).waitFor();
    assert.deepEqual(await page.locator('.way strong').allTextContents(), ['Entweder oder', 'Baukasten', 'Mischpult']);
    await audit(page, `${device}-formen-auswahl`);

    await page.locator('.way').nth(1).click();
    assert.equal(await page.locator('.letters').isVisible(), false);
    await chip('E').click();
    await page.getByText('Extraversion:').waitFor();
    await chip('I').click();
    await page.getByText('Introversion:').waitFor();
    assert.equal(await page.locator('.letters dt').count(), 1);
    await search.click();
    await hits.nth(11).waitFor();
    await search.fill('ehrlich');
    await page.waitForFunction(() => document.querySelector('m3e-list-action')?.textContent.startsWith('ehrlich'));
    await hits.first().click();
    await pills.getByText('ehrlich').waitFor();
    assert.deepEqual([await search.inputValue(), await hits.count(), await wishes.count()], ['', 0, 4]);
    assert.equal(await page.getByRole('button', { name: 'Suche leeren' }).isVisible(), false, 'kein X bei leerer Suche');
    await search.click();   // die Liste liegt über den Pillen und allem, was darunter folgt
    await hits.nth(11).waitFor();
    await page.waitForFunction(() => document.querySelector('.dropdown').getBoundingClientRect().bottom <= document.querySelector('main').getBoundingClientRect().bottom + 1);   // ganz im Bild
    assert.ok(await page.evaluate(() => {
      const box = document.querySelector('.dropdown').getBoundingClientRect(), pill = document.querySelector('.pill').getBoundingClientRect(), x = box.left + box.width / 2;
      return box.top < pill.top && [box.top + 10, pill.top + 5, box.bottom - 10].every(y => document.elementFromPoint(x, y)?.closest('.dropdown'));
    }), 'nichts verdeckt die Vorschläge');
    await audit(page, `${device}-formen-vorschlaege`);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.dropdown').isVisible(), false);
    await search.click();
    await hits.nth(11).waitFor();
    await chip('Krieger').click();
    assert.equal(await page.locator('.dropdown').isVisible(), false, 'ein Klick daneben schließt');
    await page.getByText('Der Krieger setzt sich ein Ziel').waitFor();
    assert.deepEqual([await pills.count(), await wishes.count()], [1, 15]);
    const boxOf = title => page.locator('m3e-card').filter({ has: page.getByRole('heading', { name: title, exact: true }) }).boundingBox();
    if (device === 'desktop') assert.ok((await boxOf('Figur speichern')).y < 400, 'Speichern steht oben neben den Reglern');
    await audit(page, `${device}-formen-baukasten`);
    await page.getByRole('button', { name: 'ehrlich entfernen' }).click();
    assert.deepEqual([await pills.count(), await wishes.count()], [0, 14]);

    await page.getByText('Andere Art wählen').click();
    await page.locator('.way').nth(2).click();
    const thumb = page.locator('m3e-slider-thumb').first(), before = await thumb.getAttribute('aria-valuetext'), up = before !== 'wahrhaftig';
    await thumb.focus();
    await page.keyboard.press(up ? 'ArrowRight' : 'ArrowLeft');
    await page.waitForFunction(old => document.querySelector('m3e-slider-thumb').getAttribute('aria-valuetext') !== old, before);
    await page.locator('.shaped.set').getByText('Aufrichtigkeit').waitFor();
    const track = await page.locator('m3e-slider').first().boundingBox();
    await page.locator('m3e-slider').first().hover();
    await page.mouse.down();
    await page.mouse.move(track.x + 3, track.y + track.height / 2, { steps: 4 });
    await page.mouse.up();
    assert.equal(await thumb.getAttribute('aria-valuetext'), 'heuchlerisch', 'mit der Maus gezogen');
    const levels = [], level = () => page.locator('.segments .steps').first().getAttribute('data-level');
    for (let i = 0; i < 6; i++) { levels.push(await level()); await page.keyboard.press('ArrowRight'); }
    assert.deepEqual(levels, ['-3', '-2', '-1', '1', '2', '3'], 'Tasten springen über die Mitte');
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft');
    assert.equal(await level(), '-3', 'und zurück');
    /** Abstand zwischen der Mitte des sichtbaren Kreises, 7 px im Segment, und dem durchsichtigen Griff. */
    const apart = await page.evaluate(() => { const at = document.querySelector('.segments .at').getBoundingClientRect(), grip = document.querySelector('m3e-slider-thumb').getBoundingClientRect(); return Math.abs(at.left + 7 - (grip.left + grip.right) / 2); });
    assert.ok(apart < 4, `Kreis und Griff liegen ${apart} px auseinander`);
    await audit(page, `${device}-formen-mischpult`);

    await page.getByText('Andere Art wählen').click();
    await page.locator('.way').nth(0).click();
    await page.getByLabel('Anzahl, 1 bis').fill('3');
    await press(page, 'Starten');
    await page.getByText('Frage 1 von 3').waitFor();
    await audit(page, `${device}-formen-frage`);
    if (device === 'desktop') {
      const [question, save, effects] = [await boxOf('Frage 1 von 3: Fairness'), await boxOf('Figur speichern'), await boxOf('Das ändert sich mit')];
      assert.ok(save.y - question.y - question.height < 20 && save.x === question.x && save.x + save.width < effects.x, 'Speichern steht direkt unter der Frage, links neben den Folgen');
    }
    for (const n of [1, 2, 3]) {
      await page.getByText(`Frage ${n} von 3`).waitFor();
      await press(page, 'Egal, würfeln');
    }
    await page.getByText('Deine Figur ist jetzt').waitFor();
    await press(page, 'Neu würfeln, Vorgaben behalten');
    await page.getByLabel('Name (freiwillig)').fill('Mira');
    await press(page, 'Speichern und ansehen');
    await page.locator('m3e-tab').first().waitFor();
    const [character] = await stored(page);
    assert.deepEqual([character.name, character.results.H1.level, Object.keys(character.results).length], ['Mira', -3, 191]);
    assert.ok(character.results.KM1.level >= 2, 'Archetyp blieb beim Wechsel erhalten');
    await tab(page, 'Eigenschaften');
    await page.getByText(`${Object.keys(character.origin).length} nach dem Wurf geändert`).waitFor();

    await page.goto(`${base}#/shape/kit`);
    await page.getByText('Noch keine. Wähle').waitFor();
    await chip('Narr').click();
    await wishes.nth(12).waitFor();
    await press(page, 'Vorgaben löschen');
    await dialog(page).getByText('Vorgaben löschen', { exact: true }).click();
    await page.getByText('Noch keine. Wähle').waitFor();
  });
}

test('Bei den Würfeln einer Eigenschaft steht, was zuerst gewürfelt war', async t => {
  const { page } = await open(t);
  const id = await page.evaluate(async () => {
    const { shapeCharacter, saveNewCharacter } = await import('./src/application/characters.js'), { rollDice } = await import('./src/domain/engine.js'), { currentMethod: m } = await import('./src/domain/methods.js');
    const rolled = { ...rollDice(m, m.scopes.full), 'H1.1': 2 }, figure = shapeCharacter('Mira', rolled, { ...rolled, 'H1.1': 5 });
    await saveNewCharacter(figure);
    return figure.id;
  });
  await page.goto(`${base}#/figure/${id}/traits`);
  await unfold(page, 'Das Temperament');
  await page.getByText('Würfel zu Aufrichtigkeit').click();
  await page.getByText('Augenzahl 5, nach dem Wurf geändert, gewürfelt war 2').waitFor();
});
