// Eine Figur als lesbarer Text oder Markdown. Zum Wiedereinlesen dient nur die JSON-Sicherung.
import { capitalize, t } from '../core/text.js';
import { describe, descriptionLines, getMethod } from '../domain/methods.js';
import { getRules } from '../domain/narrative.js';
import { NOTES } from './characters.js';
import { narrativeEntries, visibleEntries } from './narrative.js';

/** Adjektive in der Reihenfolge der Methode, nur in den eingestellten Stärken, mit oder ohne Eigenschaft in Klammern. */
export function adjectiveList({ character, calculated }, { adjectives, traitNames }) {
  const names = new Map(getMethod(character.methodVersion).instruments.flatMap(i => i.traits).map(trait => [trait.id, trait.name]));
  return calculated.filter(r => adjectives.includes(Math.abs(r.level)))
    .map(r => describe(character.methodVersion, r.id, r.level).short + (traitNames === 'shown' ? ` (${names.get(r.id)})` : ''));
}

/** Herkunft und Evidenzstufe eines Erzähltexts. */
export const labels = e => [e.evidence && t(`evidence.${e.evidence}`), t(`origin.${e.origin}`), e.stale && t('analyse.stale')].filter(Boolean).join(' · ');

/** Ganze Figur in der eingestellten Textlänge. */
export function documentText({ character, calculated }, settings, markdown) {
  const { textLength, evidence } = settings, { methodVersion, instruments, name } = character, adjectives = adjectiveList({ character, calculated }, settings);
  const heading = (text, depth) => (markdown ? `${'#'.repeat(depth)} ${text}` : text);
  const bold = text => (markdown ? `**${text}**` : text);
  const plain = text => (markdown ? text.replace(/[\\`*_<>#[\]]/g, '\\$&') : text).replace(/\s+/g, ' ');
  const blocks = [heading(plain(name), 1)];
  for (const key of Object.keys(NOTES).filter(key => character.notes?.[key])) blocks.push(heading(t(`notes.${key}`), 2), key === 'text' ? character.notes[key].split('\n').map(plain).join('\n') : plain(character.notes[key]));
  if (character.timeline?.length) blocks.push(heading(t('timeline.title'), 2), character.timeline.map(e => `- ${[e.when, e.title].filter(Boolean).map(plain).join(': ')}${e.text && `\n  ${plain(e.text)}`}`).join('\n'));
  if (adjectives.length) blocks.push(heading(t('figure.adjectives') + (settings.adjectives === '123' ? '' : ` (${[...settings.adjectives].map(s => t(`look.${s}`).toLowerCase()).join(', ')})`), 2), adjectives.join(', '));
  for (const area of getMethod(methodVersion).instruments.filter(i => instruments.includes(i.id))) {
    blocks.push(heading(capitalize(area.subject), 2), area.traits.map(trait => {
      const { level } = calculated.find(r => r.id === trait.id), text = describe(methodVersion, trait.id, level, character.sentences[trait.id]);
      return `- ${bold(trait.name)}: ${text.short} (${t(`level.${level}`)})${descriptionLines(text, textLength).map(line => `${markdown ? '  ' : ''}\n  ${line}`).join('')}`;   // zwei Leerzeichen am Ende erzwingen in Markdown die neue Zeile
    }).join('\n'));
  }
  const entries = visibleEntries(narrativeEntries(character), evidence);
  if (entries.length) blocks.push(heading(t('analyse.title'), 2), t('analyse.hint'));
  for (const category of getRules(character.narrative.version).categories) {
    const own = entries.filter(e => e.category === category);
    if (own.length) blocks.push(heading(t(`category.${category}`), 3), own.map(e => `- ${plain(e.text)} (${labels(e)})`).join('\n'));
  }
  return `${blocks.join('\n\n')}\n`;
}
