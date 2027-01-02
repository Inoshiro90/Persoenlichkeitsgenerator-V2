// Prüft Erzählregeln, Evidenzstufen, Zusammenhänge und redaktionelle Änderungen ohne Browser.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { checkCharacter, generateCharacter } from '../src/application/characters.js';
import { documentText } from '../src/application/document.js';
import { changeNarrative, checkNarrative, emptyNarrative, narrativeEntries, newerRules, TEXT_MAX, visibleEntries } from '../src/application/narrative.js';
import { connections, related } from '../src/domain/analysis.js';
import { calculate, rollDice, traitsOf } from '../src/domain/engine.js';
import { currentMethod as method, getMethod } from '../src/domain/methods.js';
import { answers, derive, getRules, rulesFor } from '../src/domain/narrative.js';
import { portrait } from '../src/domain/portrait.js';
import CLASHES, { clash } from '../src/domain/clashes.js';
import similar from '../src/domain/similar-2.js';

const { quick, balanced, full } = method.scopes, start = () => ({ ...emptyNarrative(method.version), version: 4 });   // Regeltexte aller Rubriken gibt es bis Version 4
const levels = values => Object.fromEntries(Object.entries(values).map(([id, level]) => [id, { level }]));
const rule = (support = '') => ({ speculative: ['growth'], rules: [{ id: 'T1', category: 'motive', when: [{ id: 'U1', side: 1 }, { id: 'X3', side: -1 }],
  support: support ? support.split(' ').map(id => ({ id, side: 1 })) : [], text: 'x' }] });
const evidence = (values, support) => derive(rule(support), levels(values))[0]?.evidence;

for (const [version, number] of [[1, 3], [2, 4], [1, 5], [2, 6], [1, 7], [2, 8], [1, 9], [2, 10], [1, 11], [2, 12], [1, 13], [2, 14], [1, 15], [2, 16], [1, 17], [2, 18], [1, 19], [2, 20], [1, 21], [2, 22], [1, 23], [2, 24], [1, 25], [2, 26], [1, 27], [2, 28]]) test(`Regelwerk ${number}: nur vorhandene Eigenschaften, eindeutige Kennungen, Sprachregeln`, () => {
  const method = getMethod(version), rules = getRules(number);
  const ids = new Set(traitsOf(method, full).map(trait => trait.id)), all = rules.rules;
  assert.equal(new Set(all.map(r => r.id)).size, all.length);
  assert.equal(new Set(all.map(r => r.text)).size, all.length);
  for (const { id, category, when, support, text } of all) {
    const used = [...when, ...support].map(r => r.id);
    assert.ok(rules.categories.includes(category), id);
    assert.ok(when.length && used.every(u => ids.has(u)) && new Set(used).size === used.length, id);
    assert.ok(/[.]$/.test(text) && !/mensch/i.test(text), id);
  }
  for (const scope of [quick, balanced, full]) {   // jeder Umfang kann jede Rubrik füllen
    const own = new Set(traitsOf(method, scope).map(trait => trait.id));
    for (const c of rules.categories.filter(c => !rules.sections?.[c] && !rules.retired?.includes(c))) assert.ok(all.some(r => r.category === c && r.when.every(w => own.has(w.id))), c);
  }
});

test('Evidenzstufen folgen Ausprägung und Bestätigung', () => {
  assert.equal(evidence({ U1: 2, X3: -2 }), 'plausible');
  assert.equal(evidence({ U1: 1, X3: -3 }), 'possible');
  assert.equal(evidence({ U1: 2, X3: 1 }), undefined);
  assert.equal(evidence({ U1: 3 }), undefined, 'nicht gewürfelt');
  assert.equal(evidence({ U1: 2, X3: -2, DO: 2 }, 'DO'), 'strong');
  assert.equal(evidence({ U1: 2, X3: -2, DO: 1 }, 'DO'), 'plausible');
  assert.equal(evidence({ U1: 2, X3: -2, DO: -2 }, 'DO'), 'possible');
  assert.equal(evidence({ U1: 1, X3: -2, DO: -2 }, 'DO'), undefined, 'schwach und widersprochen');
  assert.equal(evidence({ U1: 2, X3: -2, DO: 3, LE: -2 }, 'DO LE'), 'plausible');
});

for (const [version, number] of [[1, 3], [2, 4]]) test(`Methode ${version}: Ableitungen nennen ihre Gründe und ändern keine Ergebnisse, Entwicklung bleibt Hypothese`, async () => {
  const method = getMethod(version), rules = getRules(number);
  for (const { dice } of JSON.parse(await readFile(new URL(`reference-${version}.json`, import.meta.url), 'utf8'))) {
    const results = Object.fromEntries(calculate(method, full, dice).map(r => [r.id, r])), before = structuredClone(results);
    const derived = derive(rules, results);
    assert.ok(derived.length > 0);
    for (const d of derived) {
      const { when } = rules.rules.find(r => r.id === d.id);
      assert.deepEqual(d.reasons.filter(r => r.role === 'required').map(r => [r.id, Math.sign(r.level)]), when.map(w => [w.id, w.side]));
      assert.ok(d.reasons.every(r => r.level === results[r.id].level));
      if (d.category === 'growth') assert.equal(d.evidence, 'possible');
    }
    assert.deepEqual(results, before);
  }
});

test('Zusammenhänge: gemeinsame Würfel mit Vorzeichen, nur zwischen Bereichen', () => {
  const field = (id, fields) => ({ id, fields });
  const small = { instruments: [{ id: 1, traits: [field('A', ['a', 'b', 'c', 'd', 'e']), field('B', ['a', 'b', 'c', 'd', 'e'])] }, { id: 2, traits: [field('C', ['-a', '-b', '-c', '-d', 'x']), field('D', ['a', 'b', 'c', '-d', 'e'])] }] };
  assert.deepEqual(connections(small, [1, 2], levels({ A: 2, B: -1, C: 3, D: 3 })), [{ a: 'A', b: 'C', shared: -4, expected: false }]);
  assert.deepEqual(connections(small, [1, 2], levels({ A: 2, B: 1, C: -2, D: 1 })), [{ a: 'A', b: 'C', shared: -4, expected: true }]);
});

test('Redaktion: ändern, ausblenden, zurücksetzen, ergänzen, löschen, alles im Protokoll', () => {
  const results = levels({ U1: 2 }), entry = n => narrativeEntries({ narrative: n, results }).find(e => e.id === 'M01');
  const start = Object.freeze({ ...emptyNarrative(method.version), version: 4 });
  let n = changeNarrative(start, 'edit', { id: 'M01', text: 'Neu' });
  assert.deepEqual([entry(n).text, entry(n).origin], ['Neu', 'edited']);
  n = changeNarrative(n, 'unfit', { id: 'M01' });
  assert.deepEqual([entry(n).status, visibleEntries([entry(n)], 'possible').length], ['unfit', 0]);
  n = changeNarrative(n, 'restore', { id: 'M01' });
  assert.deepEqual(n.edits, { M01: { text: 'Neu' } });
  assert.equal(visibleEntries([{ ...entry(n), evidence: 'possible' }], 'strong').length, 1, 'eigene Arbeit bleibt trotz Filter');
  const gone = narrativeEntries({ narrative: n, results: levels({ U1: -2 }) }).find(e => e.id === 'M01');
  assert.deepEqual([gone.stale, gone.text], [true, 'Neu']);
  n = changeNarrative(n, 'reset', { id: 'M01' });
  assert.deepEqual([n.edits, entry(n).origin], [{}, 'auto']);
  n = changeNarrative(n, 'add', { id: 'eigen', category: 'need', text: 'Mein Text' });
  n = changeNarrative(n, 'change', { id: 'eigen', text: 'Besser' });
  assert.deepEqual(n.own, [{ id: 'eigen', category: 'need', text: 'Besser' }]);
  n = changeNarrative(n, 'remove', { id: 'eigen' });
  assert.deepEqual([n.own, n.log.map(l => l.action), n.log.at(-1).before], [[], ['edit', 'unfit', 'restore', 'reset', 'add', 'change', 'remove'], 'Besser']);
  assert.deepEqual(start, { ...emptyNarrative(method.version), version: 4 });
  for (let i = 0; i < 250; i++) n = changeNarrative(n, i % 2 ? 'restore' : 'hide', { id: 'M01' });
  assert.equal(n.log.length, 200);
});

test('Fremde Erzähltexte werden vollständig geprüft, alte Figuren bekommen leere', () => {
  let good = changeNarrative(start(), 'edit', { id: 'M01', text: 'Neu' });
  good = changeNarrative(good, 'add', { id: 'eigen', category: 'need', text: 'Mein Text' });
  assert.deepEqual(checkNarrative({ ...good, fremd: 1 }), good);
  for (const change of [n => { n.edits = []; }, n => { n.edits.X99 = { text: 'x' }; }, n => { n.edits.M01 = {}; }, n => { n.edits.M01.text = ''; }, n => { n.edits.M01.status = 'weg'; },
    n => { n.own[0].text = 'x'.repeat(TEXT_MAX + 1); }, n => { n.own[0].id = 'M02'; }, n => { n.own[0].category = 'x'; }, n => { n.own.push(n.own[0]); }, n => { n.own = null; },
    n => { n.log[0].action = 'x'; }, n => { n.log[0].at = 'x'; }, n => { n.log[0].before = 5; }, n => { n.version = 0; }]) {
    const bad = structuredClone(good);
    change(bad);
    assert.throws(() => checkNarrative(bad), { key: 'error.character.damaged' }, String(change));
  }
  assert.throws(() => checkNarrative({ ...good, version: 99 }), { key: 'error.character.method' });
  const { narrative, ...old } = generateCharacter('Alt', quick);
  assert.deepEqual(checkCharacter(old).narrative, { ...start(), version: 2 });
});

test('Textausgabe: Filter, Kennzeichnung und unschädliches Markdown', () => {
  const character = generateCharacter('Test', [40], () => 3);
  character.narrative = changeNarrative(character.narrative, 'add', { id: 'eigen', category: 'need', text: '*fett*\n# Titel' });
  const text = (markdown, adjectives = '123', textLength = 'short') => documentText({ character, calculated: calculate(method, [40], character.dice) }, { textLength, traitNames: 'shown', adjectives, evidence: 'possible' }, markdown);
  assert.ok(text(false).includes('\n\nBedürfnisse\n\n- *fett* # Titel (von dir ergänzt)\n'));
  assert.ok(text(false).includes('\n\nAdjektive\n\n'));
  assert.ok(!text(false, '23').includes('\n\nAdjektive'), 'ohne passende Stärke entfällt der Abschnitt');
  assert.ok(text(false, '12').includes('\n\nAdjektive (schwach, moderat)\n\n'));
  assert.match(text(false, '123', 'long'), /\n- [^\n]+\)\n  [^„\n]+\n  „[^\n]+“\n/);
  assert.match(text(true, '123', 'long'), /\)  \n  [^„\n]+  \n  „[^\n]+“\n/);
  assert.ok(text(true).includes('- \\*fett\\* \\# Titel (von dir ergänzt)'));
});

test('Ausschlüsse: 3000 Zufallsfiguren ohne widersprüchliches Paar, alte Regelwerke bleiben gleich', () => {
  const rules = getRules(4), old = getRules(2), ids = new Set(rules.rules.map(r => r.id));
  assert.ok(rules.excludes.length > 0 && rules.excludes.every(pair => pair.length === 2 && pair[0] !== pair[1] && pair.every(id => ids.has(id))));
  assert.equal(new Set(rules.excludes.map(pair => pair.toSorted().join())).size, rules.excludes.length);
  let dropped = 0;
  for (let i = 0; i < 3000; i++) {
    const results = Object.fromEntries(calculate(method, full, rollDice(method, full)).map(r => [r.id, r]));
    const before = derive(old, results), after = derive(rules, results), shown = new Set(after.map(d => d.id));
    assert.deepEqual(rules.excludes.filter(pair => pair.every(id => shown.has(id))), []);
    assert.deepEqual(before.filter(d => !shown.has(d.id)).map(d => d.text).sort(), after.flatMap(d => d.displaced ?? []).sort(), 'jeder verdrängte Text ist genannt');
    dropped += before.length - after.length;
  }
  assert.ok(dropped > 0);
});

test('Von zwei Widersprüchen bleibt der besser gestützte, ein aussortierter macht dem anderen Platz', () => {
  const results = levels({ KM1: 2, V1: 2, E1: 2 }), of = narrative => narrativeEntries({ narrative, results }).map(e => [e.id, e.status]);
  assert.deepEqual(of(start()).filter(([id]) => ['S19', 'S20'].includes(id)), [['S19', undefined]]);
  assert.deepEqual(of(changeNarrative(start(), 'unfit', { id: 'S19' })).filter(([id]) => ['S19', 'S20'].includes(id)).sort(), [['S19', 'unfit'], ['S20', undefined]]);
});

test('Kurzporträt: gleiche Figur, gleiches Porträt, verschiedene Eigenschaften, Austausch wirkt nur an seinem Platz', () => {
  const area = new Map(method.instruments.flatMap(i => i.traits.map(trait => [trait.id, i.id]))), byId = new Map(traitsOf(method, full).map(trait => [trait.id, trait]));
  const show = c => portrait(method, c, calculate(method, c.instruments, c.dice), narrativeEntries(c));
  for (const scope of [quick, balanced, full, [40]]) for (let i = 0; i < 100; i++) {
    const c = { ...generateCharacter('Test', scope), narrative: start() }, { traits, texts } = show(c);
    assert.deepEqual(show(structuredClone(c)), { traits, texts });
    assert.equal(new Set(traits).size, scope[0] === 40 ? 1 : 5);
    assert.deepEqual(texts.map(x => x.category), ['motive', 'need', 'conflict', 'stress', 'social']);
    if (scope[0] === 40) continue;
    if (scope !== quick) assert.equal(new Set(traits.map(id => area.get(id))).size, 5);
    assert.ok(traits.every((a, n) => traits.slice(n + 1).every(b => !related(byId.get(a), byId.get(b)))));
    const other = traitsOf(method, scope).find(trait => !traits.includes(trait.id)).id, own = { id: 'eigen', category: 'need', text: 'Mein Text' };
    const swapped = show({ ...c, pins: { 1: other, need: 'eigen' }, narrative: changeNarrative(c.narrative, 'add', own) });
    assert.deepEqual(swapped.traits, traits.with(1, other));
    assert.equal(swapped.texts[1].entry.text, 'Mein Text');
    const late = show({ ...c, pins: { 0: traits[3], need: 'fehlt' } });   // nach dem Neuwürfeln kann eine ausgetauschte Eigenschaft ohnehin gewählt sein
    assert.equal(new Set(late.traits).size, 5);
    assert.deepEqual(late.texts, texts);
  }
});

test('Notizen und Austausch werden geprüft, ältere Figuren bekommen leere, der Textexport enthält die Notizen', () => {
  const good = { ...generateCharacter('Test', quick), notes: { role: 'Wirtin', secret: 'Kennt den Weg', text: 'Zeile 1\nZeile <b>2</b>' }, pins: { 0: 'H1', motive: 'M01' } };
  assert.deepEqual(checkCharacter(good), good);
  const { notes, pins, ...old } = good;
  assert.deepEqual([checkCharacter(old).notes, checkCharacter(old).pins], [{}, {}]);
  for (const bad of [{ notes: [] }, { notes: { fremd: 'x' } }, { notes: { role: 5 } }, { notes: { role: 'x'.repeat(101) } }, { notes: null }, { pins: { 5: 'H1' } }, { pins: { 0: 'S1' } }, { pins: { growth: 'E01' } }, { pins: { motive: '<b>' } }])
    assert.throws(() => checkCharacter({ ...good, ...bad }), { key: 'error.character.damaged' }, JSON.stringify(bad));
  const text = markdown => documentText({ character: good, calculated: calculate(method, quick, good.dice) }, { textLength: 'short', traitNames: 'shown', adjectives: '123', evidence: 'possible' }, markdown);
  assert.ok(text(false).startsWith('Test\n\nRolle\n\nWirtin\n\nGeheimnis\n\nKennt den Weg\n\nWeitere Notizen\n\nZeile 1\nZeile <b>2</b>\n\nAdjektive'));
  assert.ok(text(true).includes('Zeile \\<b\\>2\\</b\\>'));
});

for (const version of [1, 2]) test(`Methode ${version}: jede Eigenschaft gehört zu genau einem Abschnitt`, () => {
  const known = traitsOf(getMethod(version), full).map(trait => trait.id), listed = Object.values(rulesFor(version).sections).flat().filter(id => version === 2 || id !== 'M6');   // M6 gibt es erst ab Methode 2
  assert.deepEqual(listed.toSorted(), known.toSorted());
});

test('Antworten: die auffälligste Eigenschaft kommt immer vor, höchstens drei je Abschnitt, keine zwei fast gleichen', () => {
  const byId = new Map(traitsOf(method, full).map(trait => [trait.id, trait])), rules = rulesFor(method.version);
  for (const scope of [quick, balanced, full, [40]]) for (let i = 0; i < 100; i++) {
    const c = generateCharacter('Test', scope), found = answers(method, rules, c), distance = id => Math.abs(c.results[id].sum - 31.5), show = c => portrait(method, c, calculate(method, c.instruments, c.dice), narrativeEntries(c));
    const heads = Object.keys(rules.sections).map(s => found.find(e => e.category === s)).filter(Boolean);
    assert.ok(heads.some(e => distance(e.trait) === Math.max(...Object.keys(c.results).map(distance))));
    for (const [s, ids] of Object.entries(rules.sections)) {
      const own = found.filter(e => e.category === s);
      assert.ok(own.length <= 3 && (own.length > 0) === ids.some(id => c.results[id]), s);
      assert.ok(own.every((e, n) => !n || distance(own[n - 1].trait) >= distance(e.trait)), 'die auffälligste zuerst');
      assert.ok(own.every((a, n) => own.slice(n + 1).every(b => !similar.some(p => p.includes(a.trait) && p.includes(b.trait)))));
    }
    assert.ok(found.every((a, n) => found.slice(n + 1).every(b => !clash(a.trait, c.results[a.trait].level, b.trait, c.results[b.trait].level))), 'keine zwei, die sich widersprechen');
    assert.deepEqual(checkCharacter(structuredClone(c)), c);
    const { traits, texts } = show(c), [first] = heads;
    assert.deepEqual([traits, texts.map(x => x.entry.id)], [[], Object.keys(rules.sections).flatMap(s => found.filter(e => e.category === s).slice(0, 2)).map(e => e.id)]);
    const [one, two] = texts;
    if (two?.category === one.category) {
      const swapped = show({ ...c, pins: { [two.place]: one.entry.id } }).texts;
      assert.deepEqual([swapped[0].entry.id, swapped[1].entry.id], [two.entry.id, one.entry.id], 'kein Text steht doppelt');
      assert.deepEqual(checkCharacter({ ...c, pins: { [two.place]: one.entry.id } }).pins, { [two.place]: one.entry.id });
    }
    const out = narrativeEntries({ ...c, narrative: changeNarrative(c.narrative, 'unfit', { ...first, original: first.text }) });
    assert.equal(out.find(e => e.id === first.id).status, 'unfit');
    assert.notEqual(out.find(e => e.category === first.category && !e.status)?.id, first.id, 'die nächste rückt nach');
  }
});

test('Bearbeitete Antwort: bleibt gespeichert und geprüft, nach einem Seitenwechsel als veraltet', () => {
  const c = generateCharacter('Test', full), entry = narrativeEntries(c)[0], other = { ...c.results, [entry.trait]: { sum: 63 - c.results[entry.trait].sum, level: -c.results[entry.trait].level } };
  const narrative = checkNarrative(changeNarrative(c.narrative, 'edit', { ...entry, text: 'Neu' })), of = c => narrativeEntries(c).find(e => e.id === entry.id);
  assert.deepEqual([of({ ...c, narrative }).text, of({ ...c, narrative }).original, narrative.log[0].before], ['Neu', entry.text, entry.text]);
  assert.deepEqual([of({ ...c, narrative, results: other }).text, of({ ...c, narrative, results: other }).stale], ['Neu', true]);
  assert.deepEqual(changeNarrative(narrative, 'reset', { ...of({ ...c, narrative }) }).edits, {});
  assert.throws(() => checkNarrative({ ...narrative, edits: { 'T-XX-p': { text: 'x' } } }), { key: 'error.character.damaged' });
});

test('Umstellung auf neue Regeln: bearbeitete Texte entfallener Regeln werden eigene, auch Konflikte und Entwicklung', () => {
  const c = generateCharacter('Alt', full);
  let old = changeNarrative(start(), 'edit', { id: 'M01', text: 'Mein Motiv' });
  old = changeNarrative(changeNarrative(old, 'hide', { id: 'S01' }), 'edit', { id: 'E01', text: 'Meine Entwicklung' });
  old = changeNarrative(changeNarrative(old, 'edit', { id: 'K01', text: 'Mein Konflikt' }), 'add', { id: 'eigen', category: 'conflict', text: 'Selbst' });
  const news = newerRules({ ...c, narrative: old }), { version, edits, own } = checkNarrative(news.narrative);
  assert.deepEqual({ version, edits, own }, { version: 28, edits: {},
    own: [{ id: 'eigen', category: 'conflict', text: 'Selbst' }, { id: 'alt-M01', category: 'motive', text: 'Mein Motiv' }, { id: 'alt-K01', category: 'conflict', text: 'Mein Konflikt' }, { id: 'alt-E01', category: 'growth', text: 'Meine Entwicklung' }] });
  assert.ok(news.added.length > 0 && news.removed.length > 0);
  assert.equal(newerRules({ ...c, narrative: news.narrative }), undefined);
});

test('Umstellung von Regelwerk 6: nur Entwicklung und ersetzte Kernsätze entfallen, bearbeitete und aussortierte Antworten bleiben', () => {
  const { texts } = rulesFor(method.version), isNew = text => Object.values(texts).flat(2).includes(text);
  let c, base, narrative, a, b;
  // Sinnerleben (L1) hat ab Regelwerk 11 einen anderen Abschnitt und verdrängt dort andere, deshalb eine Figur, bei der es nicht antwortet
  do {
    c = generateCharacter('Alt', full), base = { ...c, narrative: { ...c.narrative, version: 6 } }, [a, b] = narrativeEntries(base);
    narrative = changeNarrative(changeNarrative(base.narrative, 'edit', { ...a, text: 'Neu' }), 'unfit', b);
  } while ([base.narrative, narrative, c.narrative, { ...narrative, version: c.narrative.version }].some(n => narrativeEntries({ ...c, narrative: n }).some(e => e.trait === 'L1')));
  const news = newerRules({ ...base, narrative });
  assert.deepEqual([checkNarrative(news.narrative).edits, news.added.filter(text => !isNew(text))], [narrative.edits, []]);
  const gone = [...getRules(6).rules.map(r => r.text), ...narrativeEntries({ ...base, narrative }).filter(e => texts[e.trait]).map(e => e.text)];
  assert.ok(news.removed.every(text => gone.includes(text)));
  assert.ok(narrativeEntries(c).every(e => e.category !== 'growth'));
});

test('Ähnliche Eigenschaften: jedes Paar einmal und nur vorhandene, gemeinsame Würfel allein schließen erst ab Regelwerk 25 nicht mehr aus', () => {
  const byId = new Map(traitsOf(method, full).map(trait => [trait.id, trait]));
  assert.equal(new Set(similar.map(p => p.toSorted().join())).size, similar.length);
  for (const [a, b] of similar) assert.ok(a !== b && byId.has(a) && byId.has(b), `${a} ${b}`);
  // Fairness (H2) und Sexueller Ekel (K2) teilen vier Würfel, sagen aber Verschiedenes. Hedonismus (HE) und Leben im Augenblick (Z3) sagen fast dasselbe.
  const shown = (version, ...top) => {
    const results = Object.fromEntries([...byId.keys()].map(id => [id, top.includes(id) ? { sum: 54, level: 3 } : { sum: 32, level: 1 }])), sentences = Object.fromEntries([...byId.keys()].map(id => [id, 0]));
    const found = answers(method, getRules(version), { instruments: full, results, sentences }).map(e => e.trait);
    return top.filter(id => found.includes(id)).length;
  };
  assert.ok(related(byId.get('H2'), byId.get('K2')));
  assert.deepEqual([shown(24, 'H2', 'K2'), shown(26, 'H2', 'K2'), shown(24, 'HE', 'Z3'), shown(26, 'HE', 'Z3')], [1, 2, 2, 1]);
});

test('Widersprüche: jede Verbindung einmal und nur vorhandene Eigenschaften, leichte Ausprägungen vertragen sich', () => {
  const known = new Set(traitsOf(method, full).map(trait => trait.id));
  for (const [a, , b] of CLASHES) assert.ok(a !== b && known.has(a) && known.has(b), `${a} ${b}`);
  assert.equal(new Set(CLASHES.map(([a, x, b, y]) => [a + x, b + y].sort().join())).size, CLASHES.length);
  // Geduld (A4) und Körperliche Aggression (Y1), dazu Hartnäckigkeit und Abwarten (P4, V1) nur in einer Richtung
  assert.deepEqual([clash('A4', 2, 'Y1', 3), clash('Y1', -3, 'A4', -2), clash('A4', 2, 'Y1', -2), clash('A4', 1, 'Y1', 3), clash('P4', -2, 'V1', -2), clash('P4', 2, 'V1', 2)], [true, true, false, false, true, false]);
});

test('Überzeugungen, Motive, Bedürfnisse, Selbstbild, Verhaltensmuster, Umgang, Liebe und Druck: je Eigenschaft und Stufe ein eigener Text, die alte Moral behält ihre Kernsätze', () => {
  const { sections, texts } = rulesFor(2), all = Object.values(texts).flat(2);
  assert.deepEqual(Object.keys(texts).toSorted(), [...sections.belief, ...sections.motive, ...sections.need, ...sections.self, ...sections.behaviour, ...sections.social, ...sections.love, ...sections.stress].toSorted());
  assert.ok(Object.values(texts).every(sides => sides.length === 2 && sides.every(steps => steps.length === 3)));
  assert.equal(new Set(all).size, all.length);
  assert.ok(all.every(text => /[.]$/.test(text) && !/mensch/i.test(text)));
  const text = (version, id, level) => answers(getMethod(version), rulesFor(version), { instruments: full, sentences: Object.fromEntries(traitsOf(getMethod(version), full).map(t => [t.id, 0])),
    results: Object.fromEntries(traitsOf(getMethod(version), full).map(t => [t.id, t.id === id ? { sum: level > 0 ? 54 : 9, level } : { sum: 32, level: 1 }])) }).find(e => e.trait === id).text;
  for (const level of [-3, -2, -1, 1, 2, 3]) assert.equal(text(2, 'W14', level), texts.W14[level > 0 ? 1 : 0][Math.abs(level) - 1]);
  assert.equal(text(1, 'W14', 2), texts.W14[1][1]);
  assert.ok(!all.includes(text(1, 'M2', 3)));
});
