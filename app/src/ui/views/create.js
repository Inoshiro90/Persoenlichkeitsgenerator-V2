import { generateCharacter, NAME_MAX, saveNewCharacter, settleCharacter } from '../../application/characters.js';
import { capitalize, count, t } from '../../core/text.js';
import { fieldsOf, traitsOf } from '../../domain/engine.js';
import { currentMethod as method } from '../../domain/methods.js';
import { keepStorage } from '../../infrastructure/files.js';
import { h } from '../dom.js';
import { act, card } from '../parts.js';

const size = ids => [count('size.instruments', ids.length), count('size.traits', traitsOf(method, ids).length), count('size.dice', fieldsOf(method, ids).length)].join(' · ');

export function option(control, label, hint) {
  control.setAttribute('aria-label', `${label}, ${hint}`);   // das umschließende label reicht bei eigenen Elementen nicht überall
  return h('label', { class: 'option' }, control, h('span', {}, label, h('small', {}, hint)));
}

export function renderCreate(main) {
  const name = h('input', { id: 'name', maxlength: NAME_MAX, autocomplete: 'off' });
  const boxes = method.instruments.map(i => h('m3e-checkbox', { value: i.id, checked: method.scopes.quick.includes(i.id) }));
  const status = h('p', { role: 'status' });
  const custom = h('div', { class: 'stack', role: 'group', 'aria-label': t('create.areas'), hidden: true }, status,
    h('div', { class: 'options' }, method.instruments.map((i, n) => option(boxes[n], capitalize(i.subject), `${i.name} · ${count('size.traits', i.traits.length)}`))));
  const roll = h('m3e-button', { variant: 'filled', type: 'submit' }, t('create.roll'));
  let scope = 'quick';

  const chosen = () => (scope === 'custom' ? method.instruments.filter((_, n) => boxes[n].checked).map(i => i.id) : method.scopes[scope]);
  const paint = () => {
    custom.hidden = scope !== 'custom';
    status.textContent = chosen().length ? size(chosen()) : t('create.none');
    roll.disabled = !chosen().length;
  };
  const scopes = h('m3e-radio-group', { 'aria-label': t('create.scope'), class: 'options' },
    [...Object.keys(method.scopes), 'custom'].map(value =>
      option(h('m3e-radio', { value, checked: value === scope }), t(`create.${value}`), value === 'custom' ? t('create.customHint') : size(method.scopes[value]))));
  scopes.addEventListener('change', e => { scope = e.target.value; paint(); });
  custom.addEventListener('change', paint);

  const submit = act(async () => {
    if (roll.disabled) return;
    roll.disabled = true;   // ein Doppelklick würfelt nur eine Figur
    try {
      const character = settleCharacter(generateCharacter(name.value.trim(), chosen()));
      await saveNewCharacter(character);
      keepStorage();
      location.hash = `#/figure/${character.id}`;
    } finally { paint(); }
  });
  main.append(h('form', { onsubmit: e => { e.preventDefault(); submit(); } }, card(t('create.title'),
    h('m3e-form-field', {}, h('label', { slot: 'label', for: 'name' }, t('create.name')), name),
    h('h3', {}, t('create.scope')), scopes, custom, roll, h('p', { class: 'meta' }, t('create.settle')), h('p', { class: 'meta' }, t('create.hint'), ' ', h('a', { href: '#/about' }, t('about.link'))))),
    card(t('shape.open'), h('p', {}, t('shape.intro')), h('m3e-button', { variant: 'tonal', href: '#/shape' }, t('shape.open'))));
}
