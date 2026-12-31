// Erzählregeln, Version 20, zur Methode 2. Wie Version 18, dazu eigene Texte für den Umgang mit anderen.
import social from './answers-social.js';
import rules18 from './rules-18.js';

export default { ...rules18, version: 20, texts: { ...rules18.texts, ...social } };
