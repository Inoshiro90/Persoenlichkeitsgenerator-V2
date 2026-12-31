// Erzählregeln, Version 15, zur Methode 1. Wie Version 13, dazu eigene Texte für das Selbstbild.
import self from './answers-self.js';
import rules13 from './rules-13.js';

export default { ...rules13, version: 15, texts: { ...rules13.texts, ...self } };
