# Plan: Die App ohne Letterboxd nutzen

Stand 10.12.2026. L1 bis L4 sind gebaut (Stand je Schritt unten, am 10.12.2026 im Code geprüft). L5 ist in `docs/PLAN-gesehen.md` (G1–G5) aufgegangen. Die offenen Fragen unten sind nicht entschieden.

## Ziel

- Wer kein Letterboxd hat, führt seine Watchlist direkt in der App: Filme suchen, hinzufügen, entfernen, importieren.
- Wer Letterboxd hat, kann beides nutzen. Die eigene Liste **ergänzt** die Letterboxd-Liste (entschieden 08.12.2026). Abruf über den Benutzernamen und Import aus Letterboxd bleiben.
- Alles andere bleibt gleich: Dienste, Filter, Tonight, Together, Benachrichtigungen.

## Wo Letterboxd heute steckt

1. **Quelle der Watchlist** (`scan_run.load_watchlist`):
   - Der Benutzername ruft die öffentliche Watchlist ab.
   - Profil 1 kann stattdessen ein CSV-Export im Download-Ordner liefern.
   - Im Scan-Panel lässt sich ein CSV hochladen; das startet aber nur einen Scan und wird nicht als Liste gespeichert.
   - Ohne Namen und ohne CSV bricht der Scan ab: „Add your Letterboxd username in Settings or upload a watchlist CSV.“
2. **Gesehene Filme:** Die Seite `/films/` wird täglich abgerufen. Sie ist für Together wichtig, damit gesehene Filme dort herausfallen.
3. **Zuordnung zu TMDB:** Titel und Jahr aus Letterboxd werden bei TMDB gesucht. Daraus entstehen die unsicheren Treffer und die Seite „Unmatched films“.
4. **Erster Start:** Die Startseite fragt nach dem Letterboxd-Namen (`needs_username` in `web/pages.py`).
5. **Links:** Der Letterboxd-Link im Drawer und die Taste `l`. Das sind öffentliche Filmseiten, die gehen auch ohne Konto.

## Was dafür gebraucht wird

1. **Eine eigene Watchlist pro Profil.**
   - Neue Tabelle `watchlist_items` mit `profile_id`, `tmdb_id`, `title`, `year`, `added_at`.
   - Nach den MariaDB-Regeln anlegen: kein `INSERT OR REPLACE`, Schlüssel mit fester Länge.
   - Die Tabelle ist Nutzerdaten, keine Filmdaten. Sie gehört deshalb **in die Sicherung**.
2. **Hinzufügen und entfernen.**
   - Die Suche nach anderen Filmen gibt es schon (`/api/search`, `/api/film/<id>` mit Anbietern). Dort kommt ein Knopf „Add to watchlist“ dazu.
   - Im Karten-Menü und im Drawer kommt „Remove from watchlist“ dazu. Das geht nur bei Filmen aus der eigenen Liste, denn Letterboxd lässt sich von hier aus nicht ändern (keine API).
3. **Der Scan nimmt beide Quellen.**
   - Letterboxd-Liste und eigene Liste werden zusammengelegt; ein Film, der in beiden steht, zählt einmal (`tmdb_id`).
   - `WatchlistEntry` bekommt `tmdb_id`. Eigene Einträge brauchen deshalb keine Titelsuche. Das bedeutet keine falschen Treffer und eine TMDB-Anfrage weniger pro Film.
   - Ein Profil ohne Letterboxd-Namen mit eigener Liste ist kein Fehler mehr.
4. **Import, damit niemand alles abtippt.**
   - Ein Letterboxd-CSV landet in der eigenen Liste und ist dann dauerhaft gespeichert. Den Parser dafür gibt es schon.
   - Für eine IMDb-Liste als CSV (Spalten `Const` = `tt…`, `Title`, `Year`) gibt TMDB `/find/{imdb_id}` den Film genau zurück. Das kostet einmalig eine Anfrage pro Film.
   - Vor dem Import zeigt eine Vorschau „12 found · 3 already there · 9 new“, so wie es der Import der Favoriten schon macht.
5. **„Gesehen“ ohne Letterboxd.**
   - Die vorhandenen Marken „Hide“ (`watched`) und „seen“ reichen.
   - Together beachtet sie schon, denn ein Film, den ein Mitglied ausgeblendet hat, fällt heraus.
   - Neu ist nur ein Wahlpunkt: Ein Film, der als gesehen markiert wird, kann von der eigenen Liste verschwinden. Als Vorschlag gilt: er bleibt, aber ausgeblendet.
6. **Erster Start ohne Letterboxd.**
   - Statt nur nach dem Namen zu fragen, bietet die Startseite drei Wege an: „Letterboxd-Name eintragen“, „Filme suchen und hinzufügen“, „Liste importieren (CSV)“.
   - Das passt zu F5 (Einstieg für Freunde): Wer kein Letterboxd hat, kommt trotzdem rein.
7. **Settings:** Ein Bereich „Watchlist“ mit dem Letterboxd-Namen (freiwillig), der Anzahl der eigenen Filme, Import und Export.

## Was gleich bleibt

- Die Filmdaten, die Anbieter, alle Filter, Tonight, die Statistiken und die Feeds arbeiten auf dem Ergebnis des Scans. Woher die Liste kommt, ist ihnen egal.
- Der Letterboxd-Link im Drawer bleibt. Er geht auf die öffentliche Filmseite.
- Die Seite „Unmatched films“ betrifft nur noch Einträge aus Letterboxd und CSV-Importen ohne ID.

## TMDB-Kosten

- Ein eigener Eintrag mit `tmdb_id` spart die Titelsuche. Er kostet also weniger als ein Eintrag aus Letterboxd.
- Ein IMDb-Import kostet einmalig eine Anfrage pro Film, danach nichts mehr.

## Schritte

1. **L1 Liste speichern:** Tabelle, Store-Methoden, Sicherung, Tests. Der Scan nimmt beide Quellen.
   - Erledigt (08.12.2026): Tabelle `watchlist_items` (Layout-Version 5, nach den MariaDB-Regeln), `add/remove/list_watchlist_item(s)`, Teil der Sicherung (`watchlist`) und beim Löschen eines Profils entfernt. Der Scan hängt die eigenen Filme an die Letterboxd-Liste (oder das CSV) an; sie werden über ihre TMDB-ID ohne Titelsuche geladen; steht ein Film in beiden, zeigt er sich einmal. Ohne Letterboxd-Namen reicht die eigene Liste (Quelle „Own watchlist“); ein Letterboxd-Fehler wird nicht durch die eigene Liste verdeckt. Die Oberfläche kam mit L2.
2. **L2 Hinzufügen und entfernen:** Knopf in der Suche, im Karten-Menü und im Drawer. Danach ein Scan nur für den neuen Film, nicht für die ganze Liste.
   - Erledigt (08.12.2026): `GET/POST /api/watchlist`, `DELETE /api/watchlist/<tmdb_id>`. In der Suche und im Drawer eines Films außerhalb der Liste steht „Add to watchlist“; im Drawer eines selbst hinzugefügten Films „Remove“. Abweichungen: kein Knopf im Karten-Menü (der Drawer reicht); statt eines eigenen Scans kommt der Film mit seinen TMDB-Daten direkt in den letzten Scan (ohne Scan erscheint er beim nächsten). Wer einen Film entfernt, der auch auf Letterboxd steht, sieht ihn bis zum nächsten Scan nicht.
3. **L3 Import:** Letterboxd-CSV und IMDb-CSV in die eigene Liste, mit Vorschau.
   - Erledigt (08.12.2026): Settings → Data, Abschnitt „Add a watchlist“. `POST /api/watchlist/import/preview` liest das CSV (`watchlist_app/list_import.py`) und sucht die Filme bei TMDB: IMDb über `/find/{imdb_id}`, Letterboxd über den Titel (eine schon bekannte oder von Hand korrigierte Zuordnung wird ohne Suche genommen). Die Vorschau sagt „12 found · 3 already there · 9 new“ und nennt die nicht gefundenen Titel. „Add 9 films“ speichert sie über `POST /api/watchlist/import` und startet einen Scan. Die Reihenfolge der Datei bleibt (neueste zuerst; IMDb nach `Created`). Höchstens 5000 Filme und 2 MB pro Datei.
   - Dazu behoben: Ein hinzugefügter Film galt bisher als der älteste. Jetzt gilt er als zuletzt hinzugefügt. Im Scan stehen die eigenen Filme vor der Letterboxd-Liste, weil die Seite von Letterboxd kein Datum hat.
4. **L4 Erster Start und Settings:** die drei Wege, dazu der Bereich „Watchlist“.
   - Erledigt (08.12.2026): Ohne Letterboxd-Namen, ohne eigene Filme und ohne Scan zeigt Tonight „Set up in a minute“: Dienste wählen, dann Letterboxd-Name, Suche (`/`) oder CSV-Import. Die leere Watchlist sagt dasselbe in einem Satz. Ein Profil mit eigenen Filmen gilt als eingerichtet. Settings → Watchlist: der Letterboxd-Name ist freiwillig, darunter die Zahl der eigenen Filme und der Link zum Import. Abweichungen: Import und Export bleiben unter Settings → Data (Link dorthin), kein eigener Export der eigenen Liste (sie steckt in der Sicherung).
5. **L5 Gesehen:** die Wahl „Bei gesehen von der Liste nehmen“, und Together prüfen. Ersetzt durch `docs/PLAN-gesehen.md` (G1–G5).

## Offene Fragen

1. Welcher Import zuerst: IMDb, oder auch Trakt und JustWatch? Für Trakt bräuchte es einen eigenen API-Schlüssel und OAuth.
2. Soll ein gesehener Film von der eigenen Liste verschwinden oder nur ausgeblendet werden?
