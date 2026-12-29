"""Schreibt den Auszug der Methode für das Repository: nur, was pruefe_methode.py und methode_exportieren.py lesen, ohne Erklärungen und Nachweise.
Aufruf: python3 auszug.py [Ordner der Originaldateien] [Zielordner]"""
import glob, os, re, sys

QUELLE, ZIEL = sys.argv[1:]
BLOCK = re.compile(r"^# \d[^\n]+"
                   r"|<!-- Würfelbogen -->.*?<!-- /Würfelbogen -->"
                   r"|^\| \*\*\w+\*\* [^|\n]+\|(?: (?:neu|−?\w+\.\d) \|){9}$"                       # Übernahmeplan
                   r"|^#{3,4} [A-Z]+\d* [^\n]+\n\n\*\*Positive Seite: [^#]+"                          # Adjektive und Sätze
                   r"|^\| \*\*\w+\*\* [^|\n]+\| [\d* ]+ \| \d\d \| [^\n]+", re.S | re.M)            # Beispielfigur
os.makedirs(ZIEL, exist_ok=True)
for datei in sorted(glob.glob(os.path.join(QUELLE, "[0-9][0-9]_*.md"))):
    if not datei.endswith("_old.md") and not os.path.basename(datei).startswith("00_"):
        teile = [re.sub(r"(<!-- Würfelbogen -->).*?(^\| Platz)", r"\1\n\n\2", t.strip(), flags=re.S | re.M) for t in BLOCK.findall(open(datei, encoding="utf-8").read())]
        open(os.path.join(ZIEL, os.path.basename(datei)), "w", encoding="utf-8").write("\n\n".join(teile) + "\n")
bogen = open(os.path.join(QUELLE, "wuerfelbogen.md"), encoding="utf-8").read()
open(os.path.join(ZIEL, "wuerfelbogen.md"), "w", encoding="utf-8").write("# Würfelbogen\n\n## Bogen der Beispielfigur" + bogen.split("## Bogen der Beispielfigur")[1])
