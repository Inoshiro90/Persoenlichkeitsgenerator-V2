// Erzählregeln, Version 5, zur Methode 1. In acht Abschnitten antworten die auffälligsten Eigenschaften mit ihrem Kernsatz. Nur die mögliche Entwicklung folgt weiter den Regeln der Version 3.
import rules3 from './rules-3.js';
import sections from './sections.js';

/** `retired` hat keine Regeln mehr, nimmt aber eigene Texte aus der Zeit davor auf. */
export default { ...rules3, version: 5, categories: [...Object.keys(sections), 'growth', 'conflict'], retired: ['conflict'], sections, rules: rules3.rules.filter(([, category]) => category === 'growth'), excludes: [] };
