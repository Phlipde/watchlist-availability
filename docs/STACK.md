# Stack

Stand 08.12.2026 (Branch `feat/f1-security`).

## Server

| Teil | Was | Version / Hinweis |
|---|---|---|
| Sprache | Python | 3.12 im Docker-Image und in CI, lokal 3.14 |
| Web | Flask | >= 3.0, Blueprints-frei: `app.py` + `web/` (Routen) |
| App-Server | gunicorn | >= 22.0, 1 Worker, 4 Threads (der Scheduler läuft im Prozess) |
| Datenbank | SQLite | Datei `.watchlist.sqlite3`, Layout-Version 6 (`PRAGMA user_version`), Migrationen in `store_schema.py`. Neues SQL muss auch auf MariaDB/MySQL laufen (Regeln in `docs/PLAN-server-freunde.md`) |
| HTTP nach außen | requests | >= 2.31: TMDB, Letterboxd, Benachrichtigungen, Health-Check-Ping |
| HTML lesen | beautifulsoup4 | >= 4.12: Letterboxd-Watchlist und gesehene Filme |
| Login | PyJWT[crypto] | >= 2.8: prüft das Cloudflare-Access-Token (nur im Login-Modus) |
| Sonstiges | python-dotenv, tabulate, tqdm | `.env` laden, Ausgabe der Kommandozeile |

## Datenquellen

- **TMDB API v3:** Filmdaten, Anbieter pro Land (von JustWatch), Suche. Ein Schlüssel für alle (`TMDB_API_KEY`). Eine Anfrage pro Film mit `append_to_response`; Tagesgrenze `WATCHLIST_TMDB_DAILY_LIMIT`; Cache höchstens 150 Tage.
- **Letterboxd:** öffentliche Seiten (Watchlist, gesehene Filme, Bewertung), keine API. Dazu Import aus dem Letterboxd-CSV und die eigene Watchlist in der App (`watchlist_items`).

## Oberfläche

| Teil | Was | Version / Hinweis |
|---|---|---|
| Vorlagen | Jinja2 (über Flask) | `templates/`, ein Kopf-Partial für alle Seiten |
| CSS-Framework | Tabler | 1.6.1, lokal in `static/css/tabler.min.css` |
| JS-Framework | Bootstrap (Bundle) | 5.3.3, lokal in `static/js/bootstrap.bundle.min.js` (Modals, Dropdowns) |
| Icons | Tabler Icons (Webfont) | 3.34.1, `static/css/tabler-icons.min.css` |
| Eigenes CSS | sechs Dateien `static/css/app*.css` | Farben in OKLCH, Tokens in `:root` von `app.css` |
| Eigenes JS | einfache ES-Module | `static/js/`, kein Build-Schritt, kein npm |
| Schrift | Systemschrift | `system-ui, sans-serif` |
| Flaggen | flag-icons (MIT) | `static/flags/*.svg` |
| Offline / App | PWA | `/sw.js`, `manifest.webmanifest`, Icons aus `scripts/make_icons.py` |

Kein CDN: alle Dateien liegen im Projekt. Statische Dateien bekommen `?v=<Hash>` und werden gzip-komprimiert.

## Betrieb

| Teil | Was | Hinweis |
|---|---|---|
| Container | Docker | `python:3.12-slim`, `gosu` für PUID/PGID, Health-Check auf `/health` |
| Start | docker compose | Dienst `watchlist-availability`; Profile `tunnel` (cloudflared) und `offsite` (rclone) |
| Hosting | zu Hause (Unraid) | `unraid-template.xml`; VPS als spätere Option |
| Freunde / Login | Cloudflare Tunnel + Access | kostenlos bis 50 Personen; ohne diese Werte: kein Login |
| Sicherung | tägliche JSON-Datei in `data/backups/` | 7 Tage lokal; rclone (crypt) an einen anderen Ort, 150 Tage |
| Überwachung | `WATCHLIST_HEALTHCHECK_URL` | healthchecks.io oder Uptime Kuma, Ping nach jeder Tagessicherung |
| Benachrichtigungen | ntfy, Gotify, Webhook | pro Profil |
| Feeds | iCal und RSS | mit geheimem `?token=` pro Profil |

## Entwicklung und Tests

| Teil | Was | Hinweis |
|---|---|---|
| Tests Python | pytest | >= 7.4: `pytest -q` |
| Browser-Tests | Playwright (Chromium) | >= 1.45: `pytest -m browser tests/browser`, gegen ein falsches TMDB/Letterboxd |
| Tests JS | `node --test` | Node 20 in CI, nur reine Module (`filtering.js`, `filters.js`, `rendering.js`, ...) |
| Lint / Format | ruff | >= 0.6, Zeilenlänge 110 |
| Typen | mypy | >= 1.10, mit `types-requests`, `types-tabulate` |
| CI | GitHub Actions | `tests.yml` (ruff, mypy, pytest, node, Playwright), `docker.yml` (Image bauen) |
| Code-Karte | graphify | `graphify-out/` |
