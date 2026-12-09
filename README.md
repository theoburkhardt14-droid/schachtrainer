# Schachtrainer

Lokale Schach-Trainings-App mit drei Bereichen und einem erklärenden Coach.

## Starten

```
npm install
npm run dev
```

Dann http://localhost:5173 öffnen.

## Bereiche

- **Taktik** – ~3.000 Aufgaben aus der Lichess-Puzzle-Datenbank (400–2900), passend zu deiner Wertung ausgewählt.
  Elo-artige Wertung (wird im Browser gespeichert), Themenfilter, Hinweise, Lösung, Widerlegung falscher Züge.
- **Gegen Engine** – Stockfish 19 mit einstellbarer Stärke von 400 bis 3000 Elo.
  Ab 1320 Elo nutzt Stockfish seine eingebaute Begrenzung (`UCI_Elo`), darunter wird schwächeres Spiel simuliert.
- **Eröffnungen** – 13 Eröffnungen (Weiß & Schwarz) mit Lern- und Übungsmodus; jeder Buchzug ist begründet,
  Abweichungen bewertet die Engine. Von jeder Stellung aus kann man gegen die Engine weiterspielen.

## Coach

Der Coach arbeitet komplett lokal: Er kombiniert die Stockfish-Analyse (Bewertung, beste Variante)
mit erkannten Motiven (Gabel, Fesselung, Spieß, Abzug, hängende Figuren, Mattdrohungen, Entwicklung,
Zentrum, offene Linien …) und begründet so eigene Züge, Engine-Züge und bessere Alternativen.

## Mehr Aufgaben laden

```
PER_BUCKET=300 npm run puzzles
```

lädt eine größere Auswahl (pro 100er-Wertungsstufe) direkt von database.lichess.org.

Lizenzen: Aufgaben – Lichess (CC0) · Engine – Stockfish (GPLv3) · Figuren – Lichess-Sets: Staunty, Maestro, California (CC BY-NC-SA 4.0), Chessnut (Apache 2.0), cburnett (GPLv2+), Companion & Alpha (Freeware, nicht-kommerziell)

## Bedienung am Brett

- **Ziehen:** Figur anklicken und Zielfeld klicken, oder per Drag & Drop.
- **Pfeile & Kreise einzeichnen:** Rechtsklick und ziehen = Pfeil, Rechtsklick auf ein Feld = Kreis.
  Farbe: normal grün, mit Shift rot, mit Alt/Strg blau, mit Shift+Alt gelb. Gleiche Form nochmal = entfernen.
  Ein Linksklick aufs Brett löscht alle Zeichnungen und Engine-Pfeile.
- **Züge ansehen:** ⏮ ◀ ▶ ⏭ unter dem Brett oder Pfeiltasten – rein visuell, die Partie bleibt unverändert.

## Auf dem Handy nutzen (GitHub Pages)

`npm run deploy` baut die App und lädt sie in den Zweig `gh-pages` hoch, aus dem GitHub Pages die Seite ausliefert.

- Öffne die Pages-Adresse des Repositorys im Handy-Browser.
- **Android (Chrome):** Menü ⋮ → „Zum Startbildschirm hinzufügen“ bzw. „App installieren“.
- **iPhone (Safari):** Teilen-Symbol → „Zum Home-Bildschirm“.

Die App startet dann im Vollbild mit eigenem Symbol. Wertung, Verlauf und Einstellungen werden im jeweiligen Browser gespeichert – Handy und PC haben getrennte Spielstände.

## Lizenzen der eingebundenen Inhalte

- Taktikaufgaben: [Lichess-Puzzle-Datenbank](https://database.lichess.org/#puzzles), CC0
- Engine: [Stockfish.js](https://github.com/nmrugg/stockfish.js) (Stockfish 19), GPLv3
- Figuren (aus [lichess-org/lila](https://github.com/lichess-org/lila)): Staunty, Maestro, California (CC BY-NC-SA 4.0), Chessnut (Apache 2.0), cburnett (GPLv2+), Companion & Alpha (Freeware, nicht-kommerziell)
