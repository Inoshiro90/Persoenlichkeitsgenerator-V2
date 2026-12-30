// Erzähltexte einer Figur.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { audit, base, dialog, open, root, stored, unfold } from './browser.mjs';

for (const [device, width, height, colorScheme] of [['smartphone', 360, 740, 'dark'], ['tablet', 820, 1180, 'light'], ['desktop', 1890, 900, 'dark']]) {
  test(`Analyse auf ${device}: begründen, filtern, bearbeiten, aussortieren, ergänzen, protokollieren`, async t => {
    const { page } = await open(t, { viewport: { width, height }, colorScheme });
    // Feste Würfel aus der Beispielfigur, damit immer dieselben Texte entstehen
    const { dice } = JSON.parse(await readFile(join(root, 'tests/reference-2.json'), 'utf8'))[0];
    const id = await page.evaluate(async dice => {
      const { generateCharacter, saveNewCharacter } = await import('./src/application/characters.js'), { currentMethod } = await import('./src/domain/methods.js');
      const values = currentMethod.fields.map(f => dice[f]), figure = generateCharacter('Mira', currentMethod.scopes.full, () => values.shift());
      await saveNewCharacter(figure);
      return figure.id;
    }, dice);
    await page.goto(`${base}#/analyse/${id}`);   // Adresse bis Version 0.6
    await page.waitForFunction(() => document.querySelector('h1').textContent === 'Mira');
    assert.ok(page.url().endsWith(`#/figure/${id}/texts`));
    await audit(page, `${device}-analyse`);
    const panel = page.locator('m3e-expansion-panel[data-area=motive]'), texts = panel.locator('.narrative'), [before] = await stored(page);
    await unfold(page, 'Motive');
    await panel.locator('summary').first().click();
    await panel.getByText(/^Eine der auffälligsten von 20 Eigenschaften/).first().waitFor();
    await panel.locator('summary').first().scrollIntoViewIfNeeded();
    await audit(page, `${device}-begruendung`);
    const all = await texts.count(), first = await texts.first().textContent();

    const press2 = name => panel.locator('m3e-button').getByText(name, { exact: true }).first().click();
    await press2('Text ändern');
    await page.getByLabel('Text', { exact: true }).fill('Zeile eins\nZeile <b>zwei</b>');
    await audit(page, `${device}-text`);
    const field = await page.locator('m3e-dialog textarea').boundingBox();
    assert.ok(field.width >= Math.min(700, width - 160), `Eingabefeld nutzt den Platz: ${field.width}`);
    await dialog(page).getByText('Speichern', { exact: true }).click();
    await panel.getByText('von dir bearbeitet').first().waitFor();
    assert.equal(await texts.first().textContent(), 'Zeile eins\nZeile <b>zwei</b>');
    await panel.getByText(`Automatischer Text: ${first}`).waitFor();
    await page.waitForFunction(() => !document.querySelector('m3e-dialog'));
    await press2('Zurücksetzen');
    await page.waitForFunction(text => document.querySelector('.narrative').textContent === text, first);
    await press2('Passt nicht');
    await page.waitForFunction(n => document.querySelectorAll('.narrative').length === n, all);   // die nächste Eigenschaft rückt nach
    await page.locator('summary').getByText('Aussortierte Texte (1)').click();
    await page.getByText('Motive · als unpassend markiert').waitFor();
    await page.locator('m3e-button').getByText('Wieder aufnehmen').click();
    await page.waitForFunction(n => document.querySelectorAll('.narrative').length === n, all);

    await press2('Eigenen Text ergänzen');
    await page.getByLabel('Text', { exact: true }).fill('Ganz eigener Gedanke.');
    await dialog(page).getByText('Speichern', { exact: true }).click();
    await panel.getByText('von dir ergänzt').waitFor();
    await page.locator('m3e-button-segment[value=strong]').click();
    await page.getByText(/weniger passende nicht gezeigt/).waitFor();
    assert.deepEqual([...new Set((await panel.locator('.narrative + .meta').allTextContents()).map(x => x.split(' · ')[0]))].sort(), ['Passt sehr gut', 'von dir ergänzt']);
    await page.locator('summary').getByText(/^Ungewöhnlich/).click();
    await page.locator('summary').getByText(/^Typisch/).click();
    await page.locator('summary').getByText('Änderungen (5)').click();
    await page.getByText('Auf den automatischen Text zurückgesetzt').scrollIntoViewIfNeeded();
    await audit(page, `${device}-protokoll`);

    const [after] = await stored(page);
    assert.deepEqual([after.dice, after.results, after.locks], [before.dice, before.results, before.locks], 'Erzähltexte ändern nichts Gewürfeltes');
    assert.deepEqual([after.narrative.own.map(o => o.text), after.narrative.edits], [['Ganz eigener Gedanke.'], {}]);
    await panel.locator('summary').getByText('Bearbeiten', { exact: true }).click();
    await press2('Löschen');
    await page.locator('m3e-snackbar').getByText('Rückgängig').click();
    await panel.getByText('Ganz eigener Gedanke.').waitFor();
    await page.goto(`${base}#/analyse/fehlt`);
    await page.getByText('Diese Figur gibt es auf diesem Gerät nicht.').waitFor();
    await page.goto(`${base}#/analyse`);
    await page.locator('m3e-list-action').getByText('Mira').waitFor();
  });
}
