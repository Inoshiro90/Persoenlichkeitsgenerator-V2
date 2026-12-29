"""Schützt die Reihenfolge der Kernsätze. Figuren merken sich nur die Nummer ihres Satzes, deshalb dürfen Sätze nur hinten dazukommen.
Selbsttest: python3 kernsaetze.py"""
import difflib

FREMD = 0.3   # unter dieser Ähnlichkeit gilt ein Satz mit seinen Zusätzen als ausgetauscht, nicht als korrigiert


def aehnlich(a, b):
    return difflib.SequenceMatcher(None, " ".join(a).split(), " ".join(b).split(), autojunk=False).ratio()


def verstoesse(alt, neu):
    """Vergleicht zwei Fassungen {Eigenschaft: [negativ, positiv]}, je Seite [Adjektive, Kernsätze mit Zusätzen, ...]. Wortkorrekturen sind erlaubt."""
    fehler = []
    for k, seiten in alt.items():
        for seite, (_, vorher, *_), (_, jetzt, *_) in zip(("negativ", "positiv"), seiten, neu.get(k, [[[], []]] * 2)):
            if len(jetzt) < len(vorher):
                fehler.append(f"{k} {seite}: {len(vorher) - len(jetzt)} Kernsätze entfernt")
                continue
            for i, satz in enumerate(vorher):
                if jetzt[i] == satz:
                    continue
                werte = [aehnlich(satz, s) for s in jetzt]
                if max(werte) > werte[i]:
                    fehler.append(f"{k} {seite}: Kernsatz {i + 1} steht jetzt an Stelle {werte.index(max(werte)) + 1}")
                elif werte[i] < FREMD:
                    fehler.append(f"{k} {seite}: Kernsatz {i + 1} ist ausgetauscht")
    return fehler


if __name__ == "__main__":
    a, b, c, d = (["Ich halte jedes Versprechen, das ich gebe.", "Bei Fremden bin ich lockerer.", "Meistens auch im Kleinen.", "Lieber sterbe ich."],
                  ["Wer mich fragt, bekommt eine ehrliche Antwort.", "Kranke schone ich aber.", "Gewöhnlich ungefragt.", "Selbst unter Folter."],
                  ["Geld leihe ich nie.", "Freunden schon.", "Auch Werkzeug nicht.", "Eher hungere ich."], ["Schulden zahle ich sofort zurück.", "Kleine vergesse ich.", "Mit Zins.", "Vor dem Essen."])
    pruefe = lambda neu: verstoesse({"X": [[[], [a, b, c]], [[], [a]]]}, {"X": [[[], neu], [[], [a]]]})
    assert pruefe([a, b, c]) == pruefe([a, b, c, d]) == []
    assert pruefe([a, ["Wer fragt, bekommt eine ehrliche Antwort."] + b[1:], c]) == []   # Wortkorrektur
    assert pruefe([a, ["Ganz anders formuliert."] + b[1:], c]) == []   # neuer Kernsatz mit seinen bisherigen Zusätzen
    assert pruefe([a, b]) == ["X negativ: 1 Kernsätze entfernt"]
    assert len(pruefe([b, a, c])) == 2 and len(pruefe([a, c, d])) == 2   # vertauscht, entfernt und hinten aufgefüllt
    assert pruefe([a, b, d]) == ["X negativ: Kernsatz 3 ist ausgetauscht"]
    assert len(verstoesse({"X": [[[], [a]], [[], [a]]]}, {})) == 2
    print("Selbsttest bestanden")
