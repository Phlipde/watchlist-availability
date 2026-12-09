# UI/UX-Konzepte (9.12.2026)

Fünf Konzepte von Philipp: Film-Detailansicht, globale Suche, Tonight, Seen, Dienst-Sheet. Pro Punkt steht,
was gebaut wird, was es schon gibt und was nicht geht (mit Grund). Grundsätze für alle Teile:

- Das Design-System bleibt (Tabler/Bootstrap, OKLCH-Tokens in `app.css`, Gold als einziger Akzent).
  Kein Material 3: das wäre ein Stilbruch auf einer Seite oder ein Neubau der ganzen App.
- Die Oberfläche bleibt Englisch (Umstellung nur für die ganze App, siehe `PLAN-sprachen.md`).
- Nichts erfinden: Daten kommen von TMDB (JustWatch-Daten) und Letterboxd. TMDB liefert **keine Preise,
  keine Links je Angebot, keine Ablaufdaten**. Alles, was darauf beruht, entfällt.
- Kein "Lang drücken": auf dem Handy für Textauswahl/Link-Vorschau belegt; jede Aktion hat einen sichtbaren Knopf.

## 1. Film-Detailansicht (Drawer)

Schon da: Gruppen Free/Subscription/Rent/Buy mit Haken für eigene Dienste, Buy eingeklappt mit Anzahl,
Ausland nach Dienst gruppiert mit Flaggen und VPN-Hinweis, "Gone from … · since …", Historie
(`history.py`, Zwei-Scan-Regel gegen TMDB-Aussetzer), gelber Knopf nach `bestway.js`, Aktionsleiste,
Beschreibung mit "more", Besetzung, Reihe, ähnliche Filme, Schlagwörter, externe Links, FSK.

Bauen:
- D1 Änderungen: "Gone from" dezent warm (orange) statt grau; "Availability history (n)" aufklappbar schon ab
  einer Änderung. Datum ehrlich: die App kennt nur den Scan, der die Änderung bemerkt hat ("noticed 5 Dec").
- D2 Ausland: kostenlose Angebote im Ausland auch auf fremden Diensten zeigen, gekennzeichnet, unter den eigenen.
- D3 Karussells "Same director" / "Same cast" aus der eigenen Watchlist (keine TMDB-Anfragen).
- D4 Feinschliff nach Wireframe: Zusammenfassung "Other services (10) · 3 abroad", Gruppenüberschriften, Abstände.

Nicht: Preise, Direktlinks je Angebot, IMDb-Bewertung (keine Quelle); "Free" vor eigenen Diensten (filmfriend
braucht einen Bibliotheksausweis, TMDB unterscheidet das nicht); einstellbare Reihenfolge des Knopfs;
"Watchlist"-Knopf (die App schreibt nie zu Letterboxd); eigene Seite "Alle Angebote" mit Filtern.

## 2. Globale Suche

Schon da: Suchfeld fest, Ergebnisse scrollen; Escape/Enter/Pfeiltasten, `/`; 250 ms Debounce, Cache im Browser
und 6 h auf dem Server; Ranking exakt > Anfang > Wortanfang > enthält > ein Tippfehler, Akzente egal, Original- und
lokaler Titel; Gruppen Watchlist → People → Other films; Watchlist-Filme fliegen aus "Other films" (TMDB-ID);
"Recently viewed" und "Recent searches" pro Profil.

Bauen:
- S1 Anzahl rechts neben jeder Gruppenüberschrift; Gruppen mit Überschrift und dezenter Linie trennen.
- S2 Zweite Zeile: andere Filme "Jahr · Genre · ★ TMDB" (steckt schon in der TMDB-Antwort); Watchlist-Filme mit ★,
  "Not streaming" einheitlich gedämpft.
- S3 Personen kompakter, mit Rolle (Director/Cast) aus den vorhandenen Daten.
- S4 Neue lokale Gruppen: Collections (Feld `collection`) und Keywords (`/watchlist?keyword=`).
- S5 Letzte Suchen einzeln löschbar.
- S6 Leerer Zustand mit Suchbegriff und Tipps.

Nicht: Serien (Letterboxd kennt keine), Trending (TMDB-Anfrage je Öffnen, ohne Bezug zur Watchlist),
Abkürzungslisten ("LOTR"), Typ-Filter und Filtermenü (dafür gibt es `/watchlist`), Personenfotos (eine
TMDB-Personensuche je Eingabe).

## 3. Tonight

Schon da: Spartipp, "N films available on M services", Together (Mehrfachauswahl, Watchlists aller,
gesehen/versteckt fällt raus, Dienste aller), "Fits tonight" mit Endzeit aus den Einstellungen, Top picks,
New, Free, Reihen je Dienst, Recently gone, Help me decide (Zeit, Stimmung, Ort, extra), "Pick for me" mit Grund.

Gebaut (Branch `claude/tonight-polish`):
- T1 Handy-Header zeigt den Seitennamen ("Tonight") statt der gekürzten Marke ("Watchlist").
- T2 "Ends 22:30" in einer eigenen Zeile auf den Karten (auf dem Desktop schnitt die Ellipse es ab).
- T3 "Help me decide" schwebt weiter im Daumenbereich, schrumpft aber beim Runterscrollen zum Würfel.
- T4 Spartipp lesbar: "All your films on MUBI are also on other services" / "None of your films is on X".

Bewusst nicht (Entscheidung aus `CRITIQUE-2026-12-02.md` vom selben Tag): Chip-Reihe mit vielen Filtern auf
Tonight (die Kritik hat 9 Chips auf einen reduziert; der Rest steckt in Help me decide); Help-me-decide oben
(war außerhalb des Daumenbereichs). Nicht möglich: Leaving soon (keine Ablaufdaten), Continue watching
(keine Wiedergabedaten), Trending (nur Watchlist-Filme). Keine Begrüßung ("Good evening") – Text ohne Nutzen.

Gebaut (danach):
- T5 Dienst-Logos unter "N films available on M services" als Links ins Grid (`?providers=`, in Together mit
  `?together=` und Besitzer-Initiale), höchstens 6 Logos, dann "+N" zur Watchlist (`service-links.js`).
- T6 "Why this pick": eine gedämpfte Zeile auf den Top-picks-Karten aus `pickReason`, ohne die Bewertung (steht
  schon auf der Karte); leer, wenn `pickReason` nichts hat.
- T7 Weitere Reihen laden beim Scrollen automatisch statt hinter "More rows".

## 4. Seen

Schon da: Liste nach Monat, Titelsuche, Entfernen; Datenmodell `seen_films` mit mehreren Sichtungen pro Film,
Sterne und Notiz (Formular im Drawer).

Bauen:
- N1 Kompakte Zeilen statt großer Poster (Poster 2:3 klein, Titel, Jahr · Genre · Laufzeit, eigene Sterne,
  Datum); Antippen öffnet die Details; Menü (…) für Aktionen.
- N2 Kennzahlen oben: Filme gesamt, dieses Jahr (Handy: zwei nebeneinander), Stunden, Ø eigene Sterne.
- N3 Sortierung (zuletzt/älteste, A–Z/Z–A, Erscheinungsjahr, eigene Sterne, Laufzeit), pro Gerät gemerkt.
- N4 Filter (Genre, Erscheinungsjahr, eigene Sterne, gesehen im Jahr) als Chips einzeln entfernbar; Suche
  auch nach Regie und Besetzung.
- N5 Monatsgruppen mit Anzahl und Stunden, einklappbar; Gruppierung Monat / Jahr / keine.
- N6 Entfernen mit Undo-Toast; Mehrfachauswahl über einen "Select"-Knopf (nicht lang drücken).
- N7 Sichtungen: "Watched 3×", letzte Sichtung, alle Daten im Drawer, "Watched again" (gibt es im Formular).
- N8 Leere Zustände mit Handlungsaufforderung.

Nicht: Anbieter der Sichtung (nicht gespeichert). Erweiterte Statistiken (Genres, Regie, pro Jahr) gehören auf
`/stats`, nicht auf Seen.

## 5. Dienst-Sheet für Dienste, die man nicht hat

Das Sheet auf `/subscriptions` beantwortet "Was verliere ich beim Kündigen?" und gibt es deshalb nur für eigene
Dienste. Für fremde Dienste die umgekehrte Frage, "Was bekomme ich beim Buchen?":
- B1 Zeilen in "Worth booking" öffnen ein Sheet: "Would add" (Filme, die auf keinem eigenen Dienst laufen, mit
  Postern), Stunden und Tempo, "Also on yours" (was man ohnehin hat). € / Film nur mit eingetragenem Preis.
