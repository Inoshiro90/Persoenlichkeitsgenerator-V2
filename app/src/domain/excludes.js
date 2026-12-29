// Regelpaare, die über dieselbe Lage Gegenteiliges sagen. Von jedem Paar erscheint nur der besser gestützte Text.
// Veröffentlichte Paare nie ändern, Figuren beziehen sich darauf. Durchsicht aller Paare: phase-c-regelpaare.md.
export default `
M14 M17, M17 M13, M03 N12, N03 N12, K01 N12, K05 N12, K28 N12, K12 N12, M09 V15, N10 V15, K27 V15, M13 E16, M19 S09, M20 S04, N09 E12,
N17 V04, N17 K19, N17 S01, N17 K08, S19 S20, S20 K24, S20 K08, S20 S04, K08 K09, B09 V01, B09 B11, B09 B05, B09 B02, S02 S03, S03 S09,
S07 S05, S07 N04, S09 S10, S09 S11, S09 S12, S09 S13, S09 S14, S09 K26, S09 K22, S09 B22, S10 S11, S10 S13, S14 S12, S14 K22, S12 K26,
K26 K22, V02 V26, V04 V05, V03 V18, V03 V16, V29 V20, V14 B27, V14 N13, K15 B27, V18 V22, V18 M11, V18 N16, V18 K18, V23 K13, B03 B14,
B03 B23, B03 K20, B06 B27, B16 B17, B17 B19, B16 K11, B18 B20, K23 S05, K23 N04
`.trim().split(/,\s*/).map(pair => pair.split(' '));
