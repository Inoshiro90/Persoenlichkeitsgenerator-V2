// Prüft Würfeln und Berechnen ohne Browser.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { exportText, parseFile } from '../src/application/transfer.js';
import { calculateCharacter, checkCharacter, generateCharacter, rerollCharacter } from '../src/application/characters.js';
import { calculate, checkMethod, dependents, fieldsOf, lockedFields, ownFields, rollDice, rollDie, traitsOf } from '../src/domain/engine.js';
import { chooseSentences, currentMethod, describe, descriptionLines, getMethod, sentenceCount } from '../src/domain/methods.js';
import texts2 from '../src/domain/texts-2.js';

const method = currentMethod, { quick, balanced, full } = method.scopes;
// Erzeugt aus den Originaldateien, nie an die App anpassen
const reference = async version => JSON.parse(await readFile(new URL(`reference-${version}.json`, import.meta.url), 'utf8'));
const COUNT = { 1: 190, 2: 191 };
const compact = results => Object.fromEntries(results.map(r => [r.id, [r.parts.map(p => p.value), r.sum, r.level]]));

for (const version of [1, 2]) for (const { name, dice, results } of await reference(version)) {
  test(`Methode ${version}, Referenz ${name}: alle ${COUNT[version]} Eigenschaften, auch in kleineren Umfängen`, () => {
    const method = getMethod(version);
    assert.equal(Object.keys(results).length, COUNT[version]);
    assert.deepEqual(compact(calculate(method, full, dice)), results);
    for (const scope of [quick, balanced, [39]]) {
      for (const [id, result] of Object.entries(compact(calculate(method, scope, dice)))) assert.deepEqual(result, results[id]);
    }
  });
}

test('Umfänge haben die geprüften Größen', () => {
  const sizes = m => [quick, balanced, full].map(s => [s.length, traitsOf(m, s).length, fieldsOf(m, s).length]);
  assert.deepEqual(sizes(getMethod(1)), [[3, 40, 75], [13, 90, 135], [40, 190, 164]]);
  assert.deepEqual(sizes(getMethod(2)), [[3, 40, 75], [13, 91, 135], [40, 191, 164]]);
});

test('Methode 2 ändert gegenüber Methode 1 nur die Moral', () => {
  const others = m => traitsOf(m, full).filter(t => !/^M\d$/.test(t.id));
  assert.deepEqual(others(getMethod(2)), others(getMethod(1)));
  assert.deepEqual(getMethod(2).fields.toSorted(), getMethod(1).fields.toSorted());
});

test('Figuren der Methode 1 behalten Ergebnisse, Texte und Erzählregeln', async () => {
  const [{ dice, results }] = await reference(1);
  const old = { id: 'alt', name: 'Alt', createdAt: 1, methodVersion: 1, instruments: full, dice, results: Object.fromEntries(Object.entries(results).map(([id, [, sum, level]]) => [id, { sum, level }])) };
  const checked = checkCharacter(old);
  assert.deepEqual([checked.methodVersion, checked.narrative.version, checked.results], [1, 1, old.results]);
  assert.equal(describe(1, 'M2', 2).short, 'gerechtigkeitsliebend');
  assert.equal(describe(2, 'M2', 2).short, 'besitzkritisch');
  assert.throws(() => checkCharacter({ ...old, narrative: { version: 2, edits: {}, own: [], log: [] } }), { key: 'error.character.damaged' });
  assert.throws(() => checkCharacter({ ...old, narrative: null }), { key: 'error.character.damaged' });
});

test('Neue Figuren verteilen sich gleichmäßig auf die Kernsätze, jeder behält seinen eigenen Zusatz', () => {
  const seen = { 1: {}, '-1': {} }, longs = new Map();
  for (let i = 0; i < 4000; i++) {
    const calculated = calculate(method, [6], rollDice(method, [6])), [{ id, level }] = calculated;
    const text = describe(2, id, level, chooseSentences(2, calculated)[id]), counts = seen[Math.sign(level)],
      n = chooseSentences(2, calculated)[id], key = `${level} ${n}`;
    counts[n] = (counts[n] ?? 0) + 1;
    assert.equal(longs.get(key) ?? text.long, text.long);
    longs.set(key, text.long);
  }
  for (const counts of Object.values(seen)) {
    assert.equal(Object.keys(counts).length, 10);
    assert.ok(Object.values(counts).every(n => n > 120 && n < 290), JSON.stringify(counts));   // erwartet rund 200
  }
});

/** Zeigt vorübergehend auf jeder Seite einen Kernsatz mehr. */
function withMoreSentences(fn) {
  const sides = Object.values(texts2).flat();
  sides.forEach(side => side[1].push(['Neu.', 'a.', 'b.', 'c.']));
  try { return fn(); } finally { sides.forEach(side => side[1].pop()); }
}
const shown = ({ methodVersion, results, sentences }) => Object.entries(results).map(([id, { level }]) => describe(methodVersion, id, level, sentences[id]).long);

test('Figuren ohne gemerkte Kernsätze bekommen genau die, die sie bisher zeigten, auch wenn inzwischen Sätze dazugekommen sind', async () => {
  // sentences-before.json stammt aus der App vor Phase A, nie anpassen
  const before = JSON.parse(await readFile(new URL('sentences-before.json', import.meta.url), 'utf8'));
  for (const version of [1, 2]) for (const [n, { dice, results }] of (await reference(version)).entries()) {
    const old = { id: 'alt', name: 'Alt', createdAt: 1, methodVersion: version, instruments: full, dice, results: Object.fromEntries(Object.entries(results).map(([id, [, sum, level]]) => [id, { sum, level }])) };
    for (const formatVersion of [1, 2]) {
      const [raw] = parseFile(JSON.stringify({ ...JSON.parse(exportText([old])), formatVersion })).characters;
      for (const checked of [checkCharacter(raw), withMoreSentences(() => checkCharacter(raw))]) assert.deepEqual(Object.values(checked.sentences), before[version][n]);
    }
  }
});

test('Ein zusätzlicher Kernsatz ändert keine Figur, Sicherungen im Format 3 behalten jede Wahl', () => {
  const figure = generateCharacter('Test', full), before = shown(figure);
  figure.sentences.H1 = (figure.sentences.H1 + 1) % sentenceCount(2, 'H1', figure.results.H1.level);
  const after = shown(figure);
  assert.equal(after.filter((text, i) => text !== before[i]).length, 1);
  withMoreSentences(() => {
    assert.deepEqual(shown(figure), after);
    assert.deepEqual(checkCharacter(parseFile(exportText([figure])).characters[0]), JSON.parse(JSON.stringify(figure)));
  });
});

test('Neuwürfeln behält den Kernsatz auf derselben Seite und wählt beim Seitenwechsel einen neuen', () => {
  let kept = 0, switched = 0;
  for (let i = 0; i < 200; i++) {
    const base = generateCharacter('Test', [6]), next = rerollCharacter(base, Object.keys(base.dice).slice(0, 4));
    if (base.results.S1.level * next.results.S1.level > 0) { kept++; assert.equal(next.sentences.S1, base.sentences.S1); } else {
      switched++;
      assert.deepEqual(next.sentences, chooseSentences(2, calculate(method, [6], next.dice)));
    }
  }
  assert.ok(kept > 20 && switched > 20, `${kept} ${switched}`);
});

test('Stufengrenzen', () => {
  const trait = traitsOf(method, [6])[0];   // neun Felder, jede Summe von 9 bis 54 einstellbar
  const levels = [9, 24, 25, 28, 29, 31, 32, 34, 35, 38, 39, 54].map(target => {
    let rest = target - 9;
    const dice = Object.fromEntries(trait.fields.map(ref => {
      const value = 1 + Math.min(5, rest);
      rest -= value - 1;
      return [ref.replace('-', ''), ref.startsWith('-') ? 7 - value : value];
    }));
    const [result] = calculate(method, [6], dice);
    assert.equal(result.sum, target);
    return result.level;
  });
  assert.deepEqual(levels, [-3, -3, -2, -2, -1, -1, 1, 1, 2, 2, 3, 3]);
});

test('Jedes Feld wird einmal gewürfelt und ändert genau seine Eigenschaften', () => {
  let rolls = 0;
  const dice = rollDice(method, full, () => ++rolls % 5 + 1);
  assert.equal(rolls, 164);
  const before = calculate(method, full, dice);
  for (const field of method.fields) {
    const after = calculate(method, full, { ...dice, [field]: dice[field] + 1 });
    const changed = after.filter((r, i) => r.sum !== before[i].sum);
    assert.deepEqual(changed.map(r => r.id), dependents(method, full, [field]).map(t => t.id));
    for (const r of changed) assert.equal(r.sum - before.find(b => b.id === r.id).sum, r.parts.find(p => p.field === field).mirrored ? -1 : 1);
  }
});

test('Der Würfel ist gleich verteilt', t => {
  const bytes = Array.from({ length: 256 }, (_, i) => 255 - i), counts = {};
  t.mock.method(crypto, 'getRandomValues', array => { array[0] = bytes.shift(); return array; });
  while (bytes.length) { const n = rollDie(); counts[n] = (counts[n] ?? 0) + 1; }
  assert.deepEqual(counts, { 1: 42, 2: 42, 3: 42, 4: 42, 5: 42, 6: 42 });
});

test('Ungültige Methoden werden mit Grund abgelehnt', () => {
  const broken = change => { const m = structuredClone(method); change(m, m.instruments[0].traits); return () => checkMethod(m); };
  assert.throws(broken((m, t) => { t[0].fields[0] = 'H9.9'; }), /H1: „H9\.9“ ist kein Feld/);
  assert.throws(broken((m, t) => { t[0].fields[0] = 'H2'; t[1].fields[0] = '-H1'; }), /H1: „H2“ ist kein Feld.*H2: „H1“ ist kein Feld/);   // Zyklus
  assert.throws(broken((m, t) => { t[0].fields[0] = '-H1.2'; }), /H1: braucht neun verschiedene Felder/);
  assert.throws(broken((m, t) => { t[1].id = 'H1'; }), /H1: Eigenschaft doppelt/);
  assert.throws(broken(m => { m.fields.push('X9.9'); }), /X9\.9: Feld wird nicht benutzt/);
  assert.throws(broken(m => { m.fields.push('H1.1'); }), /Feld doppelt/);
  assert.throws(broken(m => { m.instruments[1].id = 1; }), /Instrument doppelt/);
  assert.throws(broken(m => { m.scopes.quick.push(41); }), /quick: Instrument 41 fehlt/);
  assert.throws(broken(m => { m.levels[1].min = 26; }), /lückenlos/);
});

test('Methode und Würfel lassen sich nicht nachträglich ändern', () => {
  const { dice } = generateCharacter('Test', quick);
  assert.throws(() => { dice['H1.1'] = 1; }, TypeError);
  assert.throws(() => { method.instruments[0].traits[0].fields[0] = 'H1.2'; }, TypeError);
});

test('Beschädigte Figuren werden erkannt', () => {
  const figure = generateCharacter('Test', quick, () => 3);
  assert.equal(figure.methodVersion, currentMethod.version);
  assert.equal(calculateCharacter(figure).length, 40);
  const key = change => { const f = structuredClone(figure); change(f); try { calculateCharacter(f); } catch (e) { return e.key; } };
  assert.equal(key(f => { f.dice['H1.1'] = 4; }), 'error.character.damaged');
  assert.equal(key(f => { f.dice['H1.1'] = 7; }), 'error.character.damaged');
  assert.equal(key(f => { delete f.dice['H1.1']; }), 'error.character.damaged');
  assert.equal(key(f => { f.results.H1.level = 3; }), 'error.character.damaged');
  assert.equal(key(f => { f.results.XX = { sum: 9, level: -3 }; }), 'error.character.damaged');
  assert.equal(key(f => { f.instruments = []; }), 'error.character.damaged');
  assert.equal(key(f => { f.instruments.push(99); }), 'error.character.damaged');
  assert.equal(key(f => { f.methodVersion = 3; }), 'error.character.method');
});

test('Neuwürfeln: nur gewünschte und ungesperrte Felder, abhängige Eigenschaften folgen', () => {
  const base = { ...generateCharacter('Test', full, () => 3), locks: ['H1', 'E1.5'] }, before = structuredClone(base);
  const held = [...ownFields(method.instruments[0].traits[0]), 'E1.5'];
  assert.deepEqual([...lockedFields(method, base.locks)].sort(), held.toSorted());
  const all = rerollCharacter(base, method.fields, () => 6);
  assert.equal(all.rolled.length, 154);
  assert.equal(all.locked, 10);
  for (const f of method.fields) assert.equal(all.dice[f], held.includes(f) ? 3 : 6);
  assert.deepEqual(all.results.H1, base.results.H1);
  const one = rerollCharacter(base, ['E1.6'], () => 6);
  assert.deepEqual(one.changes.map(c => c.id), dependents(method, full, ['E1.6']).map(t => t.id));
  assert.equal(calculateCharacter({ ...base, ...one }).length, 191);
  assert.deepEqual(rerollCharacter(base, ['H1.1', 'E1.5'], () => 6).rolled, []);
  assert.deepEqual(base, before);
});

test('Entsperren einer Eigenschaft lässt gemeinsame Felder einer anderen gesperrt', () => {
  const [h1, h2] = method.instruments[0].traits;
  assert.ok(ownFields(h1).some(f => ownFields(h2).includes(f)));
  assert.deepEqual([...lockedFields(method, ['H1', 'H2'].filter(l => l !== 'H2'))].sort(), ownFields(h1).toSorted());
});

test('Fremde Figuren werden vollständig geprüft', () => {
  const good = JSON.parse(JSON.stringify({ ...generateCharacter('Test', quick), locks: ['H1', 'H1.7'] }));
  assert.deepEqual(checkCharacter({ ...good, fremd: 1 }), good);
  for (const change of [f => { f.id = '../x'; }, f => { f.name = ' '; }, f => { f.name = 'x'.repeat(81); }, f => { f.createdAt = 'gestern'; }, f => { f.locks = ['KB1']; }, f => { f.locks = ['H1', 'H1']; },
    f => { f.dice['KB1.1'] = 3; }, f => { f.dice['H1.1'] = '3'; }, f => { f.instruments = 'alle'; }, f => { f.instruments = [1, 1]; }, f => { f.results = null; }, f => { f.results.H1.sum++; },
    f => { f.sentences = null; }, f => { delete f.sentences.H1; }, f => { f.sentences.H1 = -1; }, f => { f.sentences.H1 = '1'; }, f => { f.sentences.XX = 0; }]) {
    const bad = structuredClone(good);
    change(bad);
    assert.throws(() => checkCharacter(bad), { key: 'error.character.damaged' }, String(change));
  }
  for (const bad of [null, 5, 'x', []]) assert.throws(() => checkCharacter(bad), { key: 'error.character.damaged' });
  assert.throws(() => checkCharacter({ ...good, methodVersion: 3 }), { key: 'error.character.method' });
  assert.throws(() => checkCharacter({ ...good, sentences: { ...good.sentences, H1: 99 } }), { key: 'error.character.method' });   // Satz aus einer neueren App
  const file = change => JSON.stringify({ format: 'persoenlichkeitsgenerator', formatVersion: 1, characters: [], ...change });
  assert.deepEqual(parseFile(file()), { characters: [], presets: [], collections: [] });
  assert.throws(() => parseFile(file().slice(5)), { key: 'error.import.json' });
  for (const bad of ['null', '[]', file({ format: 'x' }), file({ characters: {} }), file({ formatVersion: '1' })]) assert.throws(() => parseFile(bad), { key: 'error.import.format' });
  assert.throws(() => parseFile(file({ formatVersion: 8 })), { key: 'error.import.newer' });
});

for (const version of [1, 2]) test(`Methode ${version}: jede Eigenschaft hat auf jeder Stufe eigene Texte`, () => {
  const short = new Set(), medium = new Set(), method = getMethod(version);
  for (const { id } of traitsOf(method, full)) for (const { level } of method.levels) {
    const text = describe(version, id, level, 0);
    short.add(text.short);
    assert.ok(text.medium && text.long && text.medium !== text.long, id);
    medium.add(text.medium);
    assert.deepEqual(descriptionLines(text, 'long'), [...(version === 1 && /^M\d$/.test(id) ? [] : [text.medium]), `„${text.long}“`]);
    assert.deepEqual([descriptionLines(text, 'medium'), descriptionLines(text, 'short')], [[text.medium], []]);
    // Mittel hängt nur an der Stufe, nicht am gewählten Kernsatz. Nur die alte Moral hat keine eigenen mittleren Sätze
    if (version === 2 || !/^M\d$/.test(id)) assert.equal(describe(version, id, level, 1).medium, text.medium);
  }
  assert.equal(short.size, 6 * COUNT[version]);
  if (version === 2) assert.equal(medium.size, 6 * COUNT[version]);
  assert.deepEqual([describe(version, 'KB1', 1).short, describe(version, 'KB1', -3).short], ['ehrliebend', 'ehrlos']);
});
