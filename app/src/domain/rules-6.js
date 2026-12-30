// Erzählregeln, Version 6, zur Methode 2. In acht Abschnitten antworten die auffälligsten Eigenschaften mit ihrem Kernsatz. Nur innere Konflikte und mögliche Entwicklung folgen weiter den Regeln der Version 4.
import rules4 from './rules-4.js';
import sections from './sections.js';

const rules = rules4.rules.filter(([, category]) => ['conflict', 'growth'].includes(category)), ids = new Set(rules.map(([id]) => id));

export default { ...rules4, version: 6, categories: [...Object.keys(sections), 'conflict', 'growth'], sections, rules, excludes: rules4.excludes.filter(pair => pair.every(id => ids.has(id))) };
