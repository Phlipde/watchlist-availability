# Plan: Die App für Freunde öffnen (Server, Login, TMDB sparen)

Stand: 2026-12-07. **Nur Planung, nichts davon ist umgesetzt.** Die Adressen des heutigen Servers stehen absichtlich nicht in dieser Datei.

## Ziel

- Freunde öffnen die App über das Internet und melden sich mit einem Konto an, das sie schon haben (Google, GitHub oder ein Code per E-Mail).
- Jede Person sieht nur ihr eigenes Profil: Watchlist, Dienste, Favoriten, Hide und Not now.
- Erst einmal kostenlos: für ungefähr 5 bis 20 Personen, nicht kommerziell.
- So wenige Anfragen an TMDB und Letterboxd wie möglich.
- Ich (Admin) muss mich um keine Passwörter kümmern.

## 1. Was heute schon da ist

| Thema | Stand im Code | Bedeutung für Freunde |
|---|---|---|
| TMDB-Anfragen | `tmdb.get_movie_bundle` holt Details, Trailer, Freigaben **und die Anbieter aller Länder** in **einer** Anfrage (`append_to_response`). | Die Sorge „2 Anfragen pro Film“ ist schon gelöst: Es ist 1 Anfrage pro Film, egal wie viele Länder. |
| Film-Cache | Die Tabellen `films` und `offers` gehören keinem Profil (Schlüssel `tmdb_id`) und werden von allen Profilen geteilt. Neu geladen wird erst, wenn der Eintrag älter als 24 h ist (`PROVIDERS_TTL_SECONDS`). Nicht gefundene Filme werden 7 Tage nicht erneut gesucht. | Hat ein Freund 200 Filme und 120 davon sind schon im Cache und jünger als 24 h, kostet sein Scan nur 80 Anfragen. |
| Scan-Wiederverwendung | Ein Scan derselben Watchlist aus den letzten 24 h wird wiederverwendet. Der Dienste-Katalog ist 7 Tage gültig, die Länderliste ebenfalls. | Gut so. |
| Ratenlimit | `_request_json` beachtet die Antwort `429` und wartet. | Reicht für den Anfang. |
| Profile | Mehrere Profile gibt es (M1 bis M5). Die Profil-Wahl liest `?profile=`, das Cookie `wl_profile`, den Header `Cf-Access-Authenticated-User-Email` und nimmt sonst das niedrigste Profil. | **Sicherheitslücke für Freunde, siehe Abschnitt 4.** |
| Poster und Logos | Der Browser lädt sie direkt von `image.tmdb.org`. | Das zählt nicht als API-Anfrage und belastet den Server nicht. |
| Backup | Ein tägliches Backup liegt auf dem Server (`write_daily_backup`). | Es fehlt eine Kopie an einem anderen Ort. |

**Fazit:** Bei TMDB lässt sich nicht mehr viel sparen, indem man Anfragen zusammenlegt. Was noch geht, ist **seltener neu laden** (Abschnitt 2). Eine engere Grenze ist sehr wahrscheinlich **Letterboxd**: Jeder Freund bedeutet tägliche Seitenabrufe für Watchlist und gesehene Filme.

## 2. TMDB: Regeln und wie wir sparen

### Regeln von TMDB

Quelle: [API Terms of Use](https://www.themoviedb.org/api-terms-of-use), Stand 20.10.2023, sowie [FAQ](https://developer.themoviedb.org/docs/faq) und [Rate Limiting](https://developer.themoviedb.org/docs/rate-limiting).

- **Cache erlaubt, aber höchstens 6 Monate.** Kein Eintrag darf älter als 6 Monate werden. Endet die Nutzung, muss der Cache gelöscht werden.
- **Nicht kommerziell:** Ohne Geld und ohne Werbung ist ein Hobby-Projekt laut FAQ nicht kommerziell. Die Entscheidung darüber behält sich TMDB vor.
- **Ratenlimit:** Es gibt keine feste Zahl, die Seite nennt „etwa 40 Anfragen pro Sekunde“. Auf eine Antwort `429` muss die App warten. Das tut sie schon.
- **Namensnennung:** Das TMDB-Logo und der Satz „This product uses the TMDB API but is not endorsed or certified by TMDB.“ gehören auf die About-Seite. Das Logo muss kleiner sein als das eigene. → Die About-Seite (S5) daraufhin prüfen.
- **Ein Schlüssel für alle Nutzer:** Dazu sagen die Regeln nichts, weder ein Verbot noch eine Erlaubnis. Der Server benutzt deshalb **einen** Schlüssel, den des Admins, und gibt ihn nie an den Browser weiter. Wer sicher sein will, fragt den TMDB-Support.
- TMDB garantiert nichts (keine SLA) und kann die API jederzeit ändern.

### Sparen: Ideen nach Nutzen geordnet

1. **Getrennte Gültigkeit für Details und Anbieter (klein, großer Nutzen).**
   - Titel, Laufzeit und Genres ändern sich selten, die Anbieter oft. Die Anbieter kommen aber in derselben Anfrage, deshalb spart eine getrennte Gültigkeit für sich nichts.
   - Der Gewinn entsteht erst zusammen mit Punkt 2: Filme, die TMDB nicht als geändert meldet, bleiben länger gültig.
2. **TMDB-Änderungsliste nutzen (mittel, großer Nutzen).**
   - `GET /movie/changes` liefert mit **einer Anfrage pro Tag** alle Film-IDs, die sich geändert haben, seitenweise.
   - Nur Filme aus dem Cache, die in dieser Liste stehen, werden neu geladen. Alle anderen gelten weiter, höchstens etwa 7 Tage, damit nichts veraltet.
   - **Noch prüfen:** ob neue oder weggefallene Streaming-Angebote dort als Änderung erscheinen (Schlüssel `watch_providers`?). Falls nicht, bleibt es für die Anbieter bei 24 h.
3. **Bei Bedarf laden statt nachts alles (klein).**
   - Ein Film wird nur neu geladen, wenn jemand ihn auf seiner Watchlist hat **und** die App in den letzten X Tagen geöffnet hat.
   - Inaktive Freunde kosten dann gar nichts.
   - Der nächtliche Scheduler bekommt eine Liste „aktive Profile“.
4. **Ein gemeinsamer Scan statt einer pro Profil (mittel).**
   - Der Scheduler sammelt alle Watchlists, entfernt doppelte `tmdb_id`, lädt jeden Film genau einmal und baut daraus die Ergebnisse jedes Profils.
   - Heute geschieht das schon indirekt über den 24-h-Cache, aber die Scans laufen nacheinander und prüfen alles mehrfach.
5. **Höchstalter erzwingen (klein, Pflicht wegen der Regeln).**
   - Ein Aufräum-Job löscht `films` und `offers`, die älter als 5 Monate sind und auf keiner Watchlist mehr stehen.
   - Filme, die noch auf einer Watchlist stehen, werden vorher neu geladen.
6. **Zähler und Bremse (klein).**
   - `request_count()` gibt es schon. Pro Tag speichern und auf der Status-Seite zeigen.
   - Eine Tagesgrenze, zum Beispiel 20 000 Anfragen, hält den Scan an und meldet es dem Admin.
7. **Letterboxd schonen (klein, wichtig).**
   - Pro Profil höchstens ein Abruf pro Tag. Das gilt heute schon für die gesehenen Filme.
   - Abrufe zeitlich verteilen statt alle um 3 Uhr.
   - Bei Fehlern länger warten.
   - Letterboxd hat keine offizielle API. Viele Nutzer erhöhen das Risiko einer Sperre.

**Grobe Rechnung:** 10 Freunde mit je 300 Filmen ergeben vielleicht 2 000 verschiedene Filme. Heute: höchstens 2 000 Anfragen pro Tag. Mit den Punkten 2 und 3: eher 100 bis 300 pro Tag. Beides liegt weit unter jedem Limit.

### Was TMDB noch bietet (Anwendungsbereiche)

Stand 08.12.2026. „Günstig“ heißt: kommt in derselben Anfrage pro Film mit (`append_to_response`), kostet also keine zusätzliche Anfrage.

**Schon da (gleiche Anfrage):** Trailer (`videos`), Regie und Besetzung (`credits`), Schlagwörter (`keywords`), ähnliche Filme (`recommendations`, `similar` → `similar_ids`), Kino- und Heimstart pro Land (`release_dates` → „in cinemas“, „at home“), Altersfreigabe mit Filter, Suche nach Regie, Besetzung und Schlagwort, Anbieter (`watch/providers`).

**Neu gebaut:** Titel im eigenen Land (`translations` → `local_title`). Der Drawer zeigt ihn unter dem Titel, die Suche und der Suchfilter finden Filme auch über ihn. Wirkt erst nach dem nächsten Scan (`FILM_FORMAT` 5).

**Möglich, gleiche Anfrage (günstig, noch nicht gebaut):**
- Beschreibung auf Deutsch: steckt schon in `translations` (`overview` pro Sprache). Anwendung: Drawer zeigt die Beschreibung in der Sprache des Landes. Bewusst noch nicht gebaut, weil die Oberfläche Englisch ist; erst zusammen mit einer deutschen Oberfläche sinnvoll.

**Möglich, aber mit Extra-Anfragen (nicht günstig):**
- Discover mit `with_watch_providers` und `watch_region`: „Was läuft auf meinen Diensten“ über die Watchlist hinaus. Eine Anfrage pro Seite und Land; nur bei Bedarf laden und kurz cachen.
- Trending und Upcoming: je eine Anfrage pro Tag und Land, für eine Startseite mit Vorschlägen.
- Serien (`/tv`): eigener Datentyp, Staffeln, eigene Anbieter. Großer Umbau.
- „Ähnliche Filme“ mit Anbietern: braucht eine Anfrage pro Vorschlag (darum bisher offen).

**Beachten:**
- Anbieterdaten kommen von JustWatch. Hinweis „Daten von JustWatch“ steht auf der About-Seite und muss bleiben.
- Die API liefert keine direkten Links zu den Diensten, nur die TMDB-Seite „Where to watch“.
- Anbieterdaten sind lückenhaft, vor allem bei Leih-Shops und kleinen Ländern.
- Ein Schlüssel für alle (siehe oben), Cache höchstens 6 Monate (die Löschung nach 5 Monaten läuft schon).

## 3. Wo die App laufen kann (kostenlos)

| Option | Kosten | Vorteile | Nachteile |
|---|---|---|---|
| **A. Zu Hause bleiben (Unraid) + Cloudflare Tunnel** | 0 € (eine eigene Domain gibt es schon) | Kein Umzug. Die Daten bleiben zu Hause. Am Router muss kein Port geöffnet werden. Der Tunnel (`cloudflared`) läuft als Container neben der App. | Hängt am Heimnetz und am Strom zu Hause. Der Upload der Leitung begrenzt die Geschwindigkeit, für Text und JSON reicht er. |
| B. Oracle Cloud „Always Free“ (ARM-VM) | 0 € | Ein echter Server im Rechenzentrum. Seit 2026 wohl nur noch etwa 2 Kerne und 12 GB, die Quellen widersprechen sich. | Oracle schaltet VMs ab, die 7 Tage lang unter 20 % CPU bleiben. Die Regeln wurden 2026 ohne Ankündigung verschärft. Für die Anmeldung ist eine Kreditkarte nötig. **Unzuverlässig.** |
| C. Kleiner VPS, z. B. Hetzner CX22 | etwa 4 bis 5 € im Monat | Verlässlich, mit Standort in der EU. | Nicht kostenlos. |
| D. Render, Railway oder Fly.io (Gratis-Stufen) | 0 € oder nur kurz | Einfaches Deployment. | Der Server schläft ein, die Festplatte ist flüchtig: **schlecht für SQLite.** Davon abraten. |

**Entschieden (2026-12-08): Option C, ein günstiger VPS in der EU.** Grund: unabhängig vom Heimnetz und vom Strom zu Hause. Was das ändert:

- Cloudflare Tunnel und Access bleiben: Auch auf dem VPS muss kein Port offen sein, die Firewall lässt nur SSH herein (am besten nur mit Schlüssel).
- Der VPS braucht Pflege: automatische Sicherheitsupdates (`unattended-upgrades`), Docker, ein Nutzer ohne Root-Rechte.
- Umzug: Container und Datenordner von zu Hause mitnehmen. Vorher ein Backup, und erst umziehen, wenn der Nutzer zustimmt.
- Das Backup an einem anderen Ort (Abschnitt 5) ist jetzt noch wichtiger, weil die Daten nicht mehr zu Hause liegen. Ein Snapshot beim Anbieter kostet meist etwas extra; rclone nach B2 reicht.
- Mit 2 bis 4 GB RAM reicht die kleinste Stufe für SQLite und gunicorn.

## 4. Login: Login über einen Fremdanbieter, ja, aber vor der App

**Empfehlung: Cloudflare Access (Zero Trust Free).**
- Kostenlos bis 50 Nutzer, ohne Zeitlimit.
- Cloudflare zeigt die Login-Seite, bevor eine Anfrage die App erreicht. Anmelden geht mit Google, GitHub oder einem Einmal-Code per E-Mail.
- Ich lege eine Liste erlaubter E-Mail-Adressen an. Nur diese Personen kommen durch.
- Die App speichert keine Passwörter und baut kein OAuth. Ein Großteil der Sicherheitsarbeit liegt dann bei Cloudflare.
- Quellen: [Cloudflare-Preise](https://www.cloudflare.com/plans/sase-zero-trust.md), [Blog: Free-Plan mit 50 Plätzen](https://blog.cloudflare.com/teams-plans).

**Alternativen** (nur falls Cloudflare nicht gewollt ist):
- Login in der App selbst über Google (Authlib, „Sign in with Google“): mehr Code, und Sitzungen, CSRF und Abmelden muss die App selbst lösen.
- Einen eigenen Identity-Server betreiben (Pocket ID mit Passkeys, Authelia, Authentik): kostenlos, aber ein weiterer Dienst, den ich warten muss.

### Was in der App dafür geändert werden muss (Pflicht vor dem ersten Freund)

1. **Profil-Wahl absichern (Lücke).**
   - Heute haben `?profile=<id>` und das Cookie `wl_profile` **Vorrang** vor der Login-E-Mail (`web/routes.py` `profile_for_request`). Jeder Freund könnte also mit `?profile=1` mein Profil öffnen und ändern.
   - Neu:
     - Ist der Login-Modus an, bestimmt **nur** die geprüfte E-Mail das Profil.
     - Das Wechseln zwischen Profilen und `?profile=` bleiben dem Admin vorbehalten.
     - Together (`?with=`) nur mit Profilen, die zugestimmt haben (siehe Punkt 4).
2. **Den Header nicht blind glauben.**
   - Der Header mit der E-Mail lässt sich fälschen, wenn jemand die App ohne Cloudflare erreicht.
   - Deshalb:
     - Den Container nur im internen Netz erreichbar machen, den Port nicht nach außen öffnen.
     - Zusätzlich das signierte Token `Cf-Access-Jwt-Assertion` prüfen: Signatur gegen die öffentlichen Schlüssel des Teams, dazu Audience (AUD) und Ablaufzeit. Dafür reicht eine kleine Bibliothek, zum Beispiel `PyJWT` mit JWKS.
3. **Unbekannte E-Mail:**
   - Entweder „Kein Zugang, frag den Admin“ zeigen,
   - oder automatisch ein neues, leeres Profil anlegen, das dann den Onboarding-Schritt mit Letterboxd-Name und Land durchläuft.
   - → **Offene Frage, siehe Abschnitt 8.**
4. **Rollen:** Ein Feld `is_admin` am Profil.
   - Nur der Admin darf:
     - den TMDB-Schlüssel und den Daten-Ordner sehen,
     - Backups herunterladen und einspielen,
     - andere Profile verwalten,
     - globale Scans starten.
   - Together zeigt nur Freunde, die „Für Together sichtbar“ eingeschaltet haben.
5. **Backups pro Person:** Der Export enthält nur das eigene Profil. Ein Gesamt-Backup bekommt nur der Admin.
6. **Abmelden:** Ein Link auf `/cdn-cgi/access/logout`. Den stellt Cloudflare bereit.

## 5. Was im Hintergrund dazukommt

| Baustein | Wofür | Kostenlose Lösung |
|---|---|---|
| Container | Gleiches Setup zu Hause und auf einem späteren VPS | Ein Dockerfile mit gunicorn statt dem Flask-Testserver, dazu ein Volume für `WATCHLIST_DATA_DIR` |
| Tunnel | Zugriff von außen ohne offenen Port | `cloudflared` als zweiter Container |
| Scheduler | Nächtliche Scans für alle aktiven Profile, zeitlich verteilt | Den vorhandenen Scheduler erweitern. Pro Lauf **ein** Prozess, damit gunicorn ihn bei mehreren Workern nicht doppelt startet: 1 Worker mit Threads oder ein Lock-Eintrag in der Tabelle `jobs`. |
| Datenbank | Die Daten | **SQLite reicht** für 20 Personen. WAL-Modus prüfen. Postgres erst bei mehreren Servern. |
| Backup an einem anderen Ort | Wenn der Rechner zu Hause stirbt | `rclone` einmal täglich, verschlüsselt, auf Backblaze B2 (10 GB frei) oder Google Drive. Den Ablauf vorher einmal testen: Backup einspielen. |
| Überwachung | Merken, wenn die App down ist | Uptime Kuma (selbst gehostet) oder healthchecks.io (Gratis-Stufe). Der Scheduler pingt nach jedem Lauf. |
| Benachrichtigungen | Pro Freund Meldungen wie „Neu auf deinem Dienst“ | Das vorhandene ntfy, Gotify oder der Webhook, jetzt pro Profil. ntfy.sh ist kostenlos, Themen-Namen zufällig wählen. |
| Updates | Neue Versionen einspielen | Wie heute über `git pull` und einen Neustart. Später ein fertiges Image über GitHub Actions in die GitHub Container Registry (kostenlos). |
| Logs | Fehler finden | Die Docker-Logs reichen. Dazu der Zähler der TMDB- und Letterboxd-Anfragen auf der Status-Seite. |

### Datenbank: SQLite jetzt, MariaDB/MySQL später

Entschieden am 08.12.2026: Die App bleibt vorerst bei SQLite. **Neu am 22.12.2026:** Das zweite Ziel ist PostgreSQL, nicht MariaDB/MySQL. Die App läuft jetzt auf beiden: ohne `DATABASE_URL` wie bisher mit der SQLite-Datei (Docker/Unraid unverändert), mit `DATABASE_URL=postgresql://user:pw@host/db` auf PostgreSQL (z. B. Neon oder Supabase für Vercel, `docs/PLAN-vercel.md`).

**So ist es gebaut:**
- `watchlist_app/db.py` öffnet SQLite oder PostgreSQL (psycopg 3, wird nur bei `DATABASE_URL` geladen). Dort, und nur dort, werden `?`-Platzhalter zu `%s`. Ein Fehler bei `UNIQUE`/Fremdschlüssel kommt in beiden Fällen als `sqlite3.IntegrityError` an. Eine vom Server getrennte Verbindung wird beim nächsten Zugriff neu geöffnet.
- PostgreSQL beginnt direkt beim aktuellen Layout (`store_schema.postgres_schema()`, aus `_SCHEMA` abgeleitet: `REAL` → `DOUBLE PRECISION`, selbst vergebene Ids → `GENERATED BY DEFAULT AS IDENTITY`). Die Layout-Nummer steht in der Tabelle `schema_version`, nicht in `PRAGMA user_version`. Fremdschlüssel prüft PostgreSQL immer.
- Umzug: `scripts/sqlite_to_postgres.py <sqlite-datei> <DATABASE_URL>` kopiert alle Tabellen in eine leere Datenbank (die Datei wird nur gelesen, alles in einer Transaktion). Prüfen auf verwaiste Zeilen: `python -m watchlist_app.integrity <datei oder URL>`.
- Tests: `TEST_DATABASE_URL` gesetzt, dann öffnet jeder Store der Python-Tests ein frisches PostgreSQL-Schema. CI-Job `postgres` (Dienst `postgres:16`, Locale C). Tests mit `sqlite_only` (Layout-Historie, Dateien) laufen dort nicht.

**Regeln für neues SQL** (nur in den `store_*.py`-Mixins), gelten weiter:
- Nur SQL, das SQLite und PostgreSQL beide verstehen: `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `JOIN`, `GROUP BY`, `LIMIT n`.
- Upsert: `INSERT ... ON CONFLICT (spalten) DO UPDATE SET x = excluded.x` oder `DO NOTHING`. Kein `INSERT OR REPLACE`, kein `INSERT OR IGNORE`.
- Neue Ids: `self._insert(sql)` (hängt `RETURNING id` an), kein `lastrowid`, kein `rowid`.
- Keine Datumsfunktionen in SQL (`strftime`, `date()`, `julianday`, `CURRENT_TIMESTAMP`). Zeiten rechnet Python aus und übergibt sie als Parameter.
- Kein `PRAGMA`, kein `sqlite_master` (Tabellen: `integrity.table_names`), kein `GLOB`, kein `LIMIT -1`, kein `executescript`.
- Schreiben in `with self._lock, self._db:` (oder `_write`): PostgreSQL lehnt nach einem Fehler jede weitere Anweisung der Transaktion ab, der Block rollt zurück.
- Werte so speichern, wie der Spaltentyp sagt: kein `True` in eine `INTEGER`-Spalte (`int(bool(...))`), keine Zahl mit einer Text-Spalte vergleichen. PostgreSQL wandelt nicht still um.
- Kein `?` und kein `%` in SQL-Text-Literalen verlassen (die Übersetzung in `db.py` verdoppelt `%`).
- Neue Spalten mit Zeit in Sekunden als `REAL` (wird in PostgreSQL `DOUBLE PRECISION`). Neue Tabellen ohne `AUTOINCREMENT`, wo der Code die Id vergeben kann.
- Text, der Schlüssel, eindeutig oder indiziert ist: `VARCHAR(n)` (hält eine spätere MySQL-Option offen).
- Nicht auf Sortierung oder Groß-/Kleinschreibung verlassen: PostgreSQL sortiert nach der Locale der Datenbank, `NULL` steht dort bei `ORDER BY x` hinten (SQLite: vorne).
- Ein neues Layout (SCHEMA_VERSION + 1) braucht zwei Wege: `_MIGRATIONS[N]` für SQLite und eine Migration für PostgreSQL in `store_base._open_postgres` (heute bricht die App dort mit einer Meldung ab).

**Was nur SQLite bleibt** (Stand 22.12.2026): die alten Migrationen 1 bis 8 in `store_schema._MIGRATIONS` (mit `PRAGMA`, `executescript`, `julianday`, `GLOB`, `sqlite_sequence`), die Sicherungskopie `.pre-vN` vor einer Migration, die Datenbankgröße auf der Status-Seite und `PRAGMA foreign_keys = ON` in `store_base`. Sicherungen von PostgreSQL macht der Anbieter oder `pg_dump`, nicht die Dateikopie.

## 6. Apps und Einbindung für die Freunde

- **Keine eigene App nötig.** Die App ist schon eine PWA: auf dem Handy über „Zum Startbildschirm hinzufügen“. Nach dem Login bei Cloudflare läuft sie wie eine normale App.
  - **Prüfen:** ob der Service Worker mit dem Login von Cloudflare Access klappt. Ein abgelaufenes Access-Cookie leitet Anfragen auf die Login-Seite um, und der Service Worker darf diese Seite nicht als App-Inhalt speichern.
  - Die Sitzungsdauer bei Access großzügig wählen, zum Beispiel 30 Tage.
- **Letterboxd:** Jeder Freund trägt nur seinen öffentlichen Benutzernamen ein. Keine Passwörter.
- **ntfy-App** (Android/iOS) für Push-Meldungen. Optional.
- **Kalender** (ICS) und **RSS** gibt es schon. Diese Links brauchen dann ein **geheimes Token pro Profil** in der Adresse, weil Kalender-Apps sich nicht bei Cloudflare anmelden können. In Access eine Ausnahme nur für diese Pfade setzen, mit „Bypass“ oder einem Service-Token.

## 7. Recht und Fairness

- TMDB: die Namensnennung auf der About-Seite, nicht kommerziell, Cache höchstens 6 Monate (Abschnitt 2).
- Datenschutz:
  - Die App speichert die E-Mail-Adressen und Watchlists der Freunde.
  - Ein kurzer Absatz auf der About-Seite, wer was speichert und wie man sein Profil löschen lässt. Eine Funktion „Profil löschen“ gibt es schon.
  - Für einen rein privaten Kreis von Freunden ist meist kein Impressum nötig. Wird die App öffentlich oder kommerziell, muss das neu geprüft werden (keine Rechtsberatung).
- Cloudflare sieht den Verkehr zwischen Freunden und App. Das in der About-Seite erwähnen. Die S5-Datenschutzseite nennt externe Dienste schon und bekommt Cloudflare dazu.

## 8. Offene Fragen (bitte entscheiden)

1. ~~Server: zu Hause bleiben (A) oder umziehen (B oder C)?~~ Entschieden: C, ein günstiger VPS.
2. ~~Login: Cloudflare Access oder ein eigener Login in der App?~~ Für F1 so gebaut: Cloudflare Access.
3. ~~Neue Freunde: Einladungsliste oder automatisch ein Profil?~~ Für F1 so gebaut: Einladungsliste. Eine E-Mail ohne Profil bekommt „Ask the admin to add you“.
4. ~~Together: sollen Freunde einander sehen können?~~ Für F5 so gebaut: ja, aber nur mit Zustimmung.
5. Etwa wie viele Personen? Bei mehr als 50 kostet Cloudflare Access Geld.

## 9. Reihenfolge der Umsetzung (später)

1. **F1 Sicherheit (erledigt 2026-12-08):** Profil-Wahl im Login-Modus, JWT-Prüfung, Admin-Bereiche sperren, Exporte nur fürs eigene Profil. Mit Tests: Ein Freund kommt mit `?profile=1` **nicht** an fremde Daten (`tests/web/test_auth.py`).
   - Code: `web/auth.py`. Der Login-Modus ist an, wenn `WATCHLIST_CF_TEAM_DOMAIN` und `WATCHLIST_CF_AUD` gesetzt sind; ohne sie verhält sich die App wie bisher.
   - Abweichung: Admin ist, wer in `WATCHLIST_ADMIN_EMAILS` steht, statt eines Felds `is_admin` in der Datenbank. So braucht es keine Migration der Daten.
   - Jeder Endpunkt steht in genau einer Liste in `web/auth.py` (öffentlich, eigenes Profil, nur Admin). Ein neuer Endpunkt ohne Eintrag lässt einen Test scheitern.
   - Nur Admin: Profile verwalten und wechseln, Backup einspielen, Titel-Korrekturen, TMDB-Test, `/dev/ui`, das Scan-Intervall. Together geht seit F5 auch für Freunde, nur mit Zustimmung.
   - Benachrichtigungen eines Freundes gehen nicht an private, Loopback- oder Link-Local-Adressen und folgen keinen Weiterleitungen (`notifications.check_public`). Rest-Risiko: DNS-Rebinding zwischen Prüfung und Senden.
   - Freunde sehen die Admin-Links nicht („Manage profiles“, „Unmatched films“, „Restore from file“); das Scan-Intervall ist für sie ausgegraut.
   - Bekannte Lücke bis F2: Kalender (ICS), RSS, `/tile` und `/api/sensors` brauchen im Login-Modus ein Token, das Kalender-Apps nicht schicken. Für Freunde gehen sie erst mit den Tokens aus F2.
2. **F2 Betrieb:** VPS einrichten (SSH nur mit Schlüssel, Firewall, automatische Updates, Docker), Dockerfile mit gunicorn, `cloudflared`, Access-Anwendung mit erlaubten E-Mails, Abmelde-Link, Bypass für ICS/RSS mit Tokens.
   - Im Code erledigt (2026-12-08): Feed-Adressen mit geheimem `?token=` pro Profil (nicht im Backup), Abmelde-Link „Sign out“ im Profilmenü im Login-Modus, `cloudflared` als Dienst in `docker-compose.yml` (Profil `tunnel`), Anleitung im README („Share with friends“). gunicorn läuft schon mit einem Worker, der Scheduler startet also nicht doppelt.
   - Von Hand bleibt: VPS mieten und absichern, Tunnel und Access-Anwendung im Cloudflare-Dashboard anlegen (mit Bypass für die Feed-Pfade), `.env` füllen, Daten umziehen.
3. **F3 TMDB sparen:** Zähler pro Tag, Änderungsliste (vorher prüfen, ob Anbieter dort auftauchen), nur aktive Profile scannen, Aufräumen nach 5 Monaten, Tagesgrenze.
   - Erledigt (2026-12-08): Tageszähler und -grenze (`WATCHLIST_TMDB_DAILY_LIMIT`, Standard 20 000, Anzeige auf der Status-Seite), geplante Scans nur für Profile, die die App in den letzten N Tagen geöffnet haben (`WATCHLIST_SCAN_ACTIVE_DAYS`, Standard aus), und ein täglicher Aufräum-Lauf, der Film-Details und Angebote älter als 150 Tage löscht.
   - Nicht gebaut: die Änderungsliste (`/movie/changes`). Die Angebote kommen von JustWatch; nichts in den Quellen zeigt, dass sie dort als Änderung auftauchen. Die Anbieter bleiben deshalb bei 24 h. Wer es genau wissen will, prüft es einmal mit einem bekannten Film.
   - Offen: Gespeicherte Scans (`scans.results`) enthalten auch TMDB-Daten und werden nicht gelöscht, weil sie die Verlaufs-Historie tragen. Für strenge 6 Monate müssten Scans älter als 5 Monate gekürzt werden; erst mit Zustimmung, weil das Nutzerdaten sind.
   - Abweichung: Der Tageszähler lebt im Speicher und beginnt nach einem Neustart bei 0.
4. **F4 Sicherung:** Backup an einen anderen Ort mit rclone, Überwachung, einmal das Einspielen testen.
   - Im Code erledigt (2026-12-08): Dienst `offsite-backup` in `docker-compose.yml` (Profil `offsite`): rclone kopiert `data/backups` täglich verschlüsselt (crypt) an einen anderen Ort, nur `copy`, nie `sync`; dort älter als 150 Tage wird gelöscht. Seit 08.12.2026 speichern Scans pro Profil nur noch Verweise (Film-ID, Anbieter, Daten des Landes); die TMDB-Details lesen sie beim Laden aus der gemeinsamen Tabelle `films` (auf der Kopie der echten Daten 9,3 MB → 2,4 MB). Der tägliche Aufräumlauf löscht auch Scans, die älter als 150 Tage sind. Seit 08.12.2026 enthält die Sicherung keine Scans mehr (Filmdaten holt der nächste Scan neu), nur Einstellungen, Favoriten, Marken, Verlauf und Titel-Korrekturen. Anleitung im README („Backups“). `rclone/` und `data/` sind in `.gitignore`.
   - Überwachung: `WATCHLIST_HEALTHCHECK_URL` (healthchecks.io oder Uptime Kuma) wird nach jedem neuen Tages-Backup gepingt, bei einem Fehler `/fail`.
   - Einspielen getestet auf einer Kopie der echten Daten: alles kam gleich zurück. Dabei gefunden und behoben: Favoriten verloren ihr Hinzufüge-Datum.
   - Offen (braucht den Admin): B2-Konto und `rclone config` anlegen, den ersten Upload und ein Einspielen aus der Kopie einmal echt prüfen. Der Ping sieht den Upload nicht; ein abgelaufener Schlüssel zeigt sich nur im Log von `offsite-backup`.
5. **F5 Freunde:** Onboarding für neue Profile, Datenschutz- und TMDB-Text auf der About-Seite, Together mit Zustimmung.
   - Together mit Zustimmung erledigt (2026-12-09):
     - Neue Einstellung pro Profil „Show my watchlist in Together“ auf `/settings` (Abschnitt „Together“), Standard aus. Gespeichert in `profile_settings` als `together_visible`, Teil des Backups.
     - Im Login-Modus darf ein Freund Together nutzen, aber nur mit Profilen, die zugestimmt haben. Die Auswahl auf Tonight zeigt nur diese Profile.
     - Fragt ein Freund nach einem Profil ohne Zustimmung, antwortet `/api/together` mit 403. Ein unbekanntes Profil bekommt dieselbe Antwort, so lässt sich nicht ausprobieren, welche Profile es gibt.
     - Der Admin und die App ohne Login (lokales Netz) verhalten sich wie bisher: alle Profile sind wählbar. Der Admin kann ohnehin jedes Profil öffnen.
     - `together_result` steht jetzt in der Liste „eigenes Profil“ in `web/auth.py`. Test: `tests/web/test_profile_isolation.py` (ein Freund liest ein Profil ohne Zustimmung nicht über Together).
     - Offen: Die Zustimmung gilt nur in eine Richtung. Wer selbst nicht zugestimmt hat, kann trotzdem Profile mit Zustimmung wählen.
6. **Test mit 1 bis 2 Freunden**, eine Woche lang Anfragen und Fehler beobachten, dann die übrigen einladen.

## Quellen

- TMDB API Terms of Use: https://www.themoviedb.org/api-terms-of-use
- TMDB FAQ: https://developer.themoviedb.org/docs/faq
- TMDB Rate Limiting: https://developer.themoviedb.org/docs/rate-limiting
- Cloudflare Zero Trust Preise: https://www.cloudflare.com/plans/sase-zero-trust.md
- Cloudflare Blog, Free-Plan: https://blog.cloudflare.com/teams-plans
- Oracle Always Free: https://docs.oracle.com/iaas/Content/FreeTier/resourceref.htm (die Grenzen wurden 2026 verschärft, die Quellen widersprechen sich)
