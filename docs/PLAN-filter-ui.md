# Filtermenü neu (Vorgabe vom 2026-12-09)

Ziel: das Filtermenü (Phone-Sheet `#film-filters`, Desktop-Leiste) übersichtlich und schnell bedienbar machen. Dark Mode und gelber Akzent bleiben; Gelb nur für aktive Zustände und Hauptaktionen. **Keine bestehende Funktion geht verloren**; die Filterlogik (`filtering.js`, `filters.js`, `FILTER_CONTROLS`) bleibt, außer wo unten eine Verbesserung steht. Die Oberfläche ist englisch (Wortwahl nach CLAUDE.md: "service", Knöpfe sagen, was sie tun).

## Bleibt

Dark Mode mit gelbem Akzent, viele Filter, einklappbare Bereiche, Suche nach Filmen und Diensten, Trefferzahlen, Dienst-Logos, fester Fuß mit Zurücksetzen und Anwenden, "Only my services".

## Gliederung (fünf Bereiche)

1. **View & services:** gespeicherte Ansichten, Favoriten, eigene Dienste, Dienst-Suche, Dienste an/ab, alle/keine, nur eigene. Dienstwahl standardmäßig kompakt.
2. **Availability & cost:** alle verfügbaren, kostenlos, im Abo, leihen, kaufen, Anzahl Dienste.
3. **Film:** Genre, Laufzeit, Jahr, Bewertung.
4. **Content & origin:** FSK/Altersfreigabe, Originalsprache, Produktionsland, Keywords.
5. **More:** Anzahl Dienste, Änderungen seit dem letzten Sync, Trailer, gesehene Filme, Watchlist, auch nicht verfügbare, weitere Verfügbarkeitsoptionen.

Sortierung ist kein Filter: eigener Abschnitt bzw. eigenes Menü.

## Wireframes (Handy, Dark Mode; schematisch, an das Designsystem anpassen)

**W1 Hauptansicht:** Kopf "Filters" + ✕ · Filmsuche · "Active filters · 4" mit Chips `[Netflix ×] [Free ×] [Action ×] [7+ ×]` · "Services · 10 ticked" mit Logo-Reihe `[+6] ›` und "Only my services" · Kosten als 2×2-Raster mit Zahlen (Available / Free / Subscription / Rent·Buy) · Zeilen Genre ›, Runtime ›, Year ›, Rating ›, Content & origin ›, More › · fester Fuß "4 filters · 373 films" mit `[Clear filters] [Show 373 films]`. Chips sind antippbar, ein Chip setzt nur seinen Filter zurück, Zahl sofort neu.

**W2 Dienste:** eigene Ansicht mit ✕ · Suche · "Only my services" · `[Tick all] [Untick all]` · Gruppen (My subscriptions, Free, Other services) · Zeilen: Checkbox, Logo, Name, Zahl rechts; ganze Zeile tippbar, gleiche Höhe (≥48 px), gewählte deutlich · Fuß "10 services ticked" `[Cancel] [Apply]`. Übernimmt beim Öffnen den Stand; erst "Apply" übernimmt, "Cancel" verwirft. Zahlen gelten unter den übrigen aktiven Filtern.

**W3 Kosten:** große Flächen im 2×2-Raster mit Zahl und Auswahlzustand; Mehrfachauswahl, wenn die Logik es trägt; kurze Erklärung. "Available" muss eindeutig sein (Übersicht oder eigene Bedingung, nicht beides).

**W4 Genre:** Suche · gewählte als Chips oben · alphabetische Liste mit ganzer Zeile tippbar · optional "Any of / All of" (nur wenn die Daten es sinnvoll tragen) · `[Reset] [Apply]`.

**W5 Laufzeit:** Vorgaben (Under 90, 90–120, 120–150, Over 150 min) · eigener Bereich Min/Max als Zahlenfelder plus Doppel-Slider · alles in Minuten.

**W6 Jahr:** Jahrzehnte (Before 1980, 1980s … 2020s) · Von/Bis, keine widersprüchlichen Werte, aktuelles Jahr automatisch.

**W7 Bewertung:** System wählen (nur vorhandene: Letterboxd, TMDB, …) · Mindestwert als Chips/Slider · "Only rated films", Mindestanzahl Stimmen.

**W8 More:** Gruppen Content (Age rating, Language, Country, Keywords ›), Availability (Number of services, Changes ›), Personal (Show seen films, …), Extras (Trailer ›). Aktive Filter je Bereich markiert; Ja/Nein als Checkbox, Komplexes als Unteransicht.

**W9 Aktive Filter und Fuß:** Fuß bleibt sichtbar, verdeckt nichts, zeigt Zahl der Filter und Treffer; Zurücksetzen sekundär, "Show N films" primär; "Remove all" bei den Chips.

**W10 Keine Treffer:** freundliche Meldung, aktive Filter einzeln entfernbar, "Clear all filters", Fuß "0 films" mit "Edit filters". Nie eine leere Fläche ohne Erklärung.

## Designvorgaben

Farben aus den Tokens (`--bg`, `--surface`, `--accent`, …); aktive Auswahl gelbliche Fläche oder Rahmen; Fehler dezent rot. Schrift: Titel 24–28 px, Bereiche 16–18, Labels 14–16, nichts unter 12. Zeilen ≥48 px auf Touch, genug Abstand zwischen Chips. Weniger Rahmen, einheitliche Abstände und Feldhöhen.

## Neue Funktionen (Priorität 3)

Gespeicherte Presets (gibt es als Saved views: anlegen, aufrufen, bearbeiten), fertige Kombinationen (Free to watch, Movie night = 7.5+ und nicht gesehen, Short film = max 100 min), Zufallsfilm aus den gefilterten Treffern (gibt es als "Pick for me": prüfen, dass alle Filter gelten), Dienst-Priorität (Filme auf mehreren eigenen Diensten zuerst, als Sortierung), "Newly added" nach Verfügbarkeitsdatum, Filterverlauf (letzte Kombinationen). Sortierungen: Priority, Rating, Year, Newly added, Popularity, Runtime, Number of services, A–Z.

## Technik

Aktive Filter an einer Stelle (`FILTER_CONTROLS`), keine doppelten Zustände, UI und Daten synchron, Zahlen korrekt (`facetCounts`), Filter einzeln entfernbar, Presets wiederherstellbar, schnell auch mit vielen Filtern, responsiv, Touch-Flächen, Kontrast.

## Reihenfolge

P1: W1, W2, W3, Chips, Fuß, Suchfelder. P2: W4–W8, W10. P3: neue Funktionen und Sortierungen.
