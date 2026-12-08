# Aufbau, Datenbank und Geschwindigkeit

Stand 08.12.2026 (Branch `feat/f1-security`, Layout-Version 7). Die Werkzeuge und Versionen stehen in `docs/STACK.md`. Diese Datei erklärt, wie die Teile zusammenhängen, wo die Daten liegen und wo man ansetzt, um die App schneller zu machen.

## Kurz: Ist Python zu langsam?

Nein, nicht für diese App. Gemessen auf einer Kopie der echten Daten (1263 Filme, 432 auf der Watchlist), lokal auf Windows, ohne Netz:

| Anfrage | Zeit | Antwort (gzip) |
|---|---|---|
| App starten (Import, Datenbank öffnen) | 1,3 s | |
| `/api/latest` (alle Filme der Watchlist als JSON) | 60–125 ms | 285 kB (917 kB entpackt) |
| `/watchlist`, `/` (Seite) | 110–150 ms | 25 kB |
| `/settings/data` | 160 ms | 7 kB |
| `/stats` | 18 ms | 5 kB |

- Die Zeit geht fast ganz in **eigene Python-Schleifen und JSON**, nicht in Flask und nicht in SQLite. Das lässt sich in Python beheben (siehe „Was schneller werden kann“). Eine andere Sprache würde dieselben Schleifen nur schneller ausführen.
- Der langsamste Teil ist der **Scan**. Er wartet auf TMDB und Letterboxd im Netz, nicht auf Python. Daran ändert auch Go oder Rust nichts.
- Im Browser wird gefiltert, sortiert und gezeichnet (`static/js/`). Der Server schickt die Daten einmal; jeder Klick auf einen Filter bleibt im Browser.
- Für ein paar Profile auf einem Server zu Hause reicht das gut. Ein Umbau in eine andere Sprache kostet Wochen und bringt bei einer Seite in 100 ms kaum spürbar etwas.

## Die Teile

```
Browser (ES-Module, kein Build)          Server (Flask, ein Prozess)                 Außen
-------------------------------          --------------------------                  -----
index.html + app.js ---- /api/latest --> web/api_scan.py ---------+
filtering.js (Filter, Zahlen)            web/pages.py (Seiten)    |
film-details.js (Drawer) -- /api/... --> web/api_data.py          +--> watchlist_app/store*.py --> SQLite-Datei
search.js ----------------- /api/search  web/api_search.py        |
sw.js (offline, Cache)                   web/auth.py (wer darf was)
                                         web/common.py (Profil, Einstellungen)
                                                                   |
                                         watchlist_app/scheduler.py (Thread: Scans, Sicherung, Aufräumen)
                                         watchlist_app/scan_service.py --> scan_run.py --> results.py
                                                                                    lookup.py --> tmdb.py ------> TMDB API
                                                                                              --> letterboxd.py -> letterboxd.com
```

| Ordner / Datei | Aufgabe |
|---|---|
| `app.py` | Startet Flask, öffnet die Datenbank, startet den Scheduler-Thread |
| `web/routes.py` | Hängt alle Routen an, liefert statische Dateien mit `?v=<Hash>` und gzip |
| `web/pages.py` | HTML-Seiten (Jinja2-Vorlagen in `templates/`) |
| `web/api_scan.py` | Scan starten und verfolgen, `/api/latest`, Together, Zuordnungen |
| `web/api_data.py` | Favoriten, Marken (Hide, Not now), Einstellungen, Kosten, Sicherung |
| `web/api_search.py` | Suche nach anderen Filmen, eigene Watchlist und ihr Import |
| `web/auth.py` | Welche Route ein Profil, ein Admin oder jeder aufrufen darf |
| `web/common.py` | Aktives Profil (`active_profile_id`), Einstellungen pro Profil |
| `watchlist_app/store.py` | Die Klasse `Store`; sie setzt sich aus `store_*.py` zusammen |
| `watchlist_app/store_base.py` | Eine SQLite-Verbindung, ein Lock, Migrationen beim Öffnen |
| `watchlist_app/store_schema.py` | Tabellen und Migrationen (Layout-Version in `PRAGMA user_version`) |
| `watchlist_app/scan_service.py` | Ein Scan als Hintergrund-Job (Tabelle `jobs`), Fortschritt, Abbruch |
| `watchlist_app/scan_run.py` | Watchlist laden (Letterboxd, CSV, eigene Liste), Ergebnis bauen |
| `watchlist_app/results.py` | Filme parallel nachschlagen (`WATCHLIST_SCAN_WORKERS`, Standard 6) |
| `watchlist_app/lookup.py` | Ein Film: TMDB-ID finden, Daten aus dem Cache oder von TMDB |
| `watchlist_app/tmdb.py` | TMDB-Anfragen mit Wiederholung und Tagesgrenze |
| `watchlist_app/costs.py` | Kosten pro Dienst, „nur hier“, Kündigungs-Erinnerungen |
| `watchlist_app/validation.py` | Prüft alles, was von außen kommt (API, Sicherung, Import) |
| `static/js/` | Etwa 7200 Zeilen Module; `app.js` verbindet sie, reine Logik ist getestet |

### Ein Seitenaufruf

1. `before_request` wählt das Profil (`?profile=`, Cookie, Cloudflare-Header, sonst das erste).
2. `/watchlist` liefert nur das HTML-Gerüst und die Kosten-Übersicht.
3. `app.js` holt `/api/latest`: den letzten gespeicherten Scan des Profils mit allen Filmen.
4. Filter, Sortierung und Zähler rechnet der Browser (`filtering.js`, `filters.js`).
5. Der Drawer holt bei Bedarf mehr (`/api/film/<id>`, andere Länder).

### Ein Scan

1. Watchlist laden: Letterboxd-Seite (oder CSV) und die eigenen Filme (`watchlist_items`).
2. Für jeden Eintrag die TMDB-ID finden (`film_ids`; mit Cache, Titelsuche nur beim ersten Mal).
3. Filmdaten und Anbieter aus `films`/`offers`, wenn sie frisch genug sind, sonst eine TMDB-Anfrage pro Film.
4. Ergebnis als ein Scan speichern (`scans`), Unterschiede zum letzten Scan in `changes`.
5. Benachrichtigungen schicken, Dienst-Statistik in `service_history`.

## Die Datenbank

Eine SQLite-Datei: `.watchlist.sqlite3` im Datenordner (`WATCHLIST_DATA_DIR`, im Docker-Image `/data`). Die Zahlen stammen aus der Kopie der echten Daten vom 08.12.2026 (22 MB).

**Geteilt** heißt: für alle Profile gleich (Filmdaten). **Pro Profil** heißt: Spalte `profile_id`. „Sicherung“ sagt, ob die Tabelle in der täglichen JSON-Sicherung steckt.

### Filmdaten (geteilt, nicht in der Sicherung, jederzeit neu von TMDB holbar)

| Tabelle | Schlüssel | Inhalt | Zeilen |
|---|---|---|---|
| `film_ids` | `film_key` (`lb:<slug>` oder `title:<titel>\|<jahr>`) | Welche TMDB-ID ein Watchlist-Eintrag hat, woher (`letterboxd`, `search`, `manual`, `missing`), Letterboxd-Bewertung | 1280 |
| `films` | `tmdb_id` | Poster und alle Details als JSON (`details`, im Schnitt 2,6 kB) | 1263 |
| `offers` | `tmdb_id`, `country` | Anbieter eines Films in einem Land als JSON. TMDB liefert alle Länder auf einmal; sie werden alle gespeichert (für „im Ausland“) | 69 240 |
| `provider_catalog` | `country`, `tmdb_name` | Alle Dienste eines Landes mit Logo (für die Dienste-Auswahl) | 626 |

Manuelle Zuordnungen (`film_ids` mit `source = 'manual'`) sind die Ausnahme: sie stehen in der Sicherung.

### Scans (pro Profil, nicht in der Sicherung)

| Tabelle | Schlüssel | Inhalt | Zeilen |
|---|---|---|---|
| `scans` | `id`; Index `(profile_id, country, created)` | Ein Ergebnis: `results` und `unavailable` als JSON-Listen, `stats`. Seit Layout 5 „schlank“: die Felder aus `models.DETAIL_FIELDS` werden beim Lesen aus `films` ergänzt | 10 |
| `changes` | `id`; Index `(profile_id, country, created)` | Neu und weg pro Dienst und Film (für „Changes“, RSS, Benachrichtigungen) | 190 |
| `jobs` | `id` (Text) | Laufende und fertige Scans mit Fortschritt; übersteht einen Neustart | 17 |
| `service_history` | `profile_id, country, day, service` | Filme pro Dienst und Tag (Statistik) | 22 |

Alte Scans und Filmdaten löscht das tägliche Aufräumen (`purge_old_films`).

### Nutzerdaten (pro Profil, in der Sicherung)

| Tabelle | Schlüssel | Inhalt | Zeilen |
|---|---|---|---|
| `profiles` | `id` (wird nie neu vergeben) | Name, E-Mail (Cloudflare-Login), wann die gesehenen Filme geholt wurden | 2 |
| `profile_settings` | `profile_id, key` | Einstellungen des Profils (Land, Dienste, Preise, Benachrichtigungen ...) als JSON-Wert | 9 |
| `settings` | `key` | Einstellungen für alle (z. B. `profile_last_id`) | 5 |
| `favorites` | `profile_id, movie_key` | Favoriten mit Status und Notiz | 5 |
| `flags` | `profile_id, movie_key` | `watched` (in der Oberfläche „Hide“), `seen`, `not_now` mit Ablaufdatum | 0 |
| `watched` | `profile_id, film_key` | Gesehene Filme von Letterboxd (`/films/`), täglich neu | 0 |
| `watchlist_items` | `profile_id, tmdb_id` | Die eigene Watchlist in der App (L1–L3) | 0 |

### Regeln für neues SQL

- Neues SQL muss auch auf MariaDB/MySQL laufen: kein `INSERT OR REPLACE`, Text-Schlüssel mit fester Länge (`VARCHAR(n)`). Die Liste der Stellen, die heute nur SQLite können, steht in `docs/PLAN-server-freunde.md`, Abschnitt „Datenbank“.
- Eine neue Tabelle oder Spalte braucht eine Migration in `store_schema.py` und eine höhere `SCHEMA_VERSION`. Vor einer Migration legt die App eine Kopie an (`.pre-v<N>`).
- Eine Tabelle mit Nutzerdaten gehört in die Sicherung (`store_backup.py`) und in `OWNED_TABLES` (`store_schema.py`), damit sie beim Löschen eines Profils mitgeht. Seit Layout 7 zeigt ihre `profile_id` per Fremdschlüssel auf `profiles` (ohne Default); die Löschregel je Tabelle (RESTRICT für Handgemachtes, CASCADE für Verlauf und Caches) steht bei `_LINKED_TABLES`.

### Was nur im Speicher liegt

| Wo | Was | Lebt |
|---|---|---|
| `web/api_search.py` (`_searches`, `_bundles`) | Suchtreffer und Filmdaten anderer Filme | 6 Stunden, höchstens 300 |
| `web/pages.py` (`other_cache`), `web/api_data.py` (`abroad_cache`) | „Andere Dienste“ und „im Ausland“, je 8 Einträge | bis zum nächsten Scan (`offers_version`) |
| `web/routes.py` (`_packed`) | gzip der statischen Dateien | bis zum Neustart |
| `tmdb.py` | Zähler der Anfragen pro Tag | bis Mitternacht |

Weil diese Caches im Prozess liegen, läuft gunicorn mit **einem** Worker und 4 Threads. Der Scheduler läuft ebenfalls in diesem Prozess.

## Was schneller werden kann

Nach Nutzen geordnet. Die Messwerte oben sind der Ausgangspunkt; nach jeder Änderung neu messen (siehe „Messen“).

1. **Kosten-Übersicht auf `/` und `/watchlist` (etwa 100 ms, die Hälfte der Seite).**
   `costs.overview` ruft für jeden Dienst und jeden Film `_watchable` auf, und das rechnet jedes Mal `_kinds_by_group(film)` neu: rund 15 000 Aufrufe pro Seite. Die Gruppen einmal pro Film rechnen (ein Dict vor der Schleife) spart den größten Teil. Kleine Änderung, nur `costs.py`, die Tests in `tests/test_costs*.py` sichern sie ab.

2. **`/api/latest` ist 917 kB groß (285 kB mit gzip).**
   Pro Film gehen rund 2 kB mit, auch Felder, die nur der Drawer braucht: `similar_ids` (281 Byte), `overview` (288 Byte), `cast`, `keywords`. Möglich sind zwei Wege:
   - Diese Felder aus der Liste nehmen und im Drawer nachladen. Achtung: die Suche, Filter (Schlagwörter, Besetzung) und die Statistik lesen einige davon. Erst prüfen, wer welches Feld braucht.
   - Ein `ETag` auf `/api/latest` (zum Beispiel aus Scan-ID und `offers_version`). Dann schickt der Browser beim nächsten Aufruf nur „unverändert?“ und bekommt `304` ohne Inhalt. Weniger Umbau, hilft bei jedem Seitenwechsel.

3. **Settings → Data (`/settings/data`, 160 ms).**
   `status_overview` lädt alle Zuordnungen und entpackt dafür 1279 JSON-Felder (`list_matches`), nur um Zahlen zu zeigen. Die Zahlen direkt in SQL zählen.

4. **SQLite: ein Lock für alles.**
   `store_base.py` hat eine Verbindung und ein Lock. Jede Lese-Anfrage wartet, solange ein Scan schreibt. Der Journal-Modus ist `delete`.
   - `PRAGMA journal_mode = WAL` erlaubt Lesen während des Schreibens.
   - Danach eine Verbindung pro Thread zum Lesen (oder ein kleiner Pool). Das Schreiben behält sein Lock.
   - Für MariaDB später ohnehin nötig: Verbindungen pro Anfrage statt einer geteilten.

5. **Datenbank-Datei (22 MB).**
   - `offers` hat 69 240 Zeilen, weil jedes Land gespeichert wird. Gebraucht werden das eigene Land und die Länder für „im Ausland“. Wer das ändert, muss die Ausland-Ansicht mitdenken.
   - Alte Scans sind noch nicht schlank (9,5 MB `results`/`unavailable`); sie werden beim Aufräumen gelöscht. Danach gibt ein `VACUUM` den Platz frei. Heute ruft die App kein `VACUUM` auf.

6. **Scan-Dauer.**
   Der Scan wartet auf das Netz. Er wird schneller durch:
   - weniger Anfragen: Daten länger aus dem Cache nehmen (`PROVIDERS_TTL_SECONDS` in `lookup.py`), eigene Filme ohne Titelsuche (schon so),
   - mehr gleichzeitige Anfragen (`WATCHLIST_SCAN_WORKERS`). TMDB erlaubt das, aber die Tagesgrenze zählt mit.

7. **Start und Browser.**
   - Der Start (1,3 s) ist einmalig und spielt bei gunicorn keine Rolle.
   - Die eigenen JS-Module laden ohne Build einzeln. Mit HTTP/2 (Cloudflare) ist das kein Problem. Wer mehr will: `<link rel="modulepreload">` für die Module der ersten Seite.

### Was sich nicht lohnt

- **Andere Sprache (Go, Rust, Node):** Die Zeit hängt an Schleifen, die sich in Python um ein Vielfaches beschleunigen lassen, und am Netz. Der Umbau wäre groß, der Gewinn klein.
- **Mehrere gunicorn-Worker:** Erst nötig bei vielen gleichzeitigen Nutzern. Dafür müssten der Scheduler und die Caches aus dem Prozess (eigener Dienst, Redis oder die Datenbank).
- **Eine andere Datenbank nur wegen Tempo:** SQLite ist bei dieser Größe schneller als ein Server im Netz. MariaDB lohnt sich erst für viele Schreiber (siehe `docs/PLAN-server-freunde.md`).

## Messen

Immer auf einer **Kopie** der Daten, nie auf der echten Datei:

```powershell
.venv\Scripts\python.exe -c "import sqlite3; s=sqlite3.connect('file:.watchlist.sqlite3?mode=ro', uri=True); d=sqlite3.connect('C:/temp/wl/.watchlist.sqlite3'); s.backup(d)"
```

Dann mit `WATCHLIST_DATA_DIR=C:/temp/wl` und `WATCHLIST_DISABLE_SCHEDULER=1`:

- Zeiten: `app.app.test_client().get("/api/latest")` mit `time.perf_counter()` umschließen, jede Anfrage zweimal (der erste Aufruf füllt Caches).
- Wo die Zeit hingeht: dieselbe Anfrage in `cProfile` laufen lassen und nach `cumulative` sortieren.
- Im Browser: die Vorschau `web-copy` aus `.claude/launch.json` (Port 5001) und die Entwicklerwerkzeuge (Netzwerk, Performance).
