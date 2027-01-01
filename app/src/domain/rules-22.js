// Erzählregeln, Version 22, zur Methode 2. Wie Version 20, dazu eigene Texte für die Liebe.
import love from './answers-love.js';
import rules20 from './rules-20.js';

export default { ...rules20, version: 22, texts: { ...rules20.texts, ...love } };
