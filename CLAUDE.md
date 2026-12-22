# Ruflo — Claude Code Configuration

## Rules

- Do what has been asked; nothing more, nothing less
- NEVER create files unless absolutely necessary — prefer editing existing files
- NEVER create documentation files unless explicitly requested
- NEVER save working files or tests to root — use `/src`, `/tests`, `/docs`, `/config`, `/scripts`
- ALWAYS read a file before editing it
- NEVER commit secrets, credentials, or .env files
- NEVER add a `Co-Authored-By` trailer to user commits unless this project's `.claude/settings.json` has `attribution.commit` set (#2078). The Claude Code Bash tool may suggest one in its default commit-message template — ignore it. `Co-Authored-By` is semantic authorship attribution under git/GitHub convention; the tool is the facilitator, not a co-author.
- Keep files under 500 lines
- Validate input at system boundaries

## Ruflo Capability Brain & Implementation Loop

Ruflo is the coordination ledger and policy decision point. Claude Code is the
executor: after a Ruflo coordination call, continue implementing the task.

When it is registered, call
`guidance_brain({ mode: "recommend", task: "..." })` before complex Ruflo
work. Use its live registry instead of guessing tool names. Treat
`registered`, `configured`, `reachable`, `healthy`, and `authorized`
as separate facts. If the brain is unavailable, continue with the compatible
`guidance_recommend` tool, CLI discovery, and repository instructions.

Follow the returned loop:

1. Recall memory and ADR constraints.
2. Inspect source, runtime, dependencies, policy, and health.
3. Route to the smallest capable topology, agents, skills, and tools.
4. Plan acceptance criteria, safety envelope, ownership, and validation.
5. Execute in isolated scopes; the coding agent performs the work.
6. Test focused, regression, and failure paths.
7. Validate types, security, policy, compatibility, and artifacts.
8. Benchmark a source-bound candidate against a source-bound baseline.
9. Optimize measured bottlenecks without weakening safety.
10. Bind claims and evidence to exact source/build receipts.
11. Reconcile concurrent handoffs and disclose limitations.
12. Publish only through a separately authorized release gate.

### Concurrency and authority

- Never allow two writers in one worktree; give each writing agent an isolated
  worktree and explicit file ownership.
- Read-only research may run concurrently and report findings to the owner.
- Only the integration owner edits shared manifests and lockfiles or reconciles
  overlapping changes.
- A child may drop capabilities but cannot add tools, network, secrets, spend,
  concurrency, namespaces, or delegation depth.
- A lease or claim coordinates ownership; it does not authorize a side effect.
- Darwin, Flywheel, MetaHarness, memory, and neural systems may propose or
  evaluate candidates but cannot self-promote or expand their SafetyEnvelope.
- Bind tests, benchmarks, policy decisions, and release evidence to an exact
  commit or immutable dirty-worktree snapshot.

## Agent Comms (SendMessage-First Coordination)

Named agents coordinate via `SendMessage`, not polling or shared state.

```
Lead (you) ←→ architect ←→ developer ←→ tester ←→ reviewer
              (named agents message each other directly)
```

### Spawning a Coordinated Team

```javascript
// ALL agents in ONE message, each knows WHO to message next
Agent({ prompt: "Research the codebase. SendMessage findings to 'architect'.",
  subagent_type: "researcher", name: "researcher", run_in_background: true })
Agent({ prompt: "Wait for 'researcher'. Design solution. SendMessage to 'coder'.",
  subagent_type: "system-architect", name: "architect", run_in_background: true })
Agent({ prompt: "Wait for 'architect'. Implement it. SendMessage to 'tester'.",
  subagent_type: "coder", name: "coder", run_in_background: true })
Agent({ prompt: "Wait for 'coder'. Write tests. SendMessage results to 'reviewer'.",
  subagent_type: "tester", name: "tester", run_in_background: true })
Agent({ prompt: "Wait for 'tester'. Review code quality and security.",
  subagent_type: "reviewer", name: "reviewer", run_in_background: true })

// Kick off the pipeline
SendMessage({ to: "researcher", summary: "Start", message: "[task context]" })
```

### Patterns

| Pattern | Flow | Use When |
|---------|------|----------|
| **Pipeline** | A → B → C → D | Sequential dependencies (feature dev) |
| **Fan-out** | Lead → A, B, C → Lead | Independent parallel work (research) |
| **Supervisor** | Lead ↔ workers | Ongoing coordination (complex refactor) |

### Rules

- ALWAYS name agents — `name: "role"` makes them addressable
- ALWAYS include comms instructions in prompts — who to message, what to send
- Spawn ALL agents in ONE message with `run_in_background: true`
- After spawning, continue independent local work; wait only when a dependency
  genuinely blocks progress
- Do not poll repeatedly — agents message back or complete automatically
- Give every writing agent an isolated worktree and a non-overlapping file scope

## Swarm & Routing

### Config
- **Topology**: hierarchical-mesh (anti-drift)
- **Max Agents**: 15
- **Memory**: hybrid
- **HNSW**: Enabled
- **Neural**: Enabled

```bash
npx @claude-flow/cli@latest swarm init --topology hierarchical --max-agents 8 --strategy specialized
```

### Agent Routing

| Task | Agents | Topology |
|------|--------|----------|
| Bug Fix | researcher, coder, tester | hierarchical |
| Feature | architect, coder, tester, reviewer | hierarchical |
| Refactor | architect, coder, reviewer | hierarchical |
| Performance | perf-engineer, coder | hierarchical |
| Security | security-architect, auditor | hierarchical |

### When to Swarm
- **YES**: 3+ files, new features, cross-module refactoring, API changes, security, performance
- **NO**: single file edits, 1-2 line fixes, docs updates, config changes, questions

### 3-Tier Model Routing

| Tier | Handler | Use Cases |
|------|---------|-----------|
| 1 | Agent Booster (WASM) | Simple transforms — skip LLM, use Edit directly |
| 2 | Haiku | Simple tasks, low complexity |
| 3 | Sonnet/Opus | Architecture, security, complex reasoning |

## Memory & Learning

### Before Any Task
```bash
npx @claude-flow/cli@latest memory search --query "[task keywords]" --namespace patterns
npx @claude-flow/cli@latest hooks route --task "[task description]"
```

### After Success
```bash
npx @claude-flow/cli@latest memory store --namespace patterns --key "[name]" --value "[what worked]"
npx @claude-flow/cli@latest hooks post-task --task-id "[id]" --success true --store-results true
```

### MCP Tools (use `ToolSearch("keyword")` to discover)

| Category | Key Tools |
|----------|-----------|
| **Memory** | `memory_store`, `memory_search`, `memory_search_unified` |
| **Bridge** | `memory_import_claude`, `memory_bridge_status` |
| **Swarm** | `swarm_init`, `swarm_status`, `swarm_health` |
| **Agents** | `agent_spawn`, `agent_list`, `agent_status` |
| **Hooks** | `hooks_route`, `hooks_post-task`, `hooks_worker-dispatch` |
| **Security** | `aidefence_scan`, `aidefence_is_safe`, `aidefence_has_pii` |
| **Hive-Mind** | `hive-mind_init`, `hive-mind_consensus`, `hive-mind_spawn` |

### Background Workers

| Worker | When |
|--------|------|
| `audit` | After security changes |
| `optimize` | After performance work |
| `testgaps` | After adding features |
| `map` | Every 5+ file changes |
| `document` | After API changes |

```bash
npx @claude-flow/cli@latest hooks worker dispatch --trigger audit
```

## Agents

**Core**: `coder`, `reviewer`, `tester`, `planner`, `researcher`
**Architecture**: `system-architect`, `backend-dev`, `mobile-dev`
**Security**: `security-architect`, `security-auditor`
**Performance**: `performance-engineer`, `perf-analyzer`
**Coordination**: `hierarchical-coordinator`, `mesh-coordinator`, `adaptive-coordinator`
**GitHub**: `pr-manager`, `code-review-swarm`, `issue-tracker`, `release-manager`

Any string works as a custom agent type.

## Build & Test

- ALWAYS run tests after code changes
- ALWAYS verify build succeeds before committing

For this project see "Project: watchlist-availability" below (pytest, node --test, ruff, mypy).

## CLI Quick Reference

```bash
npx @claude-flow/cli@latest init --wizard           # Setup
npx @claude-flow/cli@latest swarm init --v3-mode     # Start swarm
npx @claude-flow/cli@latest memory search --query "" # Vector search
npx @claude-flow/cli@latest hooks route --task ""    # Route to agent
npx @claude-flow/cli@latest doctor --fix             # Diagnostics
npx @claude-flow/cli@latest security scan            # Security scan
npx @claude-flow/cli@latest performance benchmark    # Benchmarks
```

26 commands, 140+ subcommands. Use `--help` on any command for details.

## Setup

```bash
claude mcp add claude-flow -- npx -y ruflo@latest mcp start
npx ruflo@latest doctor --fix
```

> The background `daemon` is optional. It runs interval workers that each spawn
> a headless `claude` session, so it consumes tokens continuously. Start it only
> if you want those sweeps: `npx ruflo@latest daemon start` (self-stops after 12h
> by default; `--ttl 0` to disable, `daemon status --all` to audit running daemons).

**Agent tool** handles execution (agents, files, code, git). **MCP tools** handle coordination (swarm, memory, hooks). **CLI** is the same via Bash.

## Project: watchlist-availability

Flask app (`app.py`, `web/routes.py`, `watchlist_app/`) with SQLite, Tabler/Bootstrap 5.3 and plain ES modules in `static/js/` (no build step). Plan and progress live in `PLAN.md` (German); design reviews in `reviews/`.

### Commands

- `.venv/Scripts/python.exe -m pytest -q` -- Python tests (browser tests are deselected by default)
- `.venv/Scripts/python.exe -m pytest -q -m browser tests/browser` -- Playwright browser tests against a fake TMDB/Letterboxd
- `node --test tests/js/*.mjs` -- tests for the pure JS modules (`filtering.js`, `filters.js`, `rendering.js`)
- `.venv/Scripts/python.exe -m ruff check . && .venv/Scripts/python.exe -m ruff format --check . && .venv/Scripts/python.exe -m mypy .` -- lint, format, types
- `TEST_DATABASE_URL=postgresql://... .venv/Scripts/python.exe -m pytest -q` -- the Python tests with every Store on a fresh PostgreSQL schema (`sqlite_only` tests skip); CI job `postgres`
- Preview with real data: `.claude/launch.json` config `web-copy` (port 5001, `WATCHLIST_DATA_DIR` = a copy of the data, `WATCHLIST_DISABLE_SCHEDULER=1`)

### Gotchas

- `CRLF line endings` -- most files use CRLF; scripted edits must match `\r\n` or the replace finds nothing
- `Stale templates in the preview` -- Flask caches templates; restart the preview server after template edits, or the old HTML loads the new JS and throws
- `Asset version` -- automatic: `url_for('static', ...)` adds `?v=<content hash>` (`static_version` in `web/routes.py`), cached a year; own JS modules get no `?v=` (they import each other by bare name, a second address would load them twice) and stay `no-cache`. JS/CSS are gzipped by `compress()`. Never hand-write `v=`
- `.btn beats display:none` -- a later `.btn { display: inline-flex }` overrides `.x { display: none }`; hide buttons with a more specific selector (`.header-buttons .provider-toggle`)
- `Disabled button loses focus` -- remember `document.activeElement` before `button.disabled = true` if focus must be restored
- `Bootstrap modal and Escape` -- Escape only works after the modal has faded in; tests wait until focus is inside the dialog
- `Bootstrap modal focus` -- Bootstrap does not return focus; use `openModal(id, opener)` in `app.js`, which also finds a redrawn card's button by `data-key`
- `ruff and ruflo` -- `pyproject.toml` excludes `.claude`, `.agents`, `.claude-flow`, else ruff formats code samples in the ruflo agent docs
- `Header compact flicker` -- the sticky header slims down at scrollY > 64 and grows back under 8; one threshold made short pages oscillate (Playwright: "element is not stable")
- `Stretched card link` -- the title link (`.film-open::after`) covers the whole card; Playwright refuses clicks on a child under it, click the `article` (with `position`) or the link instead
- `Old saved scans` -- new film fields (`collection`, `watchlist_position`) are empty until the next scan refetches TMDB data
- `Grid columns grow` -- a `display: grid` column is as wide as its widest content (a wrapper around a scrolling poster row clipped the drawer); use `grid-template-columns: minmax(0, 1fr)` and test each block's right edge, not the container's width
- `Film format` -- bump `FILM_FORMAT` in `scan_run.py` when a film field is added (older saved scans are not reused); `buy` offers and `imdb_id` arrived that way
- `Local .env in tests` -- the git-ignored `.env` can set `WATCHLIST_DEV=1`; tests that depend on it unset use `monkeypatch.delenv`
- `Cards and the drawer` -- `static/js/bestway.js` is the one "best way to watch" for the card line and the drawer button; the card line shows only the logo, its words are a hover/focus/tap bubble
- `Arrow keys` -- `gridnav.js` (pure) plus roving tabindex in `app.js`; the card's title is first in the DOM, CSS `order: -1` draws the poster on top
- `Flags` -- `static/flags/*.svg` come from flag-icons (MIT); `scripts/shrink_flags.py` shrinks the big ones (rerun it after a refresh of the folder)

### Patterns

- Filters -- pure logic in `filtering.js`/`filters.js` (tested with a fake `doc`), the bar's DOM in `filterbar.js`, wiring in `app.js`; `FILTER_CONTROLS` drives chips, "Reset all" and the "Filters (n)" counter. Custom controls keep a hidden input with `data-default` and `data-text`. The ticked services live in `state.selected` (one source for grid, Tonight and details); per-option counts use `facetCounts`
- The filter bar stays one row (search, services, cost, genre, runtime, rating, Filters, sort); every new filter goes under "Filters"
- New film field -- add it in `models.Film`, `tmdb._details_from_movie`, `results.make_film` and `validation.clean_film` (backups and the client go through validation); a field `make_film` copies straight from TMDB details also goes into `models.DETAIL_FIELDS` (saved scans leave those out and read them back from `films`)
- Wording -- "service", not "provider", in the UI; one `.pill` class with tones ok/warn/danger/neutral; amber only for controls; buttons say what they do ("Clear filters", "Untick all", "Save this view"), never two controls with the same text
- Colours -- all in OKLCH in `static/css/app*.css` (six files in cascade order, linked by `partials/styles.html`; keep the order); surfaces `--bg` < `--surface`/`--panel` < `--surface-raised` (dialogs, menus, toasts); borders `--line`, `--line-card`, `--line-field`, `--line-strong` are white with alpha. No new hex values; error and status colours stay solid on purpose. All tokens (colours, spacing, radii, heights, `--shadow-raised`) live in `:root` in `app.css`; grays are tinted blue (hue 255, chroma <= .012), gold is the one accent
- Font sizes -- `--fs-small/.75rem`, `--fs-body/.875rem`, `--fs-text/1rem`, `--fs-heading/2rem`; nothing under 12px

### Decisions

- Pages: `/` is Tonight (rows from `events.js`), `/watchlist` the grid; both render `index.html` with `view`, and the watchlist controls stay in the DOM (hidden) on Tonight because `app.js` wires them at load. Old `/?<filter>` links 301 to `/watchlist`
- Header: one partial `partials/header.html` on every page (brand, country, nav, scan progress); a context processor gives it country, the running job (`scan_running`) and the last failure (`sync_failure`, from `common.sync_status`). No sync pill: `#sync-toggle` is a quiet live region shown only while a scan runs ("Scanning 3/9"); film pages drive it from `scan-flow.js`, the others from `scan-watch.js` (via `header.js`). Old data is normal: never red, never a banner; the data age is a quiet "· synced ..." under Tonight and in the watchlist count line. The phone "Filters" button lives in the page (`.phone-filters`), not in the header. Grid: one list from `filterFilms().films`; `sectionOf` says which offers a card lists ("All" when both sections match). Sort is a menu of radios with a hidden `#sort-order` (`SORTS` in `routes.py` has group and text)
- Film flags: `flags` table (`watched`, `not_now` with a server-set date 30 days ahead), `/api/flags`, part of the backup; the card's ... menu, the drawer buttons and the keys `s`/`n` call `setFlag` in `app.js`. The details are a Bootstrap modal styled as a drawer (`#film-details-modal`, right on desktop, bottom sheet on phones)
- PWA: `/sw.js` (served from the root) keeps scripts/styles network-first (modules import each other unversioned), posters/fonts stale-while-revalidate, pages and `/api/latest` network-first with a cached copy (`X-From-Cache`). Icons come from `scripts/make_icons.py`. Browser tests block service workers (`page` fixture); the worker test makes its own context
- Profiles (`docs/PLAN-multi-user.md`, M1-M5): no login; `before_request` picks the profile from `?profile=` (GET), cookie `wl_profile`, the `Cf-Access-Authenticated-User-Email` header, else the lowest id. Store, scan and scheduler methods take a required keyword `profile_id`; routes use `active_profile_id()` / `active_settings(settings)` from `web/common.py`. Ids are never reused (`profile_last_id`). The `.env` Letterboxd name belongs to profile 1 only
- Together: `/api/together?with=2,3` merges watchlists (`watchlist_app/together.py`, groups `both`/`one`); a film hidden or watched (Letterboxd `/films/`, table `watched`, refreshed daily) by any member drops out; the active profile's country counts
- Device values (saved views, chips, view mode, ...) go through `profile-storage.js` (`p<id>:<name>`, id from `<body data-profile>`); never call `localStorage` directly for them. Saved views can be copied to another profile and shared as a link from the Views menu
- Settings sub-pages: `/settings`, `/settings/data`, `/settings/matches`. The scan controls (Scan now/again, Choose CSV, greying, Cancel, the last-failure line `partials/sync-failure.html`) live on `/settings/data` (`scan-control.js`). The film pages keep the old panel's ids in a hidden `#sync` (`partials/scan-status.html`) because `scan-flow.js` keeps its state there; a failure shows only as one quiet line on Tonight (`#state-banner`, on the watchlist only when it has no films)
- "Where to watch" uses `tmdb_url + /watch?locale=XX` instead of storing TMDB's `link` field (same page, no DB/backup change)
- The services are chosen on `/settings/services` (saves on tick, `PUT /api/settings` with `subscriptions`); prices and renewal dates live on `/subscriptions` and save on blur (`costs`); `subscriptions_country` still lets the API edit another country. `costs.overview` returns paid rows sorted by films only there, a free-services block and `book` with Amazon Channels folded into their main service (`catalog_name`)
- Letterboxd CSV is sorted by its `Date` column newest first, to match the website order (assumed newest first, not verified)
- 44px touch targets only under `pointer: coarse`, so the desktop stays dense
- Database: `DATABASE_URL=postgresql://...` runs the Store on PostgreSQL (`watchlist_app/db.py`, layout from `store_schema.postgres_schema()`, version in table `schema_version`); unset it is the SQLite file as before. SQL must run on both (rules in `docs/PLAN-server-freunde.md`, "Datenbank"); move data with `scripts/sqlite_to_postgres.py` (decided 2026-12-22)

## Session Log

- 2026-11-16: [Decisions] Stages 9e-9j and most of 10 done (see PLAN.md); "Ähnliche Filme" left open because it needs extra TMDB requests per suggestion
- 2026-11-16: [Gotchas] Filter bugs found by comparing each filter's count against counts computed from `/api/latest` data; repeat this method after filter changes

- 2026-11-27: [Decisions] Multi-user plan done (M1-M5, grid in Together via `/watchlist?together=2`, `together-grid.js`); open points are listed under each stage in `docs/PLAN-multi-user.md`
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

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. When the answer is under a Markdown heading, `graphify section "<heading>"` prints that section's text, so the .md need not be opened. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.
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
