// So entsteht eine Figur, und wo die Grenzen liegen.
import { t } from '../../core/text.js';
import { h } from '../dom.js';
import { card } from '../parts.js';

const PARTS = { dice: 5, levels: 3, texts: 3, limits: 5 };   // Absätze je Karte

export const renderAbout = main => main.append(h('div', { class: 'cards' },
  Object.entries(PARTS).map(([part, count]) => card(t(`about.${part}`), ...Array.from({ length: count }, (_, n) => h('p', {}, t(`about.${part}.${n + 1}`))))),
  h('a', { href: '#/create' }, t('about.start'))));
