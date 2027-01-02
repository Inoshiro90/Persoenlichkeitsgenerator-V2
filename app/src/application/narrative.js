// Erzähltexte einer Figur: automatische Ableitungen zusammen mit dem, was von Hand geändert oder ergänzt wurde.
// Gespeichert wird nur das Redaktionelle. Die Ableitungen entstehen jedes Mal neu aus den Ergebnissen.
import { fail } from '../domain/errors.js';
import { getMethod } from '../domain/methods.js';
import { answerCategory, answers, derive, EVIDENCE, getRules, rulesFor } from '../domain/narrative.js';

export const TEXT_MAX = 2000;
const LOG_MAX = 200, OWN_MAX = 500;
const ACTIONS = ['edit', 'reset', 'hide', 'unfit', 'restore', 'add', 'change', 'remove'], STATUS = ['hidden', 'unfit'];

export const emptyNarrative = methodVersion => ({ version: rulesFor(methodVersion).version, edits: {}, own: [], log: [] });

/**
 * Alle Texte einer Figur: `{ id, category, text, original, origin, evidence, reasons, status, stale }`.
 * `origin` ist auto, edited oder own. `stale` heißt: von Hand bearbeitet, aber die Regel trifft nach dem Neuwürfeln nicht mehr zu.
 */
export function narrativeEntries(character) {
  const { narrative: { version, edits, own }, results } = character;
  const rules = getRules(version), dismissed = new Set(Object.keys(edits).filter(id => edits[id].status));
  const derived = [...answers(getMethod(rules.method), rules, character, dismissed), ...derive(rules, results, dismissed)], ids = new Set(derived.map(d => d.id));
  const view = (entry, { text, status } = {}) => ({ ...entry, original: entry.text, text: text ?? entry.text, origin: text == null ? 'auto' : 'edited', status });
  return [
    ...derived.map(d => view(d, edits[d.id])),
    ...rules.rules.filter(r => !ids.has(r.id) && edits[r.id]?.text != null).map(({ id, category, text }) => ({ ...view({ id, category, text, reasons: [] }, edits[id]), stale: true })),
    ...Object.keys(edits).filter(id => !ids.has(id) && edits[id].text != null && answerCategory(rules, id)).map(id => ({ ...view({ id, category: answerCategory(rules, id), reasons: [] }, edits[id]), stale: true })),
    ...own.map(o => ({ ...o, origin: 'own', reasons: [] })),
  ];
}

/** Was gezeigt und ausgegeben wird. Der Filter trifft nur unveränderte Ableitungen, eigene Arbeit verschwindet nie. */
export const visibleEntries = (entries, evidence) =>
  entries.filter(e => !e.status && (e.origin !== 'auto' || EVIDENCE.indexOf(e.evidence) >= EVIDENCE.indexOf(evidence)));

/** Redaktionelle Daten für ein anderes Regelwerk. Ein bearbeiteter Text, dessen Regel es nicht mehr gibt oder dessen Eigenschaft in `renewed` steht, bleibt als eigener. */
export function withRules(narrative, version, renewed = []) {
  const { edits, own } = narrative, rules = getRules(version), old = getRules(narrative.version);
  const kept = id => rules.rules.some(r => r.id === id) || Boolean(answerCategory(rules, id)) && !renewed.some(trait => id.startsWith(`T-${trait}-`));
  const places = [...old.rules, ...Object.keys(edits).filter(id => answerCategory(old, id)).map(id => ({ id, category: answerCategory(old, id) }))];
  return { ...narrative, version,
    edits: Object.fromEntries(Object.entries(edits).filter(([id]) => kept(id))),
    own: [...own, ...places.filter(({ id }) => !kept(id) && edits[id]?.text != null && !edits[id].status).map(({ id, category }) => ({ id: `alt-${id}`, category, text: edits[id].text }))] };
}

/** Welche Erzähltexte durch eine Änderung an der Figur entfallen oder dazukommen. */
export function textChanges(from, to) {
  const [before, after] = [from, to].map(c => narrativeEntries(c).filter(e => !e.stale && !e.status).map(e => e.text));
  return { removed: before.filter(x => !after.includes(x)), added: after.filter(x => !before.includes(x)) };
}

/** Das neuere Regelwerk für eine Figur und welche Texte damit entfallen oder dazukommen, `undefined` wenn sie das neueste schon hat. */
export function newerRules(character) {
  const { version } = rulesFor(character.methodVersion);
  if (version === character.narrative.version) return;
  const narrative = withRules(character.narrative, version);
  return { narrative, ...textChanges(character, { ...character, narrative }) };
}

/** Wendet eine redaktionelle Änderung an und protokolliert sie. Gibt den neuen Stand zurück, der alte bleibt unberührt. */
export function changeNarrative(narrative, action, { id, text, category, original }, at = Date.now()) {
  const own = narrative.own.find(o => o.id === id), rules = getRules(narrative.version), answer = answerCategory(rules, id);
  const rule = answer ? { category: answer, text: original } : rules.rules.find(r => r.id === id);
  const old = narrative.edits[id] ?? {}, before = own?.text ?? old.text ?? rule?.text;
  const withEdit = edit => {
    const { [id]: _, ...rest } = narrative.edits;
    return { edits: edit.text == null && !edit.status ? rest : { ...rest, [id]: Object.fromEntries(Object.entries(edit).filter(([, v]) => v != null)) } };
  };
  const next = {
    edit: () => withEdit({ ...old, text }),
    reset: () => withEdit({ status: old.status }),
    hide: () => withEdit({ ...old, status: 'hidden' }),
    unfit: () => withEdit({ ...old, status: 'unfit' }),
    restore: () => withEdit({ text: old.text }),
    add: () => ({ own: [...narrative.own, { id, category, text }] }),
    change: () => ({ own: narrative.own.map(o => (o === own ? { ...o, text } : o)) }),
    remove: () => ({ own: narrative.own.filter(o => o !== own) }),
  }[action]();
  const entry = { at, action, id, category: category ?? own?.category ?? rule.category };
  if (action !== 'add' && before != null) entry.before = before;
  if (['edit', 'change', 'add'].includes(action)) entry.after = text;
  if (action === 'reset' && rule.text != null) entry.after = rule.text;
  return checkNarrative({ ...narrative, ...next, log: [...narrative.log, entry].slice(-LOG_MAX) });
}

/** Prüft redaktionelle Daten vollständig und gibt eine saubere Kopie zurück. Sie können aus einer fremden Datei stammen. */
export function checkNarrative(raw) {
  const need = (ok, what) => ok || fail('error.character.damaged', `Erzähltexte: ${what}`);
  const isText = text => typeof text === 'string' && text.trim() !== '' && text.length <= TEXT_MAX;
  const isId = id => typeof id === 'string' && /^[\w-]{1,64}$/.test(id);
  need(raw && typeof raw === 'object', 'fehlen');
  const { version, edits, own, log } = raw;
  need(Number.isInteger(version) && version > 0, 'Version');
  const rules = getRules(version), known = new Set(rules.rules.map(r => r.id));
  need(edits && typeof edits === 'object' && !Array.isArray(edits), 'Änderungen');
  need(Array.isArray(own) && own.length <= OWN_MAX && own.every(o => o && isId(o.id) && !known.has(o.id) && !answerCategory(rules, o.id) && isText(o.text) && rules.categories.includes(o.category)), 'eigene Texte');
  need(new Set(own.map(o => o.id)).size === own.length, 'Kennung doppelt');
  need(Array.isArray(log) && log.length <= LOG_MAX && log.every(l => l && Number.isSafeInteger(l.at) && Math.abs(l.at) <= 8.64e15 && ACTIONS.includes(l.action) && isId(l.id)
    && rules.categories.includes(l.category) && [l.before, l.after].every(x => x === undefined || isText(x))), 'Protokoll');
  return {
    version,
    edits: Object.fromEntries(Object.entries(edits).map(([id, edit]) => {
      need((known.has(id) || answerCategory(rules, id)) && edit && (edit.text !== undefined || edit.status !== undefined), id);
      const clean = {};
      if (edit.text !== undefined) need(isText(clean.text = edit.text), id);
      if (edit.status !== undefined) need(STATUS.includes(clean.status = edit.status), id);
      return [id, clean];
    })),
    own: own.map(({ id, category, text }) => ({ id, category, text })),
    log: log.map(({ at, action, id, category, before, after }) => ({ at, action, id, category, ...(before !== undefined && { before }), ...(after !== undefined && { after }) })),
  };
}
