// Erzählregeln, Version 16, zur Methode 2. Wie Version 14, dazu eigene Texte für das Selbstbild.
import self from './answers-self.js';
import rules14 from './rules-14.js';

export default { ...rules14, version: 16, texts: { ...rules14.texts, ...self } };
