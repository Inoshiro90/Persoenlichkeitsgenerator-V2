// Paare, deren Beschreibungen ab der moderaten Stufe nicht zugleich gelten können. Am Wortlaut der mittleren Beschreibungen geprüft, nicht an den Würfeln.
const split = pairs => pairs.trim().split(/,\s*/).map(pair => pair.split(/\s+/));
const SIDES = [1, -1];

/** Je Eintrag zwei Eigenschaften mit der Seite, auf der sie sich widersprechen: `[a, Seite von a, b, Seite von b]`. */
const CLASHES = [
  // widersprechen sich, wenn beide auf derselben Seite liegen
  ...split(`
KE5 KU1, KS6 S6, A4 Y1, H3 RE, KP1 V2, C4 P1, N1 SP, E1 KM1, C2 P4, C4 P3, H1 KS6, KE1 N4, E1 N1, A4 P1, KT1 KT3, KE3 TO, SP W2, KM2 KV5,
KS3 KZ, KV1 KV4, C4 KE5, KE1 ST, KV4 S7, AN KH4, J2 U4, KR KW1, KV4 KW1, KU1 P3, KH3 KZ, KE3 OB, KV3 KV5, G2 V2, KW1 M4, KM2 KS6, M2 W19,
A3 KV1, K2 N3, KE1 N2, M5 N3, J2 V2, A1 Y1, OB P3, C4 KD4, KE2 N4, HA M4, C4 Z3, E2 S5, A3 KW1
`).flatMap(([a, b]) => SIDES.map(side => [a, side, b, side])),
  // widersprechen sich, wenn sie auf verschiedenen Seiten liegen
  ...split(`
E3 V2, DM H4, S1 X1, AN T1, I1 KO2, E1 SP, AN U9, FS Q6, KG1 KN2, S9 U6, P1 P3, DO U1, N1 ST, HE N3, M4 TR, D1 M1, KV2 KV3, N3 Z3, KH1 W14,
KN1 LE, U3 X3, C1 KE2, G2 KP1, ST W11, H1 S6, HA S7, DE S7, D1 E4, KH3 KS3, KM2 X2, KW1 S7, KR M4, B3 O3, K2 M5, KN1 S11, GE M1, O1 W9,
HA KW1, HE Z3, B2 O2, LE U2, LE S11, C1 Z5, E2 U5, N2 W11, F2 H2, KE5 P3, I1 M1, B3 O1, V3 W21, A3 KV4, KB1 U9, KD4 P3, GE KG2, KE2 Z5,
I1 KZ, FS I1, KM2 S6, J1 U8, L1 W16, O4 TO, KE1 KE2, I1 W3, KE1 U7, C4 KU1, GE KO2, N2 ST, R1 S15, T1 U9, S6 S7, F1 W2, N4 ST, KG2 M1,
I1 Q6, C4 Z5, KS1 X2, KS1 X3, Y1 Y2, KO2 M1, GE I1, D1 I1, A3 KV2, KD1 W22, U7 Z5, S14 T2, KB1 Y1, V1 W13, T3 T4, D3 E4, DO X2, U1 X2,
N2 O4, D1 D3, N4 W20, W6 W7, D2 KD3, P2 Z3
`).flatMap(([a, b]) => SIDES.map(side => [a, side, b, -side])),
  // widersprechen sich nur in dieser einen Verbindung
  ...split(`
P4- V1-, F1+ W3-, J1+ Q5-, KH2+ W14-, KV1- Y1+, H2- KR+, KS3- Y1+, C2- U2+, G2+ KS5+, KZ+ Y2+, KM1- N1+, A2+ KS3+, A2+ Y2+, SP+ ST+,
T2+ T3+, C2- LE+, B2+ W8-, K2+ Q1+, DE- KE3+, KS3- Y2+, H2- S14+, F2+ VE-, P1- Y1+, DE- OB+, W13+ W21+, N3- P2+, A2+ Y1+, HA- U1+, U2+ V1-,
AN- S9+, V1+ Z4+, O2+ W8-, DO+ HA-, A3+ KE3+, W11+ W8-, R1+ W12-, HA+ KV4+, Z4+ Z5+, S14+ VE-, Q5+ U8-, S2+ U5+, T2+ T4+, KV5+ Y1+, A3- S6-,
KV1+ KV2+, KV4+ KZ-, P3+ Z5+, KD1- KD4-, GE+ M2-, KW1+ S6-, LE- S12+, W13+ Z4+, B4+ M1-, KV1+ KV5+, A3+ KV3-, KM2- KW1+, KD4- OB-, U6- X2-,
B4+ FS-, KP1- U4-, F1+ TO-, H2+ Y2+, B4+ I1-, N2+ N4-, P3- Z3+, S1+ S3-, A4- KS5-, A4- G2+, L1+ X4-, DO+ KV1-, DE- F1-, P4- S2-, L1+ W12-,
S2- U2+, B6+ C3-, E1+ ST+, A1+ F1-, I1- M6-, KV5+ Y2+, A2+ KZ-, W1+ X4-, KE1+ W11+, A2+ KH3+, U2+ Z4+, E4+ M1-, KH1- KH4+, R2+ S15-,
W15- W17+, A3+ DO+, C2+ HE+, U7+ Z4+, KH4+ W14-, S12+ U2-, G2- U4-, E2- V5-, KO2+ TO-, A2+ A4-, J2+ KP1-, GE+ TO-, DO+ KW1-, KS5- Y1+,
DM+ RE+, S14- T4-, U2+ W13-, KH4+ T1+, S9- T1+, KV2+ KV4-, KT2- V4+, E2- T4-, KD2- P3-, KE1+ Z3+, T1+ T4+, T3+ Z4-, A4- KS3-, W1- W7+,
DO+ KV4+, KE1+ N1+, S14+ Y2+, A2+ F1-, N2+ W8-, N1+ W11-, KD2- KD4-, U1+ Z4+, G2+ Y1+, S3- T3+, Q1+ Q3+, KS4- X2+, M1+ Y2+, T2+ Z1-,
S14- S3-, KV1+ S7-, Z3+ Z5+, W4- W6+, AN+ S7+, W4- W7+, N4+ W11-, KE5- V1+, I1+ Y2+, R1- R2+, KV1+ KV3+
`).map(pair => pair.flatMap(ref => [ref.slice(0, -1), ref.endsWith('+') ? 1 : -1])),
];
export default CLASHES;

const key = (...sides) => sides.sort().join();
const known = new Set(CLASHES.map(([a, x, b, y]) => key(a + x, b + y)));
/** Widersprechen sich zwei Eigenschaften mit diesen Stufen? Leichte Ausprägungen vertragen sich immer. */
export const clash = (a, levelA, b, levelB) => Math.abs(levelA) > 1 && Math.abs(levelB) > 1 && known.has(key(a + Math.sign(levelA), b + Math.sign(levelB)));
