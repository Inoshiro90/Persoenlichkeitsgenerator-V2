// Alle Paare, von denen ab Regelwerk 25 nur die auffälligere Eigenschaft antwortet, auch über Abschnitte hinweg. Nach dem Wortlaut der Texte gesammelt.
// Gemeinsame Würfel allein schließen ab Regelwerk 25 nicht mehr aus: Sie sagen nur, dass zwei Eigenschaften oft ähnlich ausfallen, nicht dass ihre Texte sich gleichen.
import similar from './similar.js';

const split = pairs => pairs.trim().split(/,\s*/).map(pair => pair.split(' '));
const apart = ['TR M4', 'KE2 U7'];   // ihre neuen Texte sagen Verschiedenes

export default [
  ...similar.filter(pair => !apart.includes(pair.join(' '))),
  // sagen fast dasselbe, teilen aber kaum Würfel
  ...split(`
HE Z3, U9 KB1, S9 AN, S9 U9, KM2 KS4, KM2 KV5, KP1 G2, KP1 V2, V2 J2, V2 E3, TO O4, KR M4, KR KW1, Z4 L1, Z4 V1, KE2 Z5, O3 B3, KH2 W14,
K3 KG2, KD4 KE5, N1 SP, N2 W11, V4 KT2, DE F1
`),
  // teilen viele Würfel und sagen fast dasselbe
  ...split(`
H1 H2, H1 F2, H1 KS6, H2 F2, H3 RE, E1 E2, E1 KM1, E4 D1, X1 S1, X2 KS1, X3 U3, A2 KS3, A3 A4, C2 P4, C4 Z5, C4 P3, O2 KD2, O3 O4, RE LE,
GE M2, R1 R2, R1 S15, S1 S2, S1 S3, S1 U5, S1 T1, S3 S4, S3 S5, S4 S5, S11 S12, U4 J2, D1 D2, D1 D3, KV2 KV3, KD1 KD2, KD3 KD4, KE1 KE2,
KT1 KT2, E1 N1, E2 S5, E2 U5, X2 X3, X3 KS1, X3 X4, X1 X2, X2 X4, X4 KS1, A4 KS3, O4 N2, I1 M1, ST N2, ST N4, DE HA, M1 D1, M5 K2, S7 S9,
U6 U8, U6 Z1, G2 J2, P1 P2, Y1 Y2
`),
  // Weltbild: teilen viele Würfel, zusammen würde der Abschnitt einseitig
  ...split(`
W1 W2, W1 W3, W1 W4, W1 W5, W1 W6, W1 W7, W1 W8, W1 W9, W1 W10, W1 W12, W1 W13, W1 W16, W1 W22, W2 W3, W2 W6, W2 W7, W2 W9, W3 W4, W3 W6,
W3 W7, W3 W8, W3 W9, W3 W22, W4 W6, W4 W7, W4 W8, W5 W8, W5 W9, W5 W13, W5 W15, W5 W16, W5 W22, W6 W7, W6 W9, W6 W13, W7 W8, W7 W9, W7 W10,
W7 W12, W7 W13, W7 W14, W7 W22, W8 W9, W8 W10, W8 W12, W8 W15, W8 W16, W9 W10, W9 W13, W10 W13, W12 W16, W13 W14, W13 W16, W13 W22, W15 W16,
W15 W18, W16 W18
`),
];
