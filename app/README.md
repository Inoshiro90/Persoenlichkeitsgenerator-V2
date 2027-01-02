# Persönlichkeitsgenerator – App

Statische Web-App ohne Build-Schritt. Stand: Phase D, Gezielt erschaffen.

**Starten:** im Ordner `app` `python3 -m http.server 8000` ausführen und `http://localhost:8000` öffnen. Direkt als Datei geöffnet läuft die App nicht, weil Browser Module dann blockieren.

**Neue Version:** oben in `src/texts/changes.js` eintragen, daraus entsteht die Versionsnummer in den Einstellungen.

**Nach jeder Änderung an App-Dateien:** `node tests/make-precache.mjs`. Sonst lädt der Offline-Betrieb die alte Fassung.

**Testen** (nur zur Entwicklung, Node ab 22): in `tests/` einmal `npm install` und `npx playwright install`, danach `npm test`. Andere Engine: `ENGINE=firefox` oder `ENGINE=webkit` davor.

**Erzählregeln ändern:** Regeln stehen in `src/domain/rules-1.js`, Abweichungen für Methode 2 in `rules-2.js`. `rules-3.js` (Methode 1) und `rules-4.js` (Methode 2) sind dieselben Regeln mit den Ausschlüssen aus `excludes.js`. Ab `rules-5.js` antworten die Eigenschaften nach `sections.js` und `similar.js`, ab `rules-25.js` bestimmt allein `similar-2.js`, was nicht zusammen erscheint. Ab `rules-27.js` kommen die Widersprüche aus `clashes.js` dazu. `rules-27.js` (Methode 1) und `rules-28.js` (Methode 2) sind die neuesten. Reine Textkorrekturen sind jederzeit erlaubt. Ändern sich Voraussetzungen, Bestätigungen oder Ausschlüsse, kommt eine neue Datei `rules-29.js` dazu, mit ihrer Methodenversion eingetragen in `src/domain/narrative.js`. Die alte bleibt.

**Mittlere Beschreibungen ändern:** je Stufe ein fester Satz in `pipeline/mittlere_saetze/`, danach exportieren wie bei den Kernsätzen.

**Gespeicherte Daten:** Datenbank 6, JSON-Format 6. Migrationen in `src/infrastructure/db.js` nur anhängen.

**Kernsätze ändern:** Figuren merken sich nur die Nummer ihres Satzes. Wortkorrekturen sind erlaubt, neue Sätze kommen in `pipeline/` ans Ende der Liste einer Seite. Für das Repository danach `pruefung/auszug.py` ausführen, es schreibt den Ordner `methode`. Das Exportskript lehnt Umsortieren, Entfernen und Austauschen ab. Mit der Zahl der Sätze ändert sich auch die Prüfsumme 2588 in `../pruefung/pruefe_methode.py`. `src/domain/sentence-counts.js` und `tests/sentences-before.json` bleiben für immer, wie sie sind.

**Methode ändern:** `method-*.js`, `texts-*.js` und `reference-*.json` nie von Hand ändern. `../pruefung/methode_exportieren.py` erzeugt sie aus den Originaldateien und legt bei Änderungen der Methode eine neue Version an. Diese danach in `src/domain/methods.js` eintragen.

| Ordner | Inhalt |
|---|---|
| `src/core` | Texte, Ereignisse, Fehlermeldungen |
| `src/domain` | Methode, Texte und Erzählregeln als Daten, Würfeln, Sperren, Berechnen, Ableiten, Kurzporträt |
| `src/application` | Figuren erzeugen, ändern, speichern, sichern, einlesen und als Text ausgeben, Erzähltexte bearbeiten |
| `src/infrastructure` | Datenbank, Einstellungen, Dateien, Offline-Betrieb |
| `src/ui` | Gerüst und Arbeitsbereiche |
| `src/texts` | alle sichtbaren Texte |
| `vendor` | M3E 2.14.1 (MIT), Inter (OFL), Lucide (ISC) |
