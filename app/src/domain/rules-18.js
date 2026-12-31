// Erzählregeln, Version 18, zur Methode 2. Wie Version 16, dazu eigene Texte für die Verhaltensmuster.
import behaviour from './answers-behaviour.js';
import rules16 from './rules-16.js';

export default { ...rules16, version: 18, texts: { ...rules16.texts, ...behaviour } };
