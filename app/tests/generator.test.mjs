// Der Generator auf drei Bildschirmgrößen.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { audit, base, dialog, open, press, stored, tab } from './browser.mjs';

for (const [device, width, height, colorScheme] of [['smartphone', 360, 740, 'light'], ['tablet', 820, 1180, 'dark'], ['desktop', 1890, 900, 'light']]) {
  test(`Generator auf ${device}: würfeln, ansehen, sperren, neu würfeln, verwalten`, async t => {
    const { page } = await open(t, { viewport: { width, height }, colorScheme });
    await page.getByLabel('Name (freiwillig)').fill('Mira');
    await page.getByText(/^Vollständig/).click();
    await audit(page, `${device}-erstellen`);
    await press(page, 'Figur würfeln');
    await page.waitForFunction(() => document.querySelector('h1').textContent === 'Mira');
    await audit(page, `${device}-kurzportraet`);
    await tab(page, 'Eigenschaften');
    await page.getByText('40 Bereiche · 191 Eigenschaften · 164 Würfel · 0 gesperrt').waitFor();
    await audit(page, `${device}-figur`);
    const adjectives = await page.locator('.adjectives').textContent();
    const shown = adjectives.split(', '), names = await page.evaluate(async () => (await import('./src/domain/methods.js')).currentMethod.instruments.flatMap(i => i.traits.map(trait => trait.name)));
    assert.deepEqual(shown.map(x => x.match(/ \((.*)\)$/)[1]), names, 'alle Adjektive in der Reihenfolge der Methode');
    await page.getByText('191 von 191 gezeigt').waitFor();
    const levels = Object.values((await stored(page))[0].results).map(r => String(Math.abs(r.level)));
    // Antippen schaltet um: moderat und stark, nur stark, schwach und stark, alle, moderat und stark, nur stark, keine Auswahl = alle
    for (const [tap, chosen] of [['1', '23'], ['2', '3'], ['1', '13'], ['123', '123'], ['1', '23'], ['2', '3'], ['3', '123']]) {
      await page.locator(`m3e-filter-chip[value="${tap}"]`).click();
      await page.getByText(`${levels.filter(l => chosen.includes(l)).length} von 191 gezeigt`).waitFor();
      const lit = await page.locator('m3e-filter-chip').evaluateAll(all => all.filter(s => s.selected).map(s => s.value));
      assert.deepEqual(lit, chosen === '123' ? ['123', '1', '2', '3'] : [...chosen]);
    }
    await page.getByText('Eigenschaften in Klammern zeigen').click();
    await page.waitForFunction(() => !document.querySelector('.adjectives').textContent.includes('('));
    assert.equal(await page.locator('.adjectives').textContent(), adjectives.replaceAll(/ \([^)]*\)/g, ''));
    await page.locator('m3e-expansion-panel').getByText('das Temperament').click();
    await page.locator('summary').getByText('Würfel zu Fairness').click();
    const widths = await page.evaluate(() => ['.areas', 'm3e-expansion-panel[data-area]:not([open])', '.trait', 'm3e-expansion-panel[open]'].map(s => document.querySelector(s).getBoundingClientRect().width));
    assert.ok(widths[1] - widths[2] < 20 && widths[3] === widths[0], `zu wie eine Karte, offen volle Breite: ${widths}`);
    await press(page, 'Fairness sperren');
    await page.getByText('164 Würfel · 9 gesperrt').waitFor();
    await page.waitForFunction(() => document.activeElement.dataset.key === 'lock H2');   // der Fokus bleibt auf dem Knopf
    await page.locator('[data-key="lock H2"]').scrollIntoViewIfNeeded();
    await audit(page, `${device}-bereich`);
    const [before] = await stored(page);
    await press(page, 'Neu würfeln');
    await dialog(page).getByText('Neu gewürfelt: 155 Würfel. Gesperrt geblieben: 9.').waitFor();
    await audit(page, `${device}-vorschau`);
    assert.deepEqual((await stored(page))[0], before, 'vor dem Übernehmen ist nichts gespeichert');
    await dialog(page).getByText('Übernehmen', { exact: true }).click();
    await page.waitForFunction(async old => (await (await import('./src/application/characters.js')).listCharacters())[0].changedAt !== old, before.changedAt);
    const [after] = await stored(page);
    assert.deepEqual(after.results.H2, before.results.H2);
    for (const f of ['H1.1', 'H1.2', 'H1.5', 'H1.9', 'H2.5', 'H2.6', 'H2.7', 'H2.8', 'H2.9']) assert.equal(after.dice[f], before.dice[f]);
    assert.notDeepEqual(after.dice, before.dice);
    await page.goto(base + '#/manage');
    await page.locator('summary').getByText('Stände anzeigen (1)').click();
    await page.locator('main').getByText(/ · vor dem Neuwürfeln$/).waitFor();
    await audit(page, `${device}-verwalten`);
    await page.locator('main').getByRole('button', { name: /wiederherstellen$/ }).click();
    await page.getByText('Stände anzeigen (2)').waitFor();
    assert.deepEqual((await stored(page))[0].dice, before.dice);
  });
}
