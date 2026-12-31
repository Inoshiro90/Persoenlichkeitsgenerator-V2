// Zuordnung ab Regelwerk 11. Wie sections.js, aber Sinnerleben (L1) steht im Selbstbild: Es beschreibt einen Zustand, kein Streben.
import sections from './sections.js';

export default { ...sections, motive: sections.motive.filter(id => id !== 'L1'), self: [...sections.self, 'L1'] };
