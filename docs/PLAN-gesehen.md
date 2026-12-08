# Plan: Gesehene Filme festhalten

Stand 08.12.2026. Noch nicht gebaut, nur geplant. Ersetzt den Schritt L5 in `docs/PLAN-ohne-letterboxd.md`.

## Ziel

- Jedes Profil sieht, welche Filme es schon gesehen hat: mit Datum, auf Wunsch mit Bewertung und Notiz.
- Das geht mit und ohne Letterboxd. Wer Letterboxd nutzt, bekommt dessen gesehene Filme dazu.
- Ein gesehener Film verschwindet von Tonight und aus der Watchlist, damit er nicht wieder vorgeschlagen wird.
- Die Liste gehört zu den Nutzerdaten: Sie steht in der Sicherung und geht nicht verloren, wenn Filmdaten aufgeräumt werden.

## Was es heute gibt

| Was | Wo | Grenze |
|---|---|---|
| Knopf „Watched“ im Drawer | Marke `seen` in `flags` | Kein Datum, keine Bewertung. Die Marke gilt nur, bis Letterboxd den Film als gesehen meldet, dann wird sie gelöscht (`replace_watched`). Ohne Letterboxd bleibt sie, aber es gibt keine Übersicht außer der Liste unter Settings → Data |
| Gesehene Filme von Letterboxd | Tabelle `watched` (Seite `/films/`, täglich) | Nur `lb:<slug>`-Schlüssel, ohne Datum. Ein Zwischenspeicher, nicht in der Sicherung. Genutzt von Together |
| „Hide“ | Marke `watched` in `flags` (Taste `s`) | Heißt nur so in der Datenbank; bedeutet „ausblenden“, nicht „gesehen“ |
| Favoriten mit Status `watched` | Tabelle `favorites` | Nur für Favoriten |

Der Name `watched` steht also schon für zwei andere Dinge. Die neue Tabelle heißt deshalb `seen_films`.

## Was dafür gebraucht wird

1. **Eine Tabelle pro Profil: `seen_films`.**
   - Spalten: `id`, `profile_id`, `tmdb_id`, `title VARCHAR(300)`, `year`, `poster_path VARCHAR(100)`, `runtime`, `seen_on DATE` (darf leer sein: „irgendwann“), `rating` (0,5 bis 5 in halben Schritten, wie Letterboxd), `note`, `source VARCHAR(20)` (`app`, `letterboxd`, `import`), `added_at`.
   - Eine Zeile pro Mal Sehen. So zählt ein Film, der zweimal gesehen wurde, zweimal. Für „gesehen oder nicht“ reicht `tmdb_id`.
   - Index `(profile_id, tmdb_id)` und `(profile_id, seen_on)`.
   - Titel, Jahr, Poster und Laufzeit stehen in der Zeile selbst. Das tägliche Aufräumen löscht Filmdaten nach 150 Tagen; die Liste soll trotzdem Poster und Titel behalten.
   - Nach den MariaDB-Regeln: `id` als Zähler, kein `INSERT OR REPLACE`, Text mit fester Länge.
   - In die Sicherung (`store_backup.py`, Teil `seen`) und in `_OWNED_TABLES`.

2. **Als gesehen markieren.**
   - Der Knopf „Watched“ im Drawer öffnet ein kleines Feld: Datum (heute vorgewählt, „ich weiß es nicht“ möglich), Sterne, Notiz. Ein Klick auf „Save“ reicht, alles andere ist freiwillig.
   - Auch in der Suche: ein Film, der gar nicht auf der Watchlist stand, lässt sich als gesehen eintragen.
   - Eine eigene Taste (Vorschlag `w`). `s` bleibt „Hide“.
   - Ein Toast mit „Undo“.

3. **Was mit der Watchlist passiert.**
   - Ein gesehener Film fällt aus Tonight und dem Grid, wie heute die Marke `seen`.
   - Ein Film der eigenen Liste (`watchlist_items`) wird dort entfernt. Ein Film von Letterboxd lässt sich von hier aus nicht entfernen (keine API); er bleibt ausgeblendet, bis Letterboxd ihn nicht mehr liefert.
   - Ein Filter „Seen“ unter „Filters“ zeigt ihn wieder, für den Fall, dass man ihn noch einmal sehen will.

4. **Letterboxd und Import.**
   - Der tägliche Abruf von `/films/` bleibt. Neue Filme daraus kommen als `source = 'letterboxd'` ohne Datum dazu, wenn eine Zuordnung (`film_ids`) die TMDB-ID kennt.
   - Import unter Settings → Data, wie der Watchlist-Import (L3): Letterboxd `diary.csv` (mit Datum, Bewertung, „Rewatch“) und `watched.csv`, IMDb `ratings.csv` (Datum der Bewertung, Note 1–10 wird halbiert). Mit Vorschau „120 found · 4 already there · 116 new“.
   - Die Marke `seen` in `flags` wird einmal in `seen_films` übernommen (Datum leer) und danach nicht mehr gesetzt. Damit endet auch das Löschen der Marke beim Letterboxd-Abgleich.

5. **Eine Seite „Seen“.**
   - Unter `/seen`, in der Navigation neben „Watchlist“.
   - Poster-Raster wie die Watchlist, neueste zuerst; Umschalter auf eine Tabelle (Datum, Titel, Jahr, Sterne, Quelle).
   - Gruppen nach Jahr und Monat, Suche, Filter nach Bewertung.
   - Ein Klick öffnet den Drawer mit „Watched on …“ und „Remove“.

6. **Statistik.**
   - Auf `/stats` ein Abschnitt: Filme pro Monat, Stunden (aus `runtime`), Durchschnitt der Sterne, meistgesehene Regie und Darsteller (aus den Filmdaten, solange vorhanden).
   - „Von der Watchlist gesehen“: wie viele Filme der Liste gesehen wurden und wie lange sie im Schnitt gewartet haben.

7. **Together.**
   - Ein Film fällt heraus, wenn ein Mitglied ihn in `seen_films` hat, neben den heutigen Regeln (`watched`, Hide).
   - Später möglich: „Nur ich habe ihn gesehen“ als Hinweis statt als Ausschluss.

## TMDB-Kosten

- Markieren aus dem Drawer oder der Suche kostet nichts: Die Filmdaten sind schon geladen.
- Ein Import kostet wie L3 eine Anfrage pro Film ohne bekannte Zuordnung (Titelsuche), IMDb über `/find`. Für 1000 Filme also bis zu 1000 Anfragen, einmalig; die Tagesgrenze gilt.

## Schritte

1. **G1 Tabelle und API:** `seen_films`, Migration auf Layout 6, `GET/POST/DELETE /api/seen`, Sicherung, Profil löschen, die Marke `seen` übernehmen. Tests.
2. **G2 Markieren:** Drawer (Datum, Sterne, Notiz), Suche, Taste, Undo; Grid und Tonight blenden gesehene Filme aus; eigene Liste wird gekürzt.
3. **G3 Seite „Seen“:** Raster, Tabelle, Gruppen nach Monat, Suche.
4. **G4 Import und Letterboxd:** `diary.csv`, `watched.csv`, IMDb `ratings.csv`; der tägliche `/films/`-Abruf trägt neue Filme ein.
5. **G5 Statistik und Together.**

**Erledigt (2026-12-08):** G1 ganz. G2: Drawer-Formular (Tag, Sterne, Notiz), Liste der Sichtungen mit „Remove“, Undo, Grid/Tonight blenden gesehene Filme aus, die eigene Liste wird gekürzt; Settings → Data listet die Sichtungen. Die vier Fragen unten sind nach den Vorschlägen entschieden.

**Erledigt (2026-12-08, Teil 2):** Rest von G2: „Mark watched“ auch bei Filmen aus der Suche (im Drawer mit Formular, auf Seiten ohne Drawer sofort „heute“), Taste `w` (heute, ohne Sterne; `g w` bleibt „Gehe zur Watchlist“). G3: Seite `/seen` (Menüpunkt „Seen“), vom Server gezeichnet, Gruppen nach Monat, „Some day“ zuletzt, Suche nach Titel, „Remove“ je Sichtung. Bewusst weggelassen: eine Tabellen-Ansicht; der Titel führt zu TMDB, weil gesehene Filme nicht mehr im Grid stehen.

**Erledigt (2026-12-08, Teil 3):** G4. Settings → Data „Add films you have seen“: Letterboxd `diary.csv`, `watched.csv`, `ratings.csv` und IMDb `ratings.csv` (nur Filme, keine Serien), mit Vorschau (`/api/seen/import/preview`, `/api/seen/import`, `list_import.parse_seen_csv`, `store.import_seen`). Doppelte (Film + Tag) werden übersprungen; ein Eintrag mit Tag füllt einen ohne Tag. Das Poster kommt aus `films`, wo vorhanden. Der tägliche `/films/`-Abruf trägt Filme mit bekannter TMDB-ID als `source = 'letterboxd'` ohne Tag ein (`adopt_letterboxd_seen`), einmal pro Film. Die Liste „Watched here“ unter Settings → Data ist weg; die Seite „Seen“ ersetzt sie. Grenze: Wer eine Letterboxd-Sichtung hier entfernt, bekommt sie beim nächsten Abruf zurück. Offen: Filter „Seen“ im Grid (Punkt 3), G5.

**Erledigt (2026-12-08, Teil 4):** G5. `/stats` hat den Abschnitt „What have I seen?“ (`watchlist_app/seen_stats.py`, vom Server gezeichnet): gesehene Filme und Sichtungen, Stunden (Laufzeit aus der Sichtung oder den gespeicherten Filmdaten), Sterne im Schnitt, ein Balken je Monat der letzten zwölf, Regie ab zwei Filmen. Together: Ein Film fällt heraus, wenn ein Mitglied ihn in `seen_films` hat. Weggelassen: Darsteller, „von der Watchlist gesehen“ und die Wartezeit (Letterboxd liefert kein Datum, wann ein Film auf die Watchlist kam), „Nur ich habe ihn gesehen“ als Hinweis.

**Erledigt (2026-12-08, Teil 5):** Filter unter Filters → Availability „Also show films I have seen“ (`show-seen`, Adresse `?seen=1`, Chip „Seen shown“). „Also show films I set aside“ zeigt nur noch „Not now“-Filme, nicht mehr die gesehenen. Eine gesehene Karte trägt die Marke „Seen“. Tonight, Vorschläge und „Decide“ lassen gesehene Filme weiter immer weg. Damit ist der Plan umgesetzt.

## Offene Fragen

1. **Mehrmals sehen:** Jede Sichtung als eigene Zeile (Tagebuch, wie Letterboxd) oder nur „gesehen“ mit dem letzten Datum? Vorschlag: eigene Zeilen.
2. **Bewertung:** Sterne 0,5–5 wie Letterboxd, oder 1–10 wie IMDb und TMDB? Vorschlag: Sterne.
3. **Eigene Liste:** Einen gesehenen Film von der eigenen Watchlist **entfernen** oder nur ausblenden? Vorschlag: entfernen; er steht ja dann unter „Seen“.
4. **Letterboxd ohne Datum:** Die Seite `/films/` hat kein Datum. Reicht „irgendwann“, oder soll der Import von `diary.csv` die Daten nachtragen? Vorschlag: beides; ein Import ergänzt das Datum bei vorhandenen Einträgen.
