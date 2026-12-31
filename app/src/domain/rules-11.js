// Erzählregeln, Version 11, zur Methode 1. Wie Version 9, dazu eigene Texte für die Motive, Sinnerleben steht im Selbstbild.
import motive from './answers-motive.js';
import sections from './sections-2.js';
import rules9 from './rules-9.js';

export default { ...rules9, version: 11, sections, texts: { ...rules9.texts, ...motive } };
