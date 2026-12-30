// Erzählregeln, Version 5, zur Methode 1. In acht Abschnitten antworten die auffälligsten Eigenschaften mit ihrem Kernsatz. Nur innere Konflikte und mögliche Entwicklung folgen weiter den Regeln der Version 3.
import rules3 from './rules-3.js';
import sections from './sections.js';

const rules = rules3.rules.filter(([, category]) => ['conflict', 'growth'].includes(category)), ids = new Set(rules.map(([id]) => id));

export default { ...rules3, version: 5, categories: [...Object.keys(sections), 'conflict', 'growth'], sections, rules, excludes: rules3.excludes.filter(pair => pair.every(id => ids.has(id))) };
