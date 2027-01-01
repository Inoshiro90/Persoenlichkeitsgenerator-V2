"""Überträgt die Methode aus pipeline/charaktererschaffung/ in die App, nachdem pruefe_methode.py sie geprüft hat.
Aufruf: python3 methode_exportieren.py [Ordner der Methode] [Ordner der App] [bewusst umformulierte Kernsätze, z. B. "H3 positiv: Kernsatz 1,H3 negativ: Kernsatz 3"]
Eine vorhandene Version wird bis auf Überschriften nie geändert, weil gespeicherte Figuren sich darauf beziehen. Weicht der Inhalt ab, zuerst VERSION erhöhen."""
import json, os, random, sys
import pruefe_methode as m
from kernsaetze import verstoesse

VERSION = 2   # 1: Moral nach MFQ-30, 2: Moral nach MFQ-2 (2026-12-28)
APP = sys.argv[2] if len(sys.argv) > 2 else os.path.join(m.ORT, "..", "app")

# Ein Feld heißt nach dem Platz, an dem es zuerst gewürfelt wird. Feldnummern können sich mit dem Plan verschieben.
platz = {nummer: f"{k}.{i + 1}" for (k, i), nummer in m.feld.items()}
namen, titel = {}, {}
for datei in m.glob.glob(os.path.join(m.QUELLE, "[0-9][0-9]_*.md")):
    if datei.endswith("_old.md"):
        continue
    t = open(datei, encoding="utf-8").read()
    if kopf := m.re.match(r"# (\d+) (.+): (.+)\n", t):
        titel[int(kopf[1])] = kopf[2], kopf[3]
        namen |= m.re.findall(r"^#{3,4} ([A-Z]+\d*) (.+)$", t, m.re.M)
titel[2] = titel[2][0], "die Werte"   # So gewünscht am 2026-12-27. In den Originaldateien heißt es „was der Figur wichtig ist“
assert len(titel) == 40 and set(m.felder) <= set(namen)

methode = {
    "version": VERSION,
    "levels": [{"min": a, "max": b, "level": int(s.replace("−", "-"))} for a, b, s in m.STUFEN],
    "scopes": {name: sorted(m.UMFANG[de][0]) for name, de in (("quick", "Schnell"), ("balanced", "Ausgewogen"), ("full", "Vollständig"))},
    "fields": [platz[n] for n in sorted(platz)],
    "instruments": [{"id": n, "name": titel[n][0], "subject": titel[n][1], "traits": [
        {"id": k, "name": namen[k], "fields": [("-" if f < 0 else "") + platz[abs(f)] for f in m.felder[k]]}
        for k in m.felder if m.instrument[k] == n]} for n in sorted(titel)],
}

# Referenzfiguren. Die Beispielfigur steht fertig in den Originaldateien, die übrigen entstehen auf Weg 1 (Würfel übernehmen).
stufe = lambda summe: next(z["level"] for z in methode["levels"] if z["min"] <= summe <= z["max"])
figuren = [{"name": "Beispielfigur", "dice": {platz[n]: m.augen[n] for n in sorted(platz)},
            "results": {k: [w, s, int(st.replace("−", "-"))] for k, (w, s, st) in m.beispiel.items()}}]
for nr in range(1, 6):
    wuerfel, dice, werte = random.Random(nr), {}, {}
    for k, plaetze in m.uebernahme.items():
        werte[k] = []
        for i, x in enumerate(plaetze, 1):
            if x == "neu":
                w = dice[f"{k}.{i}"] = wuerfel.randint(1, 6)
            else:
                q, j = x.lstrip("−").split(".")
                w = werte[q][int(j) - 1]
                w = 7 - w if x[0] == "−" else w
            werte[k].append(w)
    figuren.append({"name": f"Weg 1, Figur {nr}", "dice": dice, "results": {k: [w, sum(w), stufe(sum(w))] for k, w in werte.items()}})

kompakt = lambda x: json.dumps(x, ensure_ascii=False)
zeilen = ",\n".join(f'  {{ "id": {i["id"]}, "name": {kompakt(i["name"])}, "subject": {kompakt(i["subject"])}, "traits": [\n'
                    + ",\n".join("    " + kompakt(e) for e in i["traits"]) + "\n  ] }" for i in methode["instruments"])
kopf = "".join(f'"{k}": {kompakt(methode[k])},\n' for k in ("version", "levels", "scopes", "fields"))
dateien = {
    f"src/domain/method-{VERSION}.js": "// Erzeugt von web-app/pruefung/methode_exportieren.py. Nie ändern, gespeicherte Figuren beziehen sich darauf.\n"
                                       f"export default {{\n{kopf}\"instruments\": [\n{zeilen}\n]\n}};\n",
    f"tests/reference-{VERSION}.json": "[\n" + ",\n".join(map(kompakt, figuren)) + "\n]\n",
}
# Figuren merken sich die Nummer ihres Kernsatzes. Deshalb vor dem ersten Schreiben prüfen, dass jeder an seiner Stelle bleibt.
textdatei = os.path.join(APP, f"src/domain/texts-{VERSION}.js")
if os.path.exists(textdatei):
    bisher = open(textdatei, encoding="utf-8").read().split("export default ", 1)[1].rstrip().rstrip(";")
    # Ein neu formulierter Satz sieht für die Prüfung wie ein Austausch aus. Nur einzeln genannte, gegengelesene Sätze sind ausgenommen, entfernte nie.
    umformuliert = tuple(s + " " for s in sys.argv[3].split(",")) if len(sys.argv) > 3 else ()
    if fehler := [f for f in verstoesse(json.loads(bisher), {k: m.texte[k] for k in m.felder}) if not f.startswith(umformuliert)]:
        sys.exit("Nichts geschrieben. Kernsätze nur hinten anfügen, nie umsortieren, entfernen oder austauschen:\n" + "\n".join(fehler))
ohne_titel = lambda text: m.re.sub(r'"subject": "[^"]*"', "", text)   # Überschriften wirken nicht auf Ergebnisse und dürfen sich ändern
for name, text in dateien.items():
    pfad = os.path.join(APP, name)
    if os.path.exists(pfad):
        if ohne_titel(open(pfad, encoding="utf-8").read()) != ohne_titel(text):
            sys.exit(f"{name} weicht ab. Die Methode hat sich geändert: VERSION erhöhen, die alte Datei behalten.")
    os.makedirs(os.path.dirname(pfad), exist_ok=True)
    open(pfad, "w", encoding="utf-8").write(text)
# Texte wirken nicht auf Ergebnisse. Wortkorrekturen und angefügte Kernsätze brauchen deshalb keine neue Version.
with open(textdatei, "w", encoding="utf-8") as f:
    f.write("// Erzeugt von web-app/pruefung/methode_exportieren.py. Je Eigenschaft [negativ, positiv], je Seite [Adjektive für leicht, moderat, stark] und alle Kernsätze als [Kernsatz, Zusatz leicht, moderat, stark], dann die mittleren Sätze für leicht, moderat, stark.\n"
            "export default {\n" + ",\n".join(f"{kompakt(k)}: {kompakt(t)}" for k, t in ((k, m.texte[k]) for k in m.felder)) + "\n};\n")
print(f"Methode {VERSION}: {len(methode['fields'])} Felder, {len(m.felder)} Eigenschaften, {len(figuren)} Referenzfiguren")
