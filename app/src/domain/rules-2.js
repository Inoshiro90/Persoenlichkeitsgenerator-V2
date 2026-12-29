// Erzählregeln, Version 2, zur Methode 2 mit sechs moralischen Grundlagen (MFQ-2). M2 heißt dort Gleichheit statt Fairness, M6 Verhältnismäßigkeit ist neu.
// Es gelten die Regeln der Version 1, bis auf die hier genannten. Aufbau siehe rules-1.js.
import rules1 from './rules-1.js';

const changed = {
  K14: ['K14', 'conflict', 'M2 M3', 'VE GE', 'Am liebsten hätte ich, dass alle gleich viel haben. Wird es knapp, denke ich trotzdem zuerst an meine eigenen Leute.'],
};
const added = [
  ['K31', 'conflict', 'M2 M6', 'GE U2', 'Alle sollen gleich viel haben, und Fleiß soll sich trotzdem lohnen. Wenn ich etwas aufteilen muss, stehe ich zwischen beidem.'],
];

export default { ...rules1, version: 2, rules: [...rules1.rules.map(rule => changed[rule[0]] ?? rule), ...added] };
