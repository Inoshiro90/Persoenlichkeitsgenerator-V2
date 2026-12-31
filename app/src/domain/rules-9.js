// Erzählregeln, Version 9, zur Methode 1. Wie Version 7, aber Überzeugungen antworten mit eigenen Texten statt mit Kernsätzen.
import belief from './answers-belief.js';
import rules7 from './rules-7.js';

const { M1, M2, M3, M4, M5, M6, ...texts } = belief;   // die alte Moral der Methode 1 misst unter diesen Kürzeln etwas anderes
export default { ...rules7, version: 9, texts };
