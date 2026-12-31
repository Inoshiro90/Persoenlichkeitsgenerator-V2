// Erzählregeln, Version 13, zur Methode 1. Wie Version 11, dazu eigene Texte für die Bedürfnisse.
import need from './answers-need.js';
import rules11 from './rules-11.js';

export default { ...rules11, version: 13, texts: { ...rules11.texts, ...need } };
