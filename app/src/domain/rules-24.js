// Erzählregeln, Version 24, zur Methode 2. Wie Version 22, dazu eigene Texte für Druck und Streit.
import stress from './answers-stress.js';
import rules22 from './rules-22.js';

export default { ...rules22, version: 24, texts: { ...rules22.texts, ...stress } };
