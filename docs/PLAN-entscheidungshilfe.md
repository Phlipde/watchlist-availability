# Plan: Von der Watchlist zur Entscheidungshilfe

Stand: 02.12.2026. Grundlage: deine Ideenliste („Was schaue ich heute – und lohnt sich dafür ein Dienst?“) und die Impeccable-Kritik vom selben Tag (`docs/CRITIQUE-2026-12-02.md`, 24/36). Jeder Punkt ist gegen den Code geprüft.

Status-Zeichen wie in den anderen Plänen: `[x]` vorhanden, `[~]` teilweise, `[ ]` fehlt, `[–]` abgelehnt.

## Vorab: drei Grenzen der Daten

- **Keine Enddaten.** TMDB/JustWatch sagen nicht, wann ein Film einen Dienst verlässt (schon in B3 gestrichen). Damit fallen „Leaving soon“, „Benachrichtigung bevor ein Film geht“ und Zukunftspunkte auf einer Zeitleiste weg.
- **Keine Preise für Leihen/Kaufen.** TMDB liefert keine Preise, also kein „Rent for €3.99“.
- **Keine Sehdaten.** Die App kennt von Letterboxd nur, *welche* Filme gesehen wurden, nicht *wann* (`watched`-Tabelle ohne Datum). „Filme pro Monat“, „Kosten pro gesehenem Film“ und „deine Liste wächst schneller, als du schaust“ gehen deshalb nicht.

**Material 3:** Die App nutzt kein Material 3, sondern ein eigenes Designsystem (siehe `docs/PLAN-spezifikation-abgleich.md`). Übernommen werden nur die Grundsätze: drei Informationsebenen, kurze funktionale Bewegung, `prefers-reduced-motion` respektieren.

## 1. Abgleich: was es schon gibt

| Idee | Status | Wo |
|---|---|---|
| Surprise me / Pick for me mit Begründung („Why this movie?“) | [x] | `events.js` `pickFilm`, `pickReason` |
| Undo für Hide, Not now, Favorit entfernen | [x] | `film-flags.js` |
| Undo beim Entfernen eines Gratis-Dienstes | [x] | harden, `subscriptions.js` |
| Benachrichtigung: neu auf deinem Dienst, Favorit weg, Kündigungsfrist | [x] | `notifications.py` (`new_available`, `favorite_gone`, `deadline`) |
| Gruppen-Filmabend | [x] | Together (`together.py`); Swipe-Abstimmung „Vote with someone“ (B4, `web/api_vote.py`) |
| Filmvergleich | [x] | `compare.js` |
| Eigene Sammlungen aus Filtern | [x] | gespeicherte Ansichten (Views-Menü) |
| Export, Kalender | [x] | CSV, ICS |
| Offline-Watchlist, Datenquelle und Sync-Zeit | [x] | Service Worker, S2, About |
| Film teilen | [x] | Drawer „Share“ |
| „Where should I watch this?“ | [x] | `bestway.js`, ein Hauptknopf im Drawer |
| Abo-Optimierer (Szenarien, Rotation, What-if) | [x] | `costs.py`, `planner.js`; Zahlen in harden vereinheitlicht |
| Priorität | [x] | Favorit |
| Duplikate erkennen | [–] | eine Letterboxd-Watchlist kann keinen Film doppelt enthalten |
| Persönliche Bewertung in der App | [–] | Letterboxd bewertet schon; zwei Bewertungen würden auseinanderlaufen |
| Rewatch-Status | [–] | kein Mehrwert ohne Sehdaten |
| Personal Taste Profile | [–] | bräuchte eigene Empfehlungslogik/KI, im Plan B schon „nicht machen“ |
| Erweiterte soziale Funktionen | [–] | im Plan B „nicht machen“ |

## 2. Wellen

Jede Welle läuft parallel, jede Aufgabe in einer eigenen Arbeitskopie mit eigenen Dateien. Modell in Klammern.

### Welle 1

**W1. Tonight als Entscheidungshilfe (Opus, Fork)** — `tonight-page.js`, `events.js`, `tonight.html`, neues Modul `decide.js`
- [x] Jeder Film nur einmal auf Tonight, in seiner besten Reihe (Kritik P2).
- [x] Oben eine Reihe „Top picks for tonight“ (Watchlist-Reihenfolge × Bewertung × passt heute).
- [x] Höchstens 4 Chips sichtbar; die Stimmungen in einem Menü „Mood“. (Umgesetzt als Menü „More“, darin auch „New this week“.)
- [x] **„Help me decide“:** kurzer Ablauf mit 3 Fragen (Zeit, Stimmung, nur meine Dienste oder auch Leihen), danach höchstens 3 Filme mit Begründung aus `pickReason`. „Roulette“ ist derselbe Ablauf: 3 Karten, „Neu würfeln“.
- [x] Auf dem Handy liegt der Einstieg im Daumenbereich.

**W2. Filterwand entschärfen (Sonnet)** — `film-filters.html`, `filterbar.js`
- [x] Keyword als Suchfeld mit Vorschlägen statt Auswahl mit 1260 Einträgen; nur Keywords mit mindestens 3 Filmen.
- [x] Pro Bereich (Laufzeit, Jahr, Bewertungen) Chips **oder** Regler, nicht beides.
- [x] „More filters“ in drei eingeklappten Gruppen.

**W3. Subscriptions und Stats (Opus)** — `subscriptions.html`, `subscriptions.js`, `stats.html`, `partials/statistics.html`, `stats-sections.js`
- [x] /subscriptions beginnt mit einer Antwort: „Behalten, kündigen oder testen?“ (aus den vorhandenen Empfehlungen).
- [x] Stats-Abschnitte, die /subscriptions doppeln, durch einen Link ersetzen.
- [x] Aussagesätze nur aus vorhandenen Daten, z. B. „Netflix deckt 32 % deiner Watchlist ab, 12 Filme gibt es nur dort.“
- [x] Reste aus harden: Der Link „Rent only“ führt zu `/watchlist?cost=rent` und zeigt 0 Filme, solange kein Leih-Shop angehakt ist; die Zähler auf /subscriptions veralten nach dem Entfernen eines Gratis-Dienstes ohne Neuladen.

**W4. Drawer: Verlauf und „Gesehen“ (Sonnet)** — `drawer.js`, `film-details.js`, `film-meta.js`, neue API für Änderungen eines Films, `film-flags.js`
- [x] **Verfügbarkeits-Verlauf:** nur vergangene Ereignisse aus der gespeicherten Änderungshistorie („12 Nov: new on Netflix“, „3 Dec: gone from Sky Go“); erscheint erst ab 2 Ereignissen.
- [x] **„Mark watched“:** neuer gespeicherter Wert (nicht `watched`, das heißt intern schon „Hide“). Blendet den Film aus, bis der nächste Letterboxd-Abgleich ihn als gesehen liefert, und bietet einen Link „Log on Letterboxd“.

### Welle 2 (nach Welle 1, weil sie `rendering.js` und `app.js` teilen)

**W5. Filmkarte** — `rendering.js`, CSS
- [x] Eine Statuszeile nur für die Ausnahme: „Extra cost“ (Leihen/Kaufen/Ausland); enthaltene Filme bleiben ohne Pill.
- [x] Die Quelle der Bewertung sichtbar (Letterboxd oder TMDB).
- [x] Endzeit auf dem Handy nicht abgeschnitten.

**W6. Mehrfachauswahl** — `app.js`, `film-flags.js`
- [x] Auswahlmodus in der Watchlist; Leiste „5 selected · Hide · Not now · Favorite“ mit Undo.

**W7. Fertige Sammlungen** — `saved-views.js`
- [x] Eingebaute Ansichten im Views-Menü: „Hidden gems“ (hoch bewertet, wenige TMDB-Stimmen), „Short but highly rated“, „Only on one of my services“, „Forgotten favorites“ (Favoriten, die am längsten auf der Liste stehen).

**W8. Zuletzt angesehen und Suchverlauf** — `search.js`, `profile-storage.js`
- [x] Die letzten 10 geöffneten Filme und die letzten Suchen im Suchdialog, pro Profil im Browser gespeichert, mit „Clear“.

**W9. Swipe auf Karten — abgelehnt (Entscheidung 2026-12-07)**
- [–] Nur im Watchlist-Raster auf dem Handy: rechts = Favorit, links = Not now, immer mit Undo. Auf Tonight nicht (kollidiert mit den waagrechten Reihen und der Zurück-Geste des Handys).

### Später oder geparkt

- [x] „Free becomes paid“-Benachrichtigung (2026-12-09): `history.diff_scans` kennt zwei neue Änderungen pro Dienst, `now_paid` (war free/ads, jetzt nur noch flatrate/rent/buy) und die Gegenrichtung `now_free`. Gleiche Zwei-Scan-Regel wie bei „weg“ (ein Scan mit Aussetzer meldet nichts); ein Dienst, der ganz verschwindet, bleibt „removed“; Scans ohne Angebotsarten (alte Listen, leere Arten) melden nichts. Anzeige: Changes-Tab (Pills „Now free“ / „No longer free“, Filter „Any change“), Verlauf im Drawer, Statistik „What has changed?“. Push: neues Ereignis `now_paid` „A film is no longer free on my services“ (Standard aus), `now_free` läuft unter „A film becomes available or free on my services“. RSS: nur `now_free` („is now free on“), Verluste nicht (wie bei „removed“). Backup: `validation.CHANGE_KINDS` erweitert. Kein Kartenabzeichen (`apply_changes` ignoriert die neuen Arten), Wochenzusammenfassung, Tile und Home-Assistant-Sensoren unverändert. Nicht gebaut: flatrate → nur rent/buy.
- [x] Swipe-Abstimmung zu zweit (B4), gebaut 09.12.2026: „Vote with someone“ im Dialog „Help me decide“ macht einen Link (24 h, kein Konto) zu 10 Filmen von Tonight; beide antworten mit ♥/✕ (Knöpfe, Pfeiltasten, Wischen nur zusätzlich), danach „You both liked 3 films“. Details und Abweichungen in `PLAN-fehler-und-features.md` B4. Die abgelehnte W9 (Wischen auf Karten im Raster) bleibt abgelehnt: gewischt wird nur auf der eigenen Abstimmungsseite.
- [x] (erledigt, siehe `PLAN-fehler-und-features.md` A7) A7: Abroad als Dropdown; Watchlist-Suche zeigt auch Filme ohne deine Dienste.

## 3. Offene Entscheidung

1. W9: Swipe-Gesten auf den Karten im Watchlist-Raster (Handy) ja oder nein?
