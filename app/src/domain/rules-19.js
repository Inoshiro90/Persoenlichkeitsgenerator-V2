// Erzählregeln, Version 19, zur Methode 1. Wie Version 17, dazu eigene Texte für den Umgang mit anderen.
import social from './answers-social.js';
import rules17 from './rules-17.js';

export default { ...rules17, version: 19, texts: { ...rules17.texts, ...social } };
