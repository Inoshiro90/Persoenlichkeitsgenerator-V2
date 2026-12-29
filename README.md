# Persönlichkeitsgenerator

Eine Browser-App, die mit einer eigenen Würfelmethode Persönlichkeiten für erfundene Figuren erzeugt. Sie läuft ohne Server, ohne Konto und ohne KI, alle Daten bleiben auf dem Gerät. Über echte Personen sagt sie nichts aus.

| Ordner | Inhalt |
|---|---|
| `app` | die App, unverändert so ausgeliefert, Einzelheiten in [app/README.md](app/README.md) |
| `app/tests` | automatische Tests, werden nicht veröffentlicht |
| `methode` | Auszug der Methode: Würfelplan, Adjektive und Sätze |
| `pruefung` | Skripte, die den Auszug prüfen und daraus die Methodendateien der App erzeugen |

**Veröffentlichen:** Jede Änderung wird in Chromium, Firefox und WebKit getestet. Bestehen alle Prüfungen, erscheint der Zweig `main` auf GitHub Pages. Einmalig nötig: Settings, Pages, Source auf „GitHub Actions“ stellen.

**Vor jeder Veröffentlichung:** oben in `app/src/texts/changes.js` die neue Version eintragen, dann `node app/tests/make-precache.mjs`.

**Unterstützte Browser:** jeweils die aktuelle und die vorige Hauptversion von Chrome, Edge, Firefox und Safari, dazu Chrome auf Android und Safari auf iPhone und iPad.
