# Agent notes

Read this first. `CLAUDE.md` holds the same project facts in more detail. Keep both files in step.

## Current architecture

- `app.py` builds the Flask app and calls `web.routes.register_routes`. Route modules live in `web/` (`pages`, `api_scan`, `api_data`, `api_search`, `feeds`, `common`, `auth`).
- Logic lives in `watchlist_app/`. Database access goes through `Store` (`store.py`), built from `store_*.py` mixins on `store_base.py`. Schema and migrations are in `store_schema.py`.
- Frontend: Tabler/Bootstrap 5.3 templates and plain ES modules in `static/js/`. No build step.
- Storage: one SQLite file. Per-profile rows carry `profile_id`. A daily JSON backup is written by `store_backup.py`.
- Details: `docs/AUFBAU.md` (parts, tables, speed) and `docs/STACK.md` (tools and versions). Do not repeat them here.

## Target architecture

Only the first phases of the modernisation plan. Nothing else is planned now.

- Measured quick wins first. Run `scripts/bench.py` before and after each change (see `docs/BENCHMARK.md`).
- Integrity migration to the next schema version (v7 planned). Add foreign keys with explicit delete rules, `NOT NULL` and `UNIQUE` constraints. Check duplicates and orphan rows before the migration runs. Enable foreign keys on every connection. Run `integrity_check` and `foreign_key_check` after it.
- Profile isolation tests. Each per-profile table gets a test that one profile cannot read or change another profile's rows.
- Not planned: PostgreSQL, microservices, new infrastructure. SQLite stays (decision of 2026-12-08 in `CLAUDE.md`).

## Development rules

- Keep diffs small and reviewable. Do not mix refactors with feature changes.
- Read the file and its callers before you edit. Check whether the change touches user data, profile boundaries, backups or migrations.
- Say which assumptions you made. Do not rewrite files you have not read.
- Add tests with every change. Use the commands under "Commands" below. Business logic needs unit tests, SQL needs an integration test, API routes need request, response and permission tests, JS logic needs a `node --test` test. Do not weaken a test to make a change pass.
- Migrations only in `watchlist_app/store_schema.py`. Raise the schema version and add the step. Add a test that migrates the previous schema version and checks the `.pre-vN` copy that the app writes before a migration.
- Every write passes `profile_id` explicitly as a keyword argument. Never rely on a hidden "current profile" inside the store.
- New SQL must also run on MariaDB/MySQL: no `INSERT OR REPLACE`, fixed-length `VARCHAR` keys. See `docs/AUFBAU.md`, section on the database.
- Parametrise all SQL. Keep transactions short. Never make a network call inside an open transaction.
- Add `UNIQUE` and `NOT NULL` in the schema, not only in Python. Decide delete rules on purpose. Do not use `ON DELETE CASCADE` for shared film data or history.
- Validate input once, at the boundary (`validation.py`). Return the same error codes everywhere. Do not send internal exception text to clients.
- Every external HTTP call has a timeout. No `except Exception: pass`, no bare `except`.
- Type hints on new or changed functions. Keep `ruff` and `mypy` clean for the files you touched.
- Keep files under 500 lines. Split by responsibility, as the split modules already do.
- No new dependency without a clear need. Say why in the commit or in `PLAN.md`.
- Never write secrets (tokens, keys, the `.env` values) into code, tests, logs or commits. `.env` stays git-ignored.
- Do not invent API fields or provider features. Check the real response first.
- Benchmarks count only when you have run them. Report measured numbers, not guesses.
- Do not change the schema, constraints or indexes without checking the real data and `EXPLAIN QUERY PLAN`.
- Remove temporary debug output before you finish.
- Changes to the public interface (routes, JSON fields, backup format) are documented and go with their frontend and tests in one change.

## Definition of Done

- Behaviour and scope are documented (`PLAN.md`, a file in `docs/`, or the commit message).
- Relevant tests pass. The Python and JS commands under "Commands" are green.
- `ruff check`, `ruff format --check` and `mypy` pass.
- UI changes: browser tests pass (`-m browser`).
- Migrations: the old-schema test passes, and backup and restore were considered.
- Profile isolation and permissions are checked for changed paths.
- Relevant hot paths have a before/after benchmark.
- No dependency, debug output or temporary file is left behind.

## Project: watchlist-availability

Flask app (`app.py`, `web/routes.py`, `watchlist_app/`) with SQLite, Tabler/Bootstrap 5.3 and plain ES modules in `static/js/` (no build step). Plan and progress live in `PLAN.md` (German); design reviews in `reviews/`.

### Commands

- `.venv/Scripts/python.exe -m pytest -q` -- Python tests (browser tests are deselected by default)
- `.venv/Scripts/python.exe -m pytest -q -m browser tests/browser` -- Playwright browser tests against a fake TMDB/Letterboxd
- `node --test tests/js/*.mjs` -- tests for the pure JS modules (`filtering.js`, `filters.js`, `rendering.js`)
- `.venv/Scripts/python.exe -m ruff check . && .venv/Scripts/python.exe -m ruff format --check . && .venv/Scripts/python.exe -m mypy .` -- lint, format, types
- Preview with real data: `.claude/launch.json` config `web-copy` (port 5001, `WATCHLIST_DATA_DIR` = a copy of the data, `WATCHLIST_DISABLE_SCHEDULER=1`)

### Gotchas

- `CRLF line endings` -- most files use CRLF; scripted edits must match `\r\n` or the replace finds nothing
- `Stale templates in the preview` -- Flask caches templates; restart the preview server after template edits, or the old HTML loads the new JS and throws
- `Asset version` -- automatic: `url_for('static', ...)` adds `?v=<content hash>` (`static_version` in `web/routes.py`). Own JS modules get no `?v=` (they import each other by bare name). Never hand-write `v=`
- `.btn beats display:none` -- a later `.btn { display: inline-flex }` overrides `.x { display: none }`; hide buttons with a more specific selector (`.header-buttons .provider-toggle`)
- `Disabled button loses focus` -- remember `document.activeElement` before `button.disabled = true` if focus must be restored
- `Bootstrap modal and Escape` -- Escape only works after the modal has faded in; tests wait until focus is inside the dialog
- `Bootstrap modal focus` -- Bootstrap does not return focus; use `openModal(id, opener)` in `app.js`, which also finds a redrawn card's button by `data-key`
- `ruff and ruflo` -- `pyproject.toml` excludes `.claude`, `.agents`, `.claude-flow`, else ruff formats code samples in the ruflo agent docs
- `Old saved scans` -- new film fields (`collection`, `watchlist_position`) are empty until the next scan refetches TMDB data

### Patterns

- Filters -- pure logic in `filtering.js`/`filters.js` (tested with a fake `doc`), the bar's DOM in `filterbar.js`, wiring in `app.js`; `FILTER_CONTROLS` drives chips, "Reset all" and the "Filters (n)" counter
- The filter bar stays one row (search, services, cost, genre, runtime, rating, Filters, sort); every new filter goes under "Filters"
- New film field -- add it in `models.Film`, `tmdb._details_from_movie`, `results.make_film` and `validation.clean_film` (backups and the client go through validation); a field `make_film` copies straight from TMDB details also goes into `models.DETAIL_FIELDS` (saved scans leave those out and read them back from `films`)
- Wording -- "service", not "provider", in the UI; one `.pill` class with tones ok/warn/danger/neutral; amber only for controls; buttons say what they do ("Clear filters", "Untick all", "Save this view"), never two controls with the same text
- Colours -- all in OKLCH in `static/css/app*.css` (six files in cascade order, linked by `partials/styles.html`; keep the order); tokens live in `:root` in `app.css`; grays hue 255 with chroma <= .012, gold the one accent; borders white with alpha
- Font sizes -- `--fs-small/.75rem`, `--fs-body/.875rem`, `--fs-text/1rem`, `--fs-heading/2rem`; nothing under 12px

### Decisions

- "Where to watch" uses `tmdb_url + /watch?locale=XX` instead of storing TMDB's `link` field (same page, no DB/backup change)
- Subscriptions and prices live on `/subscriptions`; `PUT /api/settings` takes `subscriptions_country` so another country is edited without switching the app's country
- Letterboxd CSV is sorted by its `Date` column newest first, to match the website order (assumed newest first, not verified)
- 44px touch targets only under `pointer: coarse`, so the desktop stays dense

## Session Log

- 2026-11-16: [Decisions] Stages 9e-9j and most of 10 done (see PLAN.md); "Ähnliche Filme" left open because it needs extra TMDB requests per suggestion
- 2026-11-16: [Gotchas] Filter bugs found by comparing each filter's count against counts computed from `/api/latest` data; repeat this method after filter changes
- 2026-11-22: [Decisions] Fix plan `docs/PLAN-fehler-und-features.md` (A1-A6, then B); A1-A5 done, A6 open. Cards show all own services (max 4) with a corner type icon; the abroad (VPN) block alone has flag badges and type icons on its logos. Drawer "Other services" stays a compact logo row (tap shows the name), no provider list, no report link
- 2026-11-22: [Decisions] (superseded 2026-11-25) "Grey out" is now "Hide" (archive icon, mark "Hidden"); "Not now" stays 30 days. Stored values unchanged: `watched` / `not_now`. Settings -> Data lists hidden films with Unhide
- 2026-11-22: [Gotchas] Scripted edits: mixed CRLF/LF files, multi-line `old` strings fail; Python heredoc via stdin gives mojibake for non-ASCII (use script files); ruff E501 limit 110
- 2026-11-26: [Gotchas] Flask caches templates: after a template edit an old page links only the first CSS chunk and looks broken; restart the server, the CSS is fine
- 2026-11-26: [Patterns] CSS is six files `static/css/app*.css` linked in cascade order by `partials/styles.html` (one `css_v`); add rules at the end of the right file, never reorder
- 2026-11-26: [Architecture] Split modules re-export the old names: `drawer.js` (film-meta.js, places.js), `scan_service.py` (scan_run.py), `costs.py` (cost_settings.py), `store.py` (store_*.py mixins), `web/routes.py` (common, pages, api_scan, api_data, feeds), `app.js` (factories in toast, scan-flow, tonight-page, compare, film-flags, film-details, keyboard-nav, phone-sheet, changes-tab; dependencies passed in, late-bound arrows for later ones). Tests patch module objects (`routes.time`, `tmdb.x`), so new code calls through the module
- 2026-11-26: [Decisions] No built-in service lists: "mostly free", rental shops and service groups come from scan offers + the TMDB catalog per country; `_ALIASES` keeps short display names ("Prime Video"); a new country starts with no services
- 2026-11-26: [Decisions] Any ISO country (`config.valid_country`: two letters with a flag file); list from TMDB `/watch/providers/regions` stored per scan; a country change saves the country and always starts a scan (fresh same-day scans are reused)
- 2026-11-26: [Decisions] One base set for all counts (`watchlist_app/base.py`, `baseCounts` in filtering.js): watchlist = released matched films; coming soon and to-check counted apart; coverage uses service groups like the stats page
- 2026-11-26: [Gotchas] Tests: browser tests are split by area under `tests/browser/` (fixtures in conftest.py, helpers.py); web tests live in package `tests/web/`; the regions call is stubbed in `tests/conftest.py`
- 2026-11-26: [Patterns] Names of logos/flags/icons: set `data-tip` + `aria-label`; `icons.js` (imported by app.js and header.js) shows one fixed bubble on hover, focus and tap (first waits 400 ms, next ones instant; not on taps inside `[data-open-more]`). No CSS `::after` bubbles. Missing logo -> `initials()` tile (`.logo-fallback`), a failed image is swapped by the same module
- 2026-11-26: [Decisions] UI overhaul done (`docs/PLAN-ui-ueberarbeitung.md`, deviations listed there): the poster is the card (no box), runtime only in details/table, service/country names only in tooltips on cards/details (not in the services filter list or tables), grays hue 255, one `--shadow-raised`, motion only press/pop-in/accordion
- 2026-11-26: [Gotchas] A tooltip that hides on scroll must not cancel a pending focus bubble: focusing scrolls the element into view; `icons.js` repositions while the focused element owns the bubble
- 2026-11-26: [Gotchas] The in-app preview browser reports `prefers-reduced-motion: reduce` (transitions read as `none`); and the `*` reduced-motion rule does not reach `::details-content`, it needs its own rule
- 2026-11-26: [Gotchas] Browser tests on `#film-more`: it can be `hidden` for the chosen film (`.focus()` then lands on the dialog); unhide and open it in the test. Two buttons with one label (summary + submit) break Playwright strict mode
- 2026-12-08: [Decisions] SQLite stays for now, no migration; new SQL must also run on MariaDB/MySQL (rules and the list of SQLite-only spots in `docs/PLAN-server-freunde.md`, "Datenbank")
- 2026-12-09: [Commands] `.venv/Scripts/python.exe scripts/bench.py <data-dir> --runs 30 [--lock]` -- median/p95 per page; copies the data to temp, blocks HTTP; results in `docs/BENCHMARK.md`. The machine is noisy: compare old and new back to back
- 2026-12-09: [Gotchas] `Intl.DisplayNames.of` inside a sort comparator cost ~80 ms per redraw with abroad on; `regionLabel` in app.js caches names and `rankCountries` looks each up once. Look up names before sorting
- 2026-12-09: [Gotchas] In the preview, switching to profile 1 starts a real scan (Letterboxd request with the user's name) even on the data copy; do not switch profiles there to test
- 2026-12-09: [Gotchas] Worktree subagents have no `.venv`: use the main checkout's `.venv/Scripts/python.exe`. A browser suite running while branches are merged into the checkout fails at random; rerun it after the merge
- 2026-12-09: [Decisions] Abroad is a menu `#abroad-pop` (radios all/both/abroad with counts) over the hidden `#where-filter`; Home Assistant uses `/api/sensors` with the feed token (`?token=` or `Authorization: Bearer`), `left_recently` instead of "leaving soon" (no end dates)
- 2026-12-09: [Decisions] `/api/latest` has a weak ETag = hash of the body salted with the profile id, `Cache-Control: no-cache`; flags/favorites are not in that body. Stats trends store the watchlist size per day as service `__watchlist__` in `service_history` (reserved name, keep it out of service lists)
- 2026-12-09: [Decisions] Architecture plan (long version, 8 phases): build phases 0-2 and the profile isolation tests; later phases only when numbers justify them; PostgreSQL is out (SQLite stays)
- 2026-12-09: [Decisions] Layout 7 has foreign keys: RESTRICT for hand-made rows (favorites, flags, watchlist_items, seen_films, profile_settings), CASCADE for history and caches, SET NULL for `jobs.scan_id`. With orphans the app refuses the upgrade and stays at 6: run `python -m watchlist_app.integrity <copy of the db>` (read-only) before deploying
- 2026-12-09: [Gotchas] Foreign keys: `PRAGMA foreign_keys = ON` is set only after migrating (a DROP TABLE would cascade); a plain `sqlite3.connect` in tests has them off; a test that writes rows for profile 2 must create that profile first
- 2026-12-09: [Gotchas] `hmac.compare_digest` on `str` raises TypeError for non-ASCII (a 500 on a feed token): compare bytes. The `csv` module raises `csv.Error`, not ValueError, for a field over 128 KB: `list_import._readable` turns it into a 400
- 2026-12-09: [Gotchas] Node 24 prints `ℹ pass 178`, not `# pass`: a `grep "^# pass"` inside an `&&` chain fails and silently skips every later step (the browser suite); grep `(pass|fail) [0-9]+$`
- 2026-12-09: [Patterns] Review subagents given an old commit range read the code as it was then; check each finding on current main before fixing (one "bug" had already been fixed later)
- 2026-12-10: [Patterns] i18n: `translations/{de,pl}/<area>.json` are merged into one catalog per language (the area file does not matter); one key = one translation in every file; a plural key `plural:<other form>` needs every form of the language (Polish one/few/many/other). Run `.venv/Scripts/python.exe scripts/i18n_check.py` after adding texts; JS uses `t`/`plural` from `i18n.js`, server code `i18n.t(text, language, ...)`
- 2026-12-10: [Gotchas] Server-built texts in a page route take `active_language(settings)`; `request_language()` before the page has rendered still falls back to Accept-Language and misses the profile's choice
- 2026-12-10: [Gotchas] One syntax error in any `static/js` module stops every page (whole browser suite red); `tests/js/syntax.test.mjs` runs `node --check` on each file. Template strings with `${t(...)}` need backticks
- 2026-12-10: [Patterns] Browser tests open film pages with `open_watchlist(page, url)` from `tests/browser/helpers.py` (waits for the first scan and its redraw); new tests use it instead of a bare `goto`
