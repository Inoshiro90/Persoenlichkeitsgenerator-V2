// Erzählregeln, Version 12, zur Methode 2. Wie Version 10, dazu eigene Texte für die Motive.
import motive from './answers-motive.js';
import rules10 from './rules-10.js';

export default { ...rules10, version: 12, texts: { ...rules10.texts, ...motive } };
