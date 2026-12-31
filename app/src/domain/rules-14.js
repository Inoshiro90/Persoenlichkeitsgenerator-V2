// Erzählregeln, Version 14, zur Methode 2. Wie Version 12, dazu eigene Texte für die Bedürfnisse.
import need from './answers-need.js';
import rules12 from './rules-12.js';

export default { ...rules12, version: 14, texts: { ...rules12.texts, ...need } };
