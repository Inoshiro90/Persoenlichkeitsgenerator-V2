"""Phase 0: prüft die Methode nur anhand der fertigen Dateien in pipeline/charaktererschaffung/. Ändert nichts.
Aufruf: python3 pruefe_methode.py [Ordner]. Bricht bei der ersten Abweichung ab."""
import collections, glob, os, re, sys

ORT = os.path.dirname(os.path.abspath(__file__))
QUELLE = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ORT, "..", "..", "pipeline", "charaktererschaffung")
SCHNELL = [1, 11, 26]
AUSGEWOGEN = SCHNELL + [2, 4, 5, 6, 20, 21, 22, 27, 28, 32]
UMFANG = {"Schnell": (SCHNELL, 40, 75), "Ausgewogen": (AUSGEWOGEN, 91, 135), "Vollständig": (list(range(1, 41)), 191, 164)}
STUFEN = [(9, 24, "−3"), (25, 28, "−2"), (29, 31, "−1"), (32, 34, "+1"), (35, 38, "+2"), (39, 54, "+3")]
BOGEN = re.compile(r"<!-- Würfelbogen -->.*?<!-- /Würfelbogen -->", re.S)


def zahl(s):
    return int(s.replace("*", "").replace("−", "-"))


felder, uebernahme, texte, beispiel, instrument = {}, {}, {}, {}, {}
for datei in sorted(glob.glob(os.path.join(QUELLE, "[0-9][0-9]_*.md"))):
    n = int(os.path.basename(datei)[:2])
    if n == 0 or datei.endswith("_old.md"):
        continue
    t = open(datei, encoding="utf-8").read()
    alt = BOGEN.sub("", t)
    for k, z in re.findall(r"^\| (\w+) [^|]+?\|((?: [−*\d]+ \|){9})$", BOGEN.search(t)[0], re.M):
        felder[k], instrument[k] = [zahl(x) for x in z.strip(" |").split("|")], n
    for k, z in re.findall(r"^\| \*\*(\w+)\*\* [^|]+?\|((?: (?:neu|−?\w+\.\d) \|){9})$", alt, re.M):
        uebernahme[k] = [x.strip() for x in z.strip(" |").split("|")]
    for k, block in re.findall(r"^#{3,4} ([A-Z]+\d*) .+\n\n(\*\*Positive Seite: [^#]+)", alt, re.M):
        # je Seite [drei Adjektive, Kernsätze mit ihren Zusätzen für leicht, moderat, stark, drei mittlere Sätze], negativ zuerst
        seiten = {s: [adj.split(", "), [list(z) for z in re.findall(r"^\d+\. (.+)\n   - leicht: (.+)\n   - moderat: (.+)\n   - stark: (.+)$", liste, re.M)], re.findall(r": (.+)", mittel)]
                  for s, adj, mittel, liste in re.findall(r"^\*\*(Positive|Negative) Seite: (.+)\*\*\n\n(- Mittel, leicht: .+\n- Mittel, moderat: .+\n- Mittel, stark: .+\n)\n((?:(?:\d+\.|   -) .+\n)+)", block, re.M)}
        texte[k] = [seiten["Negative"], seiten["Positive"]]
        assert 4 * sum(len(s[1]) for s in texte[k]) == len(re.findall(r"^(?:\d+\.|   -) ", block, re.M)) and all(len(s[0]) == len(s[2]) == 3 and s[1] for s in texte[k]), k
    for k, w, s, stufe in re.findall(r"^\| \*\*(\w+)\*\* [^|]+\| ([\d* ]+) \| (\d\d) \| (\S\d)", alt, re.M):
        beispiel[k] = [int(x) for x in re.findall(r"\d", w)], int(s), stufe

# Umfang, Vollständigkeit, Felder
assert len(set(instrument.values())) == 40 and len(felder) == 191
assert set(felder) == set(uebernahme) == set(texte) == set(beispiel)
assert all(len({abs(f) for f in v}) == 9 for v in felder.values()), "Feld doppelt in einer Eigenschaft"
for name, (bereiche, eigenschaften, anzahl) in UMFANG.items():
    ks = [k for k in felder if instrument[k] in bereiche]
    assert len(ks) == eigenschaften and {abs(f) for k in ks for f in felder[k]} == set(range(1, anzahl + 1)), name
    print(f"{name}: {len(bereiche)} Instrumente, {eigenschaften} Eigenschaften, {anzahl} Felder")
adjektive = [a for t in texte.values() for adj, *_ in t for a in adj]
assert len(adjektive) == len(set(adjektive)) == 1146
assert len({satz for t in texte.values() for *_, mittel in t for satz in mittel}) == 1146, "mittlerer Satz fehlt oder doppelt"
assert sum(len(saetze) for t in texte.values() for _, saetze, _ in t) == 2588

# Übernahmeplan ohne Vorwärtsbezug (KeyError wäre einer), beide Wege nennen dieselben Felder
ursprung, feld = {}, {}
for k, plaetze in uebernahme.items():
    zeile = []
    for i, x in enumerate(plaetze):
        if x == "neu":
            feld[k, i] = felder[k][i]
            zeile.append(((k, i), 1))
        else:
            q, j = x.lstrip("−").split(".")
            u, vz = ursprung[q][int(j) - 1]
            zeile.append((u, -vz if x[0] == "−" else vz))
    ursprung[k] = zeile
    assert [vz * feld[u] for u, vz in zeile] == felder[k], k
assert sorted(feld.values()) == list(range(1, 165))

# Häufigkeit der sechs Stufen exakt ausgezählt
summen = {0: 1}
for _ in range(9):
    neu = collections.Counter()
    for s, w in summen.items():
        for x in range(1, 7):
            neu[s + x] += w
    summen = neu
anteile = [round(100 * sum(summen[s] for s in range(a, b + 1)) / 6**9, 1) for a, b, _ in STUFEN]
assert anteile == [8.7, 19.5, 21.8, 21.8, 19.5, 8.7]

# Referenzfall: Beispielfigur, alle 191 Eigenschaften vom Bogen neu gerechnet
bogen = open(os.path.join(QUELLE, "wuerfelbogen.md"), encoding="utf-8").read().split("## Bogen der Beispielfigur")[1]
augen = {int(a): int(b) for a, b in re.findall(r"\*\*(\d+):\*\* (\d)", bogen)}
assert len(augen) == 164
for k, fs in felder.items():
    w = [augen[f] if f > 0 else 7 - augen[-f] for f in fs]
    assert (w, sum(w), next(s for a, b, s in STUFEN if a <= sum(w) <= b)) == beispiel[k], k
print("Beide Wege gleich, Stufen und Texte vollständig, Beispielfigur stimmt in allen 191 Eigenschaften")
