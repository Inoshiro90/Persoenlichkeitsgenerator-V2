// Erzählregeln, Version 12, zur Methode 2. Wie Version 10, dazu eigene Texte für die Motive, Sinnerleben steht im Selbstbild.
import motive from './answers-motive.js';
import sections from './sections-2.js';
import rules10 from './rules-10.js';

export default { ...rules10, version: 12, sections, texts: { ...rules10.texts, ...motive } };
