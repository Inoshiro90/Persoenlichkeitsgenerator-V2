// Neue Figur gezielt formen: Auswahl und drei Wege, die sich dieselben Vorgaben teilen.
import { NAME_MAX, saveNewCharacter, shapeCharacter } from '../../application/characters.js';
import { deletePreset, listPresets, putPresets, savePreset } from '../../application/presets.js';
import { emit, on } from '../../core/events.js';
import { capitalize, count, t } from '../../core/text.js';
import { rollDice } from '../../domain/engine.js';
import { currentMethod as method } from '../../domain/methods.js';
import { adjective, ARCHETYPES, effects, LEVELS, levelIn, MBTI, openQuestions, searchAdjectives, sideFrom, solve, suggest, toDice, toList, traitName, withSources } from '../../domain/shape.js';
import { keepStorage } from '../../infrastructure/files.js';
import { steps } from '../charts.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { act, ask, button, card, formatDate, switchFor } from '../parts.js';

const WAYS = { quiz: 'split', kit: 'blocks', mixer: 'sliders-vertical' };
const COUNTS = [10, 20, 40];

/** Bleibt beim Wechsel der Ansicht erhalten, beim Neuladen der Seite nicht. */
let state;
function reset() {
  const rolled = toList(rollDice(method, method.scopes.full));
  state = { rolled, dice: rolled, wishes: new Map(), archetype: null, shadows: false, letters: MBTI.map(() => null), quiz: [], step: 0, area: method.instruments[0].id, name: '' };
}

/** Übernimmt Vorgaben, wenn sie zusammenpassen. Sonst bleibt alles, wie es war, und die App meldet es. */
function apply(wishes, changes = {}, quiet = false) {
  const next = { ...state, ...changes, wishes }, dice = solve(next.rolled, wishes, { tries: 1 }) ?? solve(next.rolled, wishes, { start: state.dice });
  if (dice) state = { ...next, dice };
  else if (!quiet) emit('notice', { key: 'shape.conflict' });
  return Boolean(dice);
}

/** Chips, von denen höchstens einer gewählt ist. Ein zweites Tippen wählt ihn ab. */
function single(label, values, current, choose) {
  const chips = values.map(value => h('m3e-filter-chip', { value }, value));
  const show = () => chips.forEach(chip => { chip.selected = chip.value === current(); });
  const group = h('m3e-filter-chip-set', { multi: true, 'aria-label': label }, chips);
  group.addEventListener('change', () => {
    const selected = chips.filter(chip => chip.selected).map(chip => chip.value);
    choose(selected.find(value => value !== current()) ?? selected[0] ?? null);
    show();
  });
  group.updateComplete.then(() => group.removeAttribute('aria-orientation'));   // setzt M3E, ist an einer Gruppe aber nicht erlaubt
  show();
  return group;
}

/** Regler einer Eigenschaft. `update` zeigt den Stand, ohne ihn neu aufzubauen, sonst entglitte er beim Ziehen. */
function slider(id, paint) {
  const name = traitName(id), now = h('p', { class: 'now' }), why = h('p', { class: 'meta' });
  const thumb = h('m3e-slider-thumb', { 'aria-label': name }), track = h('m3e-slider', { min: LEVELS[0], max: LEVELS.at(-1), step: 1 }, thumb);
  const segments = h('div', { class: 'segments' }, steps(LEVELS[0]), track);   // der Regler selbst ist durchsichtig, zu sehen sind die Segmente
  const drop = h('m3e-button', { size: 'extra-small', 'aria-label': t('shape.dropFor', { name }), onclick: () => {
    const wishes = new Map(state.wishes);
    wishes.delete(id);
    apply(wishes);
    paint();
    thumb.focus();
  } }, t('shape.drop'));
  const view = h('section', { class: 'trait shaped' }, h('div', { class: 'row title' }, h('h3', {}, name), drop), why, now, segments,
    h('div', { class: 'ends', 'aria-hidden': 'true' }, h('span', {}, adjective(id, LEVELS[0])), h('span', {}, adjective(id, LEVELS.at(-1)))));
  const update = () => {
    const level = levelIn(state.dice, id), wish = state.wishes.get(id), word = adjective(id, level);
    view.classList.toggle('set', Boolean(wish));
    drop.hidden = !wish;
    why.hidden = !wish?.why;
    why.textContent = wish?.why ?? '';
    now.textContent = `${word} · ${t(`level.${level}`)}`;
    segments.firstChild.replaceWith(steps(level));
    thumb.value = level;
    thumb.setAttribute('aria-valuetext', word);
  };
  let byKey;
  track.addEventListener('keydown', () => { byKey = true; }, true);
  track.addEventListener('pointerdown', () => { byKey = false; }, true);
  track.addEventListener('input', () => {
    const now = levelIn(state.dice, id), old = state.wishes.get(id);
    const level = Math.round(thumb.value) || (byKey ? -Math.sign(now) : now);   // die Mitte ist keine Stufe: Tasten springen darüber, beim Ziehen bleibt es bis zur nächsten
    if (level !== now) apply(new Map(state.wishes).set(id, { lo: level, hi: level, picked: old?.picked }));
    paint();
  });
  update();
  return { view, update };
}

/** Gewürfelte und neue Stufe auf einer Linie. */
const change = ({ id, before, after }) => h('li', {}, h('strong', {}, traitName(id)), h('small', {}, t('shape.becomes', { before: adjective(id, before), after: adjective(id, after) })),
  steps(after, before));

const SHOWN = 8;
function effectsCard() {
  const box = h('div', { class: 'stack' });
  let open = false;
  const update = () => {
    const all = effects(state.rolled, state.dice, state.wishes), flips = all.filter(c => c.before * c.after < 0).length, dice = state.dice.filter((value, i) => value !== state.rolled[i]).length;
    const list = items => h('ul', { class: 'plain changes' }, items.map(change));
    const more = all.length > SHOWN && h('details', { open }, h('summary', {}, t('shape.all', { n: all.length })), list(all.slice(SHOWN)));
    if (more) more.addEventListener('toggle', () => { open = more.open; });
    box.replaceChildren(...[
      dice ? h('p', {}, h('strong', { class: 'big' }, flips), ' ', t(flips === 1 ? 'shape.flips.one' : 'shape.flips.other')) : h('p', { class: 'meta' }, t('shape.unchanged')),
      dice > 0 && h('p', { class: 'meta' }, t('shape.dice', { rest: all.length - flips, dice, all: state.dice.length })),
      all.length > 0 && list(all.slice(0, SHOWN)), more].filter(Boolean));
  };
  return { view: card(t('shape.effects'), box, switchFor('levelColors')), update };
}

/** Archetyp, MBTI-Typ und Adjektive, daneben die Vorgaben mit Reglern. */
function kit(paint, signal) {
  const source = changes => { apply(withSources(state.wishes, { ...state, ...changes }), changes); paint(); };
  const about = h('div', { class: 'stack', 'aria-live': 'polite' }), shadows = h('m3e-button', { variant: 'outlined', onclick: () => source({ shadows: !state.shadows }) });
  const types = h('dl', { class: 'letters', 'aria-live': 'polite' }), picks = h('div', { class: 'pills', role: 'group', 'aria-label': t('shape.picked') });

  const query = h('input', { slot: 'input', type: 'search', 'aria-label': t('shape.search'), placeholder: t('shape.search'), autocomplete: 'off' });
  const search = h('m3e-search-bar', { clearable: true, 'clear-label': t('manage.searchClear') }, h('span', { slot: 'leading' }, icon('search')), query), hits = h('div', { class: 'dropdown', role: 'group', 'aria-label': t('shape.ideas'), tabindex: '-1', hidden: true });
  const combo = h('div', { class: 'combo' }, search, hits);
  let ideas = [], quiet = false;
  const close = () => { ideas = []; hits.hidden = true; hits.replaceChildren(); };
  const pick = (id, level) => {
    const wishes = new Map(state.wishes), chosen = isPicked(id, level);
    if (chosen) wishes.delete(id); else wishes.set(id, { lo: level, hi: level, picked: true });
    if (!apply(wishes)) return;
    query.value = '';
    query.dispatchEvent(new Event('input', { bubbles: true }));   // blendet das X der Suchleiste aus
    close();
    paint();
    quiet = true;   // dieser Fokus soll die Vorschläge nicht wieder öffnen
    query.focus({ preventScroll: true });
    quiet = false;
  };
  const isPicked = (id, level) => state.wishes.has(id) && levelIn(state.dice, id) === level;
  function hit([id, level]) {
    const wishes = new Map(state.wishes).set(id, { lo: level, hi: level }), dice = solve(state.rolled, wishes, { tries: 1, start: state.dice }), chosen = isPicked(id, level);
    const flips = dice ? effects(state.dice, dice, wishes).filter(c => c.before * c.after < 0).length : 0;
    const hint = chosen ? t('shape.chosen') : !dice ? t('shape.unfit') : flips ? t('shape.turns', { n: flips }) : t('shape.fits');
    return h('m3e-list-action', { disabled: !dice && !chosen, onclick: () => pick(id, level) }, adjective(id, level), h('span', { slot: 'supporting-text' }, `${traitName(id)} · ${hint}`));
  }
  function showHits() {
    hits.hidden = false;
    const text = query.value.trim().toLowerCase(), found = text ? searchAdjectives(text) : ideas;
    hits.replaceChildren(...(found.length ? [!text && h('p', { class: 'meta' }, t('shape.ideas')), h('m3e-list', {}, found.map(hit))].filter(Boolean) : text ? [h('p', { class: 'meta' }, t('shape.nothing'))] : []));
  }
  const suggestions = () => { if (!query.value.trim() && !ideas.length) ideas = suggest(state.wishes); showHits(); };
  query.addEventListener('input', suggestions);
  for (const event of ['focus', 'click']) query.addEventListener(event, () => { if (hits.hidden && !quiet) { suggestions(); requestAnimationFrame(() => hits.scrollIntoView({ block: 'nearest' })); } });   // ein Klick meldet beides
  search.addEventListener('clear', () => queueMicrotask(suggestions));
  const words = card(t('shape.words'), combo, picks);
  document.addEventListener('click', e => { if (!e.composedPath().includes(combo)) close(); }, { signal });
  combo.addEventListener('focusout', e => { if (e.relatedTarget && !combo.contains(e.relatedTarget)) close(); });   // mit der Tastatur weiter
  combo.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || hits.hidden) return;
    quiet = true;
    query.focus();
    quiet = false;
    close();
  });

  const unpick = id => {
    const wishes = new Map(state.wishes);
    wishes.delete(id);
    apply(wishes);
    paint();
    (picks.querySelector('m3e-icon-button') ?? main()).focus();
  };
  const main = () => words.querySelector('h2');
  main().tabIndex = -1;

  const none = h('p', { class: 'meta' }, t('shape.none')), list = h('div', { class: 'stack' });
  let sliders = new Map();
  const update = () => {
    const chosen = ARCHETYPES[state.archetype], flow = traits => traits.map(([, , why]) => why).join(', ');
    about.replaceChildren(...(chosen ? [h('p', {}, chosen.text), h('p', { class: 'meta' }, h('strong', {}, t('shape.flows')), ` ${flow(chosen.traits)}.`),
      state.shadows && h('p', { class: 'meta' }, h('strong', {}, t('shape.shadowFlows')), ` ${flow(chosen.shadows)}.`)].filter(Boolean) : [h('p', { class: 'meta' }, t('shape.archetypeHint'))]));
    shadows.hidden = !chosen;
    shadows.textContent = t(state.shadows ? 'shape.shadowsOff' : 'shape.shadowsOn');
    types.replaceChildren(...state.letters.filter(Boolean).flatMap(letter => [h('dt', {}, letter), h('dd', {}, h('strong', {}, t(`mbti.${letter}`)), ` ${t(`mbti.${letter}.text`)}`)]));
    types.hidden = !types.hasChildNodes();
    picks.replaceChildren(...[...state.wishes].filter(([, wish]) => wish.picked).map(([id, wish]) => {
      const word = adjective(id, wish.lo);
      return h('span', { class: 'pill' }, word, h('m3e-icon-button', { 'aria-label': t('shape.remove', { word }), onclick: () => unpick(id) }, icon('x')));
    }));
    picks.hidden = !picks.hasChildNodes();
    const ids = [...state.wishes.keys()];
    if (ids.join() !== [...sliders.keys()].join()) {
      sliders = new Map(ids.map(id => [id, sliders.get(id) ?? slider(id, paint)]));
      list.replaceChildren(...[...sliders.values()].map(s => s.view));
    }
    sliders.forEach(s => s.update());
    none.hidden = ids.length > 0;
    if (!hits.hidden) showHits();
  };
  return { update, views: [
    h('div', { class: 'stack wide' }, h('p', {}, t('shape.kit.lead')), h('p', { role: 'note', class: 'note' }, h('strong', {}, t('shape.note')), ` ${t('shape.disputed')}`)),
    h('div', { class: 'column' },
      card(t('shape.archetype'), single(t('shape.archetype'), Object.keys(ARCHETYPES), () => state.archetype, archetype => source({ archetype })), about, shadows),
      card(t('shape.mbti'), h('p', { class: 'meta' }, t('shape.mbtiLead')),
        h('div', { class: 'types' }, MBTI.map(([a, b], i) => single(t('shape.pair', { a, b }), [a, b], () => state.letters[i], letter => source({ letters: state.letters.with(i, letter) })))),
        types, h('p', { class: 'meta' }, t('shape.mbtiHint'))),
      words),
    card(t('shape.wishes'), none, list)] };
}

/** Regler für alle Eigenschaften eines Bereichs. */
function mixer(paint) {
  const list = h('div', { class: 'mixer' }), area = h('select', { id: 'area' }, method.instruments.map(i => h('option', { value: i.id, selected: i.id === state.area }, capitalize(i.subject))));
  let sliders = [];
  const fill = () => {
    sliders = method.instruments.find(i => i.id === state.area).traits.map(({ id }) => slider(id, paint));
    list.replaceChildren(...sliders.map(s => s.view));
  };
  area.addEventListener('change', () => { state.area = Number(area.value); fill(); });
  fill();
  return { update: () => sliders.forEach(s => s.update()), views: [
    h('p', { class: 'wide' }, t('shape.mixer.lead')),
    h('div', { class: 'double' }, card(t('shape.sliders'), h('div', { class: 'field' }, h('label', { for: 'area' }, t('shape.area')), area), list))] };
}

/** Fragen mit je zwei Adjektiven. Eine Antwort gibt nur die Seite vor. */
function quiz(paint) {
  const box = h('div', { class: 'stack' }), title = h('h2', { tabindex: '-1' }), alert = h('p', { role: 'alert' });
  const start = n => {
    state = { ...state, quiz: openQuestions(state.wishes).slice(0, n), step: 0 };
    paint();
    (box.querySelector('.duo button') ?? title).focus();
  };
  const answer = level => {
    const fits = !level || apply(new Map(state.wishes).set(state.quiz[state.step], sideFrom(level)), {}, true);
    if (fits) state = { ...state, step: state.step + 1 };
    paint();
    alert.textContent = fits ? '' : t('shape.contradiction');
    (box.querySelector('.duo button') ?? title).focus();
  };
  const update = () => {
    const { quiz: ids, step } = state, id = ids[step];
    if (id) {
      title.textContent = t('shape.question', { n: step + 1, all: ids.length, name: traitName(id) });
      alert.textContent = '';
      box.replaceChildren(h('p', { class: 'meta' }, t('shape.which')), alert,
        h('div', { class: 'duo' }, [-1, 1].map(side => h('button', { type: 'button', onclick: () => answer(side) }, adjective(id, side * 2)))),
        h('div', { class: 'actions' }, button(t('shape.skip'), () => answer(0)), button(t('shape.otherCount'), () => start(0), 'text')));
      return;
    }
    const left = openQuestions(state.wishes).length;
    title.textContent = t(ids.length ? 'shape.done' : 'shape.howMany');
    const own = h('input', { id: 'count', type: 'number', inputmode: 'numeric', min: 1, max: left });
    box.replaceChildren(...[
      ids.length > 0 && h('p', {}, t('shape.result', { words: ids.map(trait => adjective(trait, levelIn(state.dice, trait))).join(', ') })),
      ids.length > 0 && left > 0 && h('p', {}, t('shape.more')),
      left > 0 ? h('div', { class: 'counts' }, COUNTS.filter(n => n <= left).map(n => h('button', { type: 'button', class: 'way', onclick: () => start(n) }, h('span', {}, h('strong', {}, t('shape.questions', { n })), h('small', {}, t(`shape.count.${n}`)))))) : h('p', {}, t('shape.full')),
      left > 0 && h('form', { class: 'own', onsubmit: e => { e.preventDefault(); start(own.valueAsNumber); } },
        h('m3e-form-field', {}, h('label', { slot: 'label', for: 'count' }, t('shape.own', { max: left })), own), h('m3e-button', { type: 'submit', variant: 'outlined' }, t('shape.start'))),
    ].filter(Boolean));
  };
  const view = card('', box);
  view.querySelector('h2').replaceWith(title);
  return { update, views: [h('p', { class: 'wide' }, t('shape.quiz.lead')), h('div', { class: 'double column' }, view)] };
}

/** Gespeicherte Vorgabenlisten. `loaded` zeigt danach die übernommenen Vorgaben. */
function presetsCard(signal, loaded) {
  const box = h('div', { class: 'stack' });
  async function load(preset) {
    if (state.wishes.size && !await ask({ title: t('preset.loadTitle'), body: h('p', {}, t('preset.loadBody')), confirm: t('preset.load'), cancel: t('import.cancel'), signal })) return;
    const wishes = new Map(preset.wishes), { archetype, shadows, letters } = preset;
    const dice = solve(state.rolled, wishes) ?? solve(state.rolled, wishes, { tries: 1, start: preset.dice }) ?? preset.dice;   // viele genaue Vorgaben gelingen vom Wurf aus nicht immer
    state = { ...state, dice, wishes, archetype, shadows, letters, quiz: [], step: 0 };
    emit('notice', { key: 'preset.loaded' });
    loaded();
  }
  async function remove(preset) {
    await deletePreset(preset.id);
    emit('notice', { key: 'preset.deleted', action: 'figure.undo', run: act(() => putPresets([preset])) });
  }
  const paint = act(async () => {
    const presets = await listPresets();
    if (signal.aborted) return;
    box.replaceChildren(h('p', { class: 'meta' }, t('preset.hint')), presets.length ? h('ul', { class: 'plain' }, presets.map(p => h('li', { class: 'row' },
      h('span', {}, p.name, h('small', {}, `${count('preset.size', p.wishes.length)} · ${formatDate(p.createdAt)}`)),
      h('m3e-button', { variant: 'outlined', 'aria-label': t('preset.loadFor', { name: p.name }), onclick: act(() => load(p)) }, t('preset.load')),
      h('m3e-icon-button', { 'aria-label': t('preset.deleteFor', { name: p.name }), onclick: act(() => remove(p)) }, icon('x'))))) : h('p', {}, t('preset.none')));
  });
  paint();
  signal.addEventListener('abort', on('db:presets', paint), { once: true });
  return card(t('preset.title'), box);
}

async function storePreset(signal) {
  const input = h('input', { id: 'preset', maxlength: NAME_MAX, autocomplete: 'off', autofocus: true, value: state.archetype ?? '' });
  const ok = await ask({ title: t('preset.save'), confirm: t('figure.save'), cancel: t('import.cancel'), signal,
    body: h('m3e-form-field', {}, h('label', { slot: 'label', for: 'preset' }, t('preset.name')), input) });
  if (!ok || !input.value.trim()) return;
  await savePreset(input.value.trim(), state);
  keepStorage();
  emit('notice', { key: 'preset.saved' });
}

const choose = signal => [h('p', {}, t('shape.lead')), h('div', { class: 'ways' }, Object.entries(WAYS).map(([way, symbol]) => h('a', { class: 'way', href: `#/shape/${way}` }, icon(symbol),
  h('span', {}, h('strong', {}, t(`shape.${way}`)), h('span', {}, t(`shape.${way}.text`)), h('small', {}, t(`shape.${way}.good`)))))), h('p', { class: 'meta' }, t('shape.switch')), presetsCard(signal, () => { location.hash = '#/shape/kit'; })];

export function renderShape(main, signal, { param, setTitle }) {
  if (!state) reset();
  if (!Object.hasOwn(WAYS, param)) return main.append(...choose(signal));
  setTitle(t(`shape.${param}`));
  const result = effectsCard(), way = { kit, mixer, quiz }[param](() => paint(), signal);
  const keep = button(t('preset.save'), () => storePreset(signal));
  const paint = () => { way.update(); result.update(); keep.disabled = !state.wishes.size; };
  const rebuild = () => { main.replaceChildren(); renderShape(main, signal, { param, setTitle }); };

  const name = h('input', { id: 'name', maxlength: NAME_MAX, autocomplete: 'off', value: state.name, oninput: () => { state.name = name.value; } });
  const save = h('m3e-button', { variant: 'filled', type: 'submit' }, t('shape.save'));
  const submit = act(async () => {
    if (save.disabled) return;
    save.disabled = true;   // ein Doppelklick speichert nur eine Figur
    try {
      const character = shapeCharacter(name.value.trim(), toDice(state.rolled), toDice(state.dice));
      await saveNewCharacter(character);
      keepStorage();
      state = null;
      location.hash = `#/figure/${character.id}`;
    } finally { save.disabled = false; }
  });
  const reroll = () => { apply(state.wishes, { rolled: toList(rollDice(method, method.scopes.full)) }); paint(); };
  const clear = async () => {
    if (state.wishes.size && !await ask({ title: t('shape.clearTitle'), body: h('p', {}, t('shape.clearBody')), confirm: t('shape.clear'), cancel: t('import.cancel'), signal })) return;
    const { rolled, name: kept, area } = state;
    reset();
    state = { ...state, rolled, dice: rolled, name: kept, area };
    rebuild();
  };
  const form = h('form', { onsubmit: e => { e.preventDefault(); submit(); } }, card(t('shape.finish'),
      h('m3e-form-field', {}, h('label', { slot: 'label', for: 'name' }, t('create.name')), name),
      h('div', { class: 'actions' }, save, button(t('shape.reroll'), reroll), keep, button(t('shape.clear'), clear, 'text'))));
  const presets = presetsCard(signal, rebuild);
  // Unter den Fragen ist Platz. Die Reglerlisten der anderen Wege sind lang, dort steht das Speichern oben neben ihnen
  if (param === 'quiz') way.views.at(-1).append(form);
  main.append(h('a', { href: '#/shape' }, t('shape.back')), h('div', { class: 'shape' }, way.views, h('div', { class: 'column' }, param !== 'quiz' && form, result.view, presets)));
  paint();
}
