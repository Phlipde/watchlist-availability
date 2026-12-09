<div align="center">

# 🎬 Watchlist Availability

**Which films on your Letterboxd watchlist can you watch tonight — on the streaming services you already pay for?**

[![Python 3.12](https://img.shields.io/badge/python-3.12-3776ab?logo=python&logoColor=white)](#requirements)
[![Flask](https://img.shields.io/badge/flask-SQLite-000?logo=flask)](#project-structure)
[![Docker](https://img.shields.io/badge/docker-ready-2496ed?logo=docker&logoColor=white)](#docker--self-hosting-unraid)
[![PWA](https://img.shields.io/badge/PWA-installable-5a0fc8)](#install-and-offline)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

<img src="docs/screenshots/watchlist.jpg" alt="The watchlist: filter bar, film cards with the logos of your own services" width="920">

*Still under development, mostly vibecoded :)*

</div>

---

## What it does

It reads your **public Letterboxd watchlist**, asks the **TMDB API** (data by JustWatch) where each film streams in your country, and shows you the result in a fast, self-hosted web app — or on the command line.

- **Tonight** — top picks that end before your bedtime, new and free films, one row per subscription, and *Help me decide*.
- **Watch together** — several profiles in one app: merge watchlists, drop what anyone has seen, see whose service it is on.
- **Vote with someone** — send a link (24 h, no account); you both tap ♥ or ✕ on ten of tonight's films and see the ones you both liked.
- **Watchlist** — every film with one filter bar, three views, saved views and a change history.
- **Know what to cancel** — which subscription holds films that are nowhere else, with prices and renewal dates you enter.
- **Abroad** — films your services have in *other* countries (needs a VPN), nearest and same-language countries first.
- **Seen** — every viewing you log, with stars and a note; several viewings per film.
- **Yours** — one SQLite file, no account, no tracking, no CDN. Installable as an app, works offline.

The app only **reads** from Letterboxd. Log or rate a film on Letterboxd; after the next sync it leaves the watchlist.

---

## Screenshots

<table>
<tr>
<td width="50%"><b>Tonight</b> — what you can watch now<br><img src="docs/screenshots/tonight.jpg" alt="Tonight: rows of new and free films on your services"></td>
<td width="50%"><b>Film details</b> — one main button, the rest on demand<br><img src="docs/screenshots/details.jpg" alt="The details drawer with the best way to watch"></td>
</tr>
<tr>
<td width="50%"><b>More filters</b> — everything else, with a × per field<br><img src="docs/screenshots/more-filters.jpg" alt="The More filters panel"></td>
<td width="50%" align="center"><b>On a phone</b> — bottom navigation and a filter sheet<br><img src="docs/screenshots/phone.jpg" alt="The watchlist on a phone" width="250"></td>
</tr>
</table>

*The screenshots show a real watchlist; the Letterboxd name is replaced.*

---

## Features

### Finding films

| | |
| --- | --- |
| **One filter bar** | Search, services, cost (*Available / Free / Subscription / Rent* with counts), genre (alt-click excludes), ♥ favorites, **Abroad**, **More filters**, sort. Everything that is set shows as a chip you can remove. |
| **More filters** | Age rating (FSK), original language, country, keyword, trailer, number of services, availability changes, films not available or set aside, and — when the bar is too narrow for one row — year, runtime and rating. Each dropdown has its own ×, the panel has *Reset*. |
| **Views** | Grid, compact and table (with a *Services* column of small logos). Sorts include priority, rating, runtime and year. |
| **Saved views** | *Save view* appears once filters are active; saved views live in a *Views* menu and as chips on Tonight. The link icon copies the current view, filters included. |
| **Search** | `/` or the magnifier on every page: your watchlist films first, then people of your watchlist (director, cast), then other films from TMDB that you can open and add. Accents and one typo do not matter; recent searches and recently viewed films show when the field is empty. |
| **Keyboard** | Arrow keys move through films (grid, compact, table, Tonight rows) with one tab stop; `/` search, `f` favorite, `n` not now, `s` hide, `l` Letterboxd, `c` compare, `r` pick on Tonight, `g t` / `g w` / `g s` to jump, `?` for the full list. |

### The film card

One row of logo tiles for **your own services**; a small **€** marks a shop that only rents or sells. The words ("Netflix · Subscription") appear on hover, focus or a first tap on a phone. A film that none of your services has shows its one best way instead. Hover or long-press the poster for *Compare*, *Not now* (30 days) and *Hide*. **No prices** are shown anywhere — the data source has none.

### The details drawer

A side drawer (a bottom sheet on phones): the best way to watch as the one main button, other services grouped by offer (free, subscription, rent, buy), abroad countries with flags, "New on …" / "Gone from …" and the film's availability history, the collection ("Start with …"), similar films, cast, trailer and links — **Letterboxd first**, then TMDB, JustWatch and more. Favorite, *Watched* (with day, stars and note) and *Hide* sit on one action bar. `←` `→` move to the neighbouring film.

### Tonight

The start page answers "what can I watch tonight?": *Top picks for tonight* (well rated and finished before the time set in Settings, "Ends 22:30" on each card), *New on your services*, *Free*, one row per subscription, and the films that recently left your services. *Fits tonight* keeps only films that end in time. *Help me decide* asks for time, mood and where, then shows three films or picks one; on a phone it floats above the tab bar and folds to a dice while you scroll. A line on top names a subscription worth cancelling when one is.

*Vote with someone* (in *Help me decide*) picks ten of tonight's films (in Watch together: from everyone's lists and services) and makes a link that works for 24 hours. Both people open it, answer each film with ♥ or ✕ (buttons, arrow keys or a swipe) and then see "You both liked 3 films". Whoever made the vote is recognised by a cookie; the first other browser that answers is the second voter, any further one only sees the result. The page shows only the ten films, never the profile; votes are not in the backup.

### Profiles and Watch together

No login: each profile has its own Letterboxd name, services, favorites, marks and saved views; switch in the profile menu. Behind Cloudflare Access a profile can be tied to the signed-in e-mail. *Watch together* on Tonight merges the watchlists of the chosen profiles ("On both lists", "One of you, unseen"), drops films anyone has seen on Letterboxd or hidden, and marks whose service a film is on. `/watchlist?together=2` shows the same as a grid.

### Seen

`/seen` lists your logged viewings by month, newest first, with a title search. A film can have several viewings, each with a day, stars and a note; the app never writes to Letterboxd, so the drawer links to *Log on Letterboxd*.

### Abroad

The **Abroad** chip adds films that your ticked services carry in another country but not at home, with the number it would add. The card shows the service, a flag and "Abroad"; the drawer lists all countries. *More filters → Where* switches between only here, here and abroad, and only abroad.

### Staying on top of changes

- **Change history:** every scan is compared with the earlier ones. "New on …" is stored with its date; "gone" needs two scans in a row without the service, so a one-day hiccup is not reported. Changes are kept for 30 days.
- **Subscriptions (`/subscriptions`):** your paid services sorted by what cancelling would cost you (films only there, hours), prices and renewal dates that save when you leave the field, totals per month and year, and a hint what to cancel or book next.
- **Stats (`/stats`):** films per service and offer type, what each subscription adds, genres, decades, runtime, ratings, languages, countries, people, keywords, changes per week.
- **Notifications:** ntfy, Gotify or a webhook — a favorite left your services, a renewal is 3 and 1 day away, a Friday summary. At most one message a day, none between 22:00 and 08:00.
- **Automatic scans:** every 6, 12, 24 or 48 hours or weekly, while the app runs.

### Your data

- **Settings (`/settings`):** Letterboxd name, country, scan interval, backup download and restore. *My services* (`/settings/services`) is the list of services you use; ticking saves at once, with Undo.
- **Settings → Data (`/settings/data`):** last and next scan, recent runs; **export** films or favorites as CSV or JSON; **import** favorites with a preview ("12 found · 3 already set · 9 new"); the list of **hidden films** with *Unhide*.
- **Settings → Unmatched films (`/settings/matches`):** films matched by a title search, not found, or with a year more than one apart. Search TMDB or paste a TMDB link to correct a match; corrections are kept and are part of the backup.
- **Provider list from TMDB:** once a week the scan loads every service TMDB knows in your country, so new services appear without a code change.

### Around the app

- `GET /tile` — a small page for Homepage or Homarr: new this week and a pick of the day.
- `GET /feed.xml` — RSS of films that became watchable on your services (30 days).
- `GET /calendar.ics` — your renewal dates as a calendar feed.
- `GET /api/sensors` — numbers for a Home Assistant REST sensor (`new_on_my_services`, `gone_from_my_services`, `next_subscription_deadline`, `watchlist_coverage`, `films_available`, `left_recently`: watchlist and favorite films that left one of your services in the last 7 days; there are no end dates, so no real "leaving soon"). The token (Settings → Data & status) goes in `?token=` or an `Authorization: Bearer` header. Home Assistant: `sensor: [{platform: rest, resource: "http://HOST:5000/api/sensors", headers: {Authorization: "Bearer TOKEN"}, name: Watchlist, value_template: "{{ value_json.watchlist_coverage }}", json_attributes: [left_recently, next_subscription_deadline, films_available]}]`.
- PWA: installable over https or on localhost; opens offline with the data it saved last (films, favorites, marks, abroad).

---

## Quick start

### Requirements

- **Python 3.12** (3.11 compiles; CI and the Docker image use 3.12)
- A free [TMDB account and API key](https://www.themoviedb.org/settings/api)
- A Letterboxd account with a **public watchlist** (or an exported ZIP/CSV)

### Install

```bash
git clone https://github.com/Phlipde/watchlist-availability.git
cd watchlist-availability
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
```

Edit `.env`:

```ini
TMDB_API_KEY=your_key_here
LETTERBOXD_USERNAME=your_username
COUNTRY=DE
```

The key stays in the environment and is never stored in the database or a backup. `LETTERBOXD_USERNAME`, `COUNTRY` and `platforms.toml` are only **start values**: once you save the *Settings* page, the saved values win — for the web app and the command line alike.

### Run the web app

```bash
./run_web.sh          # macOS / Linux
.\run_web.ps1         # Windows (PowerShell)
```

Both scripts use `.venv` when it exists. Open <http://127.0.0.1:5000> (Flask's default port; the app listens on 127.0.0.1 only, Docker on all interfaces). The first scan starts from the page.

### Or the command line

```bash
./run.sh
```

It fetches the watchlist, checks every film and saves a dated HTML report to your `Downloads` folder. The command line uses the same database, settings and scan as the web app.

**No public watchlist?** Put `watchlist.csv` or `watchlist.zip` (from [letterboxd.com/data/export](https://letterboxd.com/data/export)) into `~/Downloads`; it is found automatically. If scraping fails and no export is found, the app shows a download link and waits instead of crashing.

---

## Docker & self-hosting (Unraid)

```bash
cp .env.example .env   # put TMDB_API_KEY and LETTERBOXD_USERNAME into it
docker compose up -d --build
```

The container starts as root only to set up `/data`, then runs as `PUID`/`PGID` (default 99/100, Unraid's *nobody*/*users*). `/health` checks the database and the schedule and is the Docker healthcheck. A backup of settings, favorites, flags and history (no film data; the next scan fetches it) is written once a day to `/data/backups/` (the newest 7 stay); restore one with *Settings → Restore backup*.

**Unraid:** build the image on the server (`docker build -t watchlist-availability .` from a clone), add `unraid-template.xml` under *Docker → Add Container → Template*, and map `/data` to `/mnt/user/appdata/watchlist-availability`. Only the **TMDB API key** is required; the optional variables of the table below (Cloudflare login, admin e-mails, healthcheck URL, trusted hosts, active days, TMDB limit) are under *Show more settings*. The Cloudflare tunnel token belongs to a separate cloudflared container, not this one. To update: pull, build again, recreate the container; the data stays in `/data`. GitHub builds and starts the image on every push (`.github/workflows/docker.yml`).

> **There is no login of its own.** Run it in your home network only, behind a reverse proxy that asks for one, or in login mode behind Cloudflare Access (see below). The proxy also gives you HTTPS, which installing the app as a PWA needs.

### Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `TMDB_API_KEY` | — | Your TMDB key |
| `LETTERBOXD_USERNAME`, `COUNTRY` | — | Start values (see above) |
| `WATCHLIST_DATA_DIR` | app folder | Base directory of the database (`/data` in the container) |
| `WATCHLIST_DB` | `<DATA_DIR>/.watchlist.sqlite3` | The SQLite database: films, offers per country, scans, favorites, settings |
| `WATCHLIST_SCAN_WORKERS` | `6` | Films looked up at the same time |
| `WATCHLIST_DISABLE_SCHEDULER` | not set | `1` switches off automatic scans in this process |
| `WATCHLIST_DEV` | not set | `1` opens `/dev/ui`, a page with every button, menu and chip in every state (also open in debug mode) |
| `WATCHLIST_TRUSTED_HOSTS` | not set | Host names you reach the app under behind a proxy that changes `Host`, comma-separated |
| `WATCHLIST_CF_TEAM_DOMAIN`, `WATCHLIST_CF_AUD` | not set | Login mode behind Cloudflare Access: your team domain (`https://<team>.cloudflareaccess.com`) and the application's AUD tag. Both set: every request needs a valid Access token, and each person sees only the profile with their e-mail. Set both or neither: one alone locks everyone out |
| `WATCHLIST_TMDB_DAILY_LIMIT` | `20000` | Most TMDB requests per day; above it scans stop until midnight (`0` = no limit). The status page shows today's count |
| `WATCHLIST_SCAN_ACTIVE_DAYS` | `0` | Scan automatically only profiles that opened the app in this many days (`0` = every profile). Useful with friends who rarely look |
| `WATCHLIST_ADMIN_EMAILS` | not set | In login mode, the e-mails (comma-separated) that may switch profiles, manage them, restore backups and change shared settings |
| `WATCHLIST_HEALTHCHECK_URL` | not set | A healthchecks.io ping URL or Uptime Kuma push URL. Pinged once a day after the backup is written, `<url>/fail` when it fails; no ping for a day means the app or its backup is down |

### Backups

Once a day the app writes `/data/backups/backup-<date>.json` (the newest 7 stay). To keep an encrypted copy elsewhere, the `offsite-backup` service copies that folder with rclone once a day:

1. Create a bucket at a storage service (Backblaze B2 has 10 GB free) and an application key for it.
2. Run `docker run --rm -it -v ./rclone:/config/rclone rclone/rclone config` and create two remotes: `offsite` (type `b2`, your key) and `offsite-crypt` (type `crypt`, remote `offsite:<bucket>`, with a password). **Keep the crypt password somewhere else, too: without it the copies cannot be read.** The `rclone/` folder holds the keys and is git-ignored.
3. Start it: `docker compose --profile offsite up -d`. Check the first copy: `docker compose run --rm offsite-backup "rclone ls offsite-crypt:watchlist"`.
4. Optional: set `WATCHLIST_HEALTHCHECK_URL` to get a message when no backup was written for a day. It does not see the upload; an expired storage key shows only in `docker compose logs offsite-backup`.

To restore, fetch a file into `./restore`: `docker run --rm -v ./rclone:/config/rclone -v ./restore:/restore rclone/rclone copy offsite-crypt:watchlist/backup-<date>.json /restore`. Then *Settings → Restore backup*. Into a fresh install the backup's first profile becomes profile 1. Not in a backup: film data and scans (the next scan fetches them again) and the secret feed addresses (friends get new calendar and RSS links).

### Share with friends (Cloudflare Access)

The app has no login of its own. To let friends in, put it behind Cloudflare Access (free for up to 50 people); the plan is in `docs/PLAN-server-freunde.md`.

1. In Cloudflare Zero Trust create a **tunnel** and copy its token into `.env` as `CLOUDFLARE_TUNNEL_TOKEN`. Point the tunnel's public host name at `http://watchlist-availability:5000`.
2. Create an **Access application** for that host name with a policy that allows your friends' e-mail addresses. Copy its *Application Audience (AUD) tag*.
3. Add a second policy with action **Bypass** for the paths `/calendar.ics`, `/feed.xml`, `/tile` and `/api/sensors`: calendar apps and Home Assistant cannot sign in. These addresses carry a secret `?token=` instead (Settings → Data & status).
4. In `.env` set `WATCHLIST_CF_TEAM_DOMAIN=https://<team>.cloudflareaccess.com`, `WATCHLIST_CF_AUD=<the tag>` and `WATCHLIST_ADMIN_EMAILS=<your e-mail>`.
5. Give each friend a profile with their e-mail (Settings → Profiles), remove `ports:` from `docker-compose.yml` and start with `docker compose --profile tunnel up -d`.

Each friend then sees only the profile with their e-mail; an address without a profile is turned away.

### Install on Android

Chrome only offers a real *Install app* (with its own icon and no address bar) on **https** pages. A plain `http://192.168.x.x:5000` address only gets a shortcut. Pick one:

- **Tailscale** (easiest at home and away): `tailscale serve --bg 5000` on the server gives you `https://<server>.<tailnet>.ts.net`; open it on the phone and choose *Install app*.
- **A reverse proxy with a certificate** (Nginx Proxy Manager, Caddy, Traefik) in front of port 5000. It can ask for a login too, which the app does not.
- **Only to try it:** in Chrome on the phone open `chrome://flags/#unsafely-treat-insecure-origin-as-secure`, add your `http://…:5000` address, enable it and restart Chrome.

Once installed, a film link opened on the phone shows the details full screen at once, and the app opens offline with the data it saved last.

### HTTP endpoints

`GET /api/latest` the last scan · `GET /api/abroad` films your services have in other countries · `GET /api/flags` greyed-out and "not now" marks · `GET /api/greyouts`, `POST /api/greyouts/reset` · `GET /api/backup` a full backup · `GET /health` for a container check. Writing calls (`PUT /api/settings`, `PUT /api/flags/<key>`, scan, favorites, backup restore, match corrections) refuse requests that another web site makes your browser send; tools without a browser (`curl`, Home Assistant) are not affected.

### Security

The app has no login. A restored backup is checked field by field; entries that do not fit are skipped and counted. The database layout is versioned (`PRAGMA user_version`); version 1 is the baseline of 2026-11-22, and later layout changes are numbered steps in `watchlist_app/store.py`. Databases from before that baseline are not migrated.

---

## How offers are sorted

| Group | TMDB reports the offer as… |
| --- | --- |
| **Free** | `free` or `ads` — free or ad-supported streaming |
| **Subscription** | `flatrate` |
| **Rent / Buy** | `rent`, `buy` — shown as an offer type and a shop, never with a price |

A film that is only available to buy counts as *not available*. If a service offers a film both free with ads and in a subscription, it appears in both. "HBO Max" and its Amazon Channel count as one service.

### Customizing services (`platforms.toml`)

```toml
[FR]
Arte         = true     # free / ad-supported
Netflix      = true     # subscription
"Canal+"     = true

[US]
Netflix      = true
"Disney+"    = true
Hulu         = false
```

`platforms.toml` is an optional start list; a country without a section starts with no services. Names are TMDB's provider names (a few have short aliases such as "Prime Video", see `_ALIASES` in `watchlist_app/providers.py`) and count once the first scan has loaded the country's list from TMDB. All services can be chosen on *Settings → My services*; the groups there ("Free and ad-supported", "Subscriptions", "Rental shops") come from the offers in the latest scan.

---

## Development

```bash
pip install -r requirements-dev.txt
python -m playwright install chromium   # only for the browser tests

pytest -q                       # unit tests
pytest -q -m browser tests/browser   # end-to-end in a real browser (Playwright)
node --test tests/js/*.mjs      # the page's pure logic
ruff check . && ruff format --check .
mypy
```

All network calls in the tests are mocked; the browser tests start the app on a free port with an empty database and fixed answers for Letterboxd and TMDB. GitHub Actions runs everything on every push.

No build step: the frontend is plain ES modules under `static/js/`. Asset versions are automatic (`url_for` adds a content hash), so nothing needs bumping after a CSS or JS change.

Plans and design decisions (German) live in `PLAN.md` and `docs/PLAN-*.md`; `docs/PLAN-ux-konzepte.md` holds the UI/UX concepts for the details drawer, search, Tonight, Seen and the services sheet, with what is built, what exists and what the data cannot support.

### Project structure

```text
watchlist-availability/
├── app.py                      # Flask entry point
├── watchlist_availability.py   # command-line entry point
├── watchlist_app/              # core logic
│   ├── scan_service.py         #   one scan for page, schedule and CLI
│   ├── letterboxd.py           #   scraping, CSV and ZIP
│   ├── tmdb.py, lookup.py      #   TMDB access, cached film lookup
│   ├── results.py, providers.py, costs.py, history.py, matches.py
│   ├── together.py             #   merged watchlists of several profiles
│   ├── store.py                #   the SQLite database (split into store_*.py)
│   ├── feed.py                 #   RSS, tile, calendar
│   └── settings.py, validation.py, scheduler.py, config.py
├── web/                        # pages and API (routes.py, pages, api_*, feeds)
├── templates/                  # Jinja2 templates and partials
├── static/
│   ├── js/                     #   filtering, filterbar, bestway (card + drawer), drawer, abroad, gridnav …
│   ├── css/, fonts/, flags/    #   six app*.css files in cascade order, bundled Tabler, country flags
│   └── sw.js                   #   service worker
├── docs/screenshots/           # the pictures above
├── platforms.toml, run.sh, run_web.sh, Dockerfile, docker-compose.yml
└── tests/                      # unit, JS and browser tests
```

---

## Acknowledgements

Film data by [TMDB](https://www.themoviedb.org/) and [JustWatch](https://www.justwatch.com/); this product uses the TMDB API but is not endorsed or certified by TMDB. Country flags from [flag-icons](https://github.com/lipis/flag-icons) (MIT). UI built on [Tabler](https://tabler.io/). Developed with the help of [Claude Code](https://claude.com/claude-code) (Anthropic) and [GitHub Copilot](https://github.com/features/copilot).

## License

[MIT](LICENSE)
