// Erzählregeln, Version 21, zur Methode 1. Wie Version 19, dazu eigene Texte für die Liebe.
import love from './answers-love.js';
import rules19 from './rules-19.js';

export default { ...rules19, version: 21, texts: { ...rules19.texts, ...love } };
