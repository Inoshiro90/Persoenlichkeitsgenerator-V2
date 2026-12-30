// Erzählregeln, Version 6, zur Methode 2. In acht Abschnitten antworten die auffälligsten Eigenschaften mit ihrem Kernsatz. Nur die mögliche Entwicklung folgt weiter den Regeln der Version 4.
import rules4 from './rules-4.js';
import sections from './sections.js';

/** `retired` hat keine Regeln mehr, nimmt aber eigene Texte aus der Zeit davor auf. */
export default { ...rules4, version: 6, categories: [...Object.keys(sections), 'growth', 'conflict'], retired: ['conflict'], sections, rules: rules4.rules.filter(([, category]) => category === 'growth'), excludes: [] };
