// Erzählregeln, Version 17, zur Methode 1. Wie Version 15, dazu eigene Texte für die Verhaltensmuster.
import behaviour from './answers-behaviour.js';
import rules15 from './rules-15.js';

export default { ...rules15, version: 17, texts: { ...rules15.texts, ...behaviour } };
