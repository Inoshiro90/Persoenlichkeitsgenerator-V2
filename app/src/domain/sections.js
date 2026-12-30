// Zu welchem Abschnitt der Erzähltexte jede Eigenschaft gehört, jede genau einmal. Veröffentlichte Regelwerke beziehen sich darauf, Änderungen also nur in einer neuen Datei.
const split = sections => Object.fromEntries(Object.entries(sections).map(([category, ids]) => [category, ids.split(' ')]));

export default split({
  motive: 'H3 DO RE LE HE ST U1 U2 S11 S12 B1 B2 B3 B4 B5 B6 L1 L2 N1 KN1',
  need: 'E3 X3 O1 SP AN HA S9 S13 U3 U6 U7 U9 N2 N4 KE1 KE2 KE4',
  belief: 'SG NA GE TO TR W1 W2 W3 W4 W5 W6 W7 W8 W9 W10 W11 W12 W13 W14 W15 W16 W17 W18 W19 W20 W21 W22 M1 M2 M3 M4 M5 M6 R1 R2 R3 S14 S15 K3 KG2 KO1 KO2 KT1 KT2 KT3 KL1',
  self: 'H4 X1 DM S1 S2 S3 S4 S5 S6 S7 S8 S10 U5 Z1 Z2 T1 T2 T3 T4',
  behaviour: 'X4 C1 C2 C3 C4 O2 O3 O4 DE KR OB Z3 Z4 Z5 N3 P2 P3 P4 K1 KD1 KD2 KD3 KD4 KE3 KE5 KU1',
  social: 'H1 H2 E4 X2 A1 A2 I1 FS VE KZ F1 F2 D1 D2 D3 Y2 KS1 KS2 KS3 KS4 KS6 KH1 KH3 KH4 KM2 KG1 KN2 KW1 KP1',
  love: 'U4 U8 K2 J1 J2 Q1 Q2 Q3 Q4 Q5 Q6',
  stress: 'E1 E2 A3 A4 G1 G2 P1 V1 V2 V3 V4 V5 V6 Y1 KS5 KV1 KV2 KV3 KV4 KV5 KH2 KM1 KB1',
});
