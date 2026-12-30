// Eigenschaften desselben Abschnitts, die fast dasselbe beschreiben, obwohl sie kaum Würfel teilen. Nach Bedeutung von Hand gesammelt.
// Davon antwortet nur die auffälligere, gleich in welche Richtung sie ausfallen. Paare mit vielen gemeinsamen Würfeln erkennt schon `related`.
export default `
DO U1, LE U2, LE S11, LE S12, LE KN1, S11 KN1, S12 KN1, S12 U2, U2 S11, U2 KN1, ST N1,
AN U9, N2 N4, N2 KE1, N4 KE1, N4 KE2, KE2 U7,
GE KG2, TR M4, W8 W11, W15 W17, W19 M2, R2 S15, KT1 KT3,
H4 DM, H4 S1, H4 X1, DM S1, DM X1, S6 S7, T2 T3, T2 T4, S5 T4,
C4 KE5, P3 KE5, KU1 KE5, KE3 OB, Z3 N3,
VE F2, KS3 KH3, KZ KS3, I1 FS, KG1 KN2,
J1 Q5, J1 U8, U8 Q5, Q1 K2,
A4 Y1, P1 Y1, Y1 KB1, KV1 KV4, A3 KV2, A3 KV4, G1 KH2, V4 V5, G2 V2
`.trim().split(/,\s*/).map(pair => pair.split(' '));
