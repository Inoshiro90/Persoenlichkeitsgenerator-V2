// Erzählregeln, Version 11, zur Methode 1. Wie Version 9, dazu eigene Texte für die Motive.
import motive from './answers-motive.js';
import rules9 from './rules-9.js';

export default { ...rules9, version: 11, texts: { ...rules9.texts, ...motive } };
