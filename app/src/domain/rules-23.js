// Erzählregeln, Version 23, zur Methode 1. Wie Version 21, dazu eigene Texte für Druck und Streit.
import stress from './answers-stress.js';
import rules21 from './rules-21.js';

export default { ...rules21, version: 23, texts: { ...rules21.texts, ...stress } };
