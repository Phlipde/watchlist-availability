"""Database layout of the Store: schema SQL, migrations, setting names and column lists."""

import sqlite3

# Time of the last match correction; a recent scan is not reused after it.
MATCHES_CHANGED_SETTING = "matches_changed_at"
# Settings the app keeps for itself; they are not part of a backup.
REGIONS_SETTING = "tmdb_regions"  # the countries TMDB has offers for, as JSON with the fetch time
# The highest profile id ever given out: ids are not reused, so an old cookie or device value
# never opens a new person's profile.
LAST_PROFILE_SETTING = "profile_last_id"
# A profile's secret for its feed addresses (calendar, RSS, tile, sensors): those apps cannot sign in.
FEED_TOKEN_SETTING = "feed_token"
# When the profile last opened the app; with WATCHLIST_SCAN_ACTIVE_DAYS only recent ones are scanned.
LAST_SEEN_SETTING = "last_seen"
INTERNAL_SETTINGS = frozenset(
    {
        MATCHES_CHANGED_SETTING,
        "notify_token",
        "notify_state",
        REGIONS_SETTING,
        LAST_PROFILE_SETTING,
        FEED_TOKEN_SETTING,
        LAST_SEEN_SETTING,
    }
)
# Settings of one person, kept in profile_settings; every other key stays global in settings.
PROFILE_SETTING_KEYS = frozenset(
    {
        "letterboxd_username",
        "country",
        "weekly_hours",
        "tonight_end",
        "notify_kind",
        "notify_url",
        "notify_token",
        "notify_events",
        "notify_state",
        "together_visible",  # "1": friends may merge this profile's list in Together (plan F5)
        "language",  # en/de/pl; empty: the browser's Accept-Language decides (docs/PLAN-sprachen.md)
    }
)
PROFILE_SETTING_PREFIXES = ("subscriptions:", "subscription_costs:")


def is_profile_setting(key: str) -> bool:
    return key in PROFILE_SETTING_KEYS or key.startswith(PROFILE_SETTING_PREFIXES)


# The same test in SQL, for the migration (substr, not LIKE: `_` would be a wildcard).
_PROFILE_KEYS_SQL = (
    "key IN ({}) OR substr(key, 1, 14) = 'subscriptions:' OR substr(key, 1, 19) = 'subscription_costs:'"
).format(", ".join(f"'{key}'" for key in sorted(PROFILE_SETTING_KEYS)))
# Fields that identify a stored change, used to skip duplicates when restoring a backup.
CHANGE_IDENTITY = ("created", "country", "film_key", "provider", "change")

JOB_FIELDS = (
    "id", "profile_id", "status", "trigger", "country", "source_name", "phase", "message",
    "completed", "total", "available", "unavailable", "failed", "tmdb_requests", "reused", "started_at",
    "heartbeat_at", "finished_at", "scan_id",
)  # fmt: skip

# Every table with rows owned by one profile; deleting the profile empties them for it.
OWNED_TABLES = (
    "favorites",
    "watchlist_items",
    "seen_films",
    "flags",
    "service_history",
    "scans",
    "changes",
    "jobs",
    "profile_settings",
    "watched",
    "votes",
)

# seen_films as layout 6 made it (migration 6); layout 7 adds its foreign key in _LINKED_TABLES.
_SEEN_TABLE = """
CREATE TABLE IF NOT EXISTS seen_films (
    id INTEGER PRIMARY KEY,
    profile_id INTEGER NOT NULL,
    tmdb_id INTEGER NOT NULL,
    title VARCHAR(300) NOT NULL,
    year INTEGER,
    poster_path VARCHAR(100),
    runtime INTEGER,
    seen_on VARCHAR(10),
    rating REAL,
    note VARCHAR(1000) NOT NULL DEFAULT '',
    source VARCHAR(20) NOT NULL DEFAULT 'app',
    added_at REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS seen_by_film ON seen_films (profile_id, tmdb_id);
CREATE INDEX IF NOT EXISTS seen_by_day ON seen_films (profile_id, seen_on);
"""

# Tables that point at nothing: shared film data, global settings and the profiles themselves.
_BASE_TABLES = """
CREATE TABLE IF NOT EXISTS film_ids (
    film_key TEXT PRIMARY KEY,
    tmdb_id INTEGER,
    source TEXT,
    checked_at REAL,
    title TEXT,
    year INTEGER,
    last_seen REAL,
    lb_rating REAL,
    lb_checked_at REAL
);
CREATE TABLE IF NOT EXISTS films (
    tmdb_id INTEGER PRIMARY KEY,
    poster_path TEXT,
    details TEXT NOT NULL DEFAULT '{}',
    fetched_at REAL
);
CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
);
CREATE TABLE IF NOT EXISTS provider_catalog (
    country TEXT NOT NULL,
    tmdb_name TEXT NOT NULL,
    logo_path TEXT,
    priority INTEGER,
    fetched_at REAL NOT NULL,
    PRIMARY KEY (country, tmdb_name)
);
CREATE TABLE IF NOT EXISTS profiles (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    email TEXT,
    created REAL NOT NULL,
    watched_fetched_at REAL
);
"""
# A new database starts with one unnamed profile (store_base, with the time as parameter).
FIRST_PROFILE_SQL = "INSERT INTO profiles (id, name, created) VALUES (1, 'Me', ?)"

# Tables with a foreign key (layout 7). profile_id has no default: a write that forgets it fails.
# Deleting a profile (ProfileStore.delete_profile empties every owned table first):
# - RESTRICT where the person made the rows by hand (favorites, flags, watchlist_items, seen_films,
#   profile_settings): a stray DELETE of a profile fails instead of wiping a diary or a watchlist.
# - CASCADE where the rows are history or caches the next scan or sync builds again (scans, changes,
#   jobs, service_history, watched).
# Other relations: offers go with their film (CASCADE, a TMDB cache); a job keeps its history when its
# scan is trimmed or purged (scan_id SET NULL). No foreign key on purpose: film_ids.tmdb_id,
# watchlist_items/seen_films.tmdb_id (they outlive purged film data) and the free-form film keys of
# favorites, flags, changes and watched.
_LINKED_TABLES = """
CREATE TABLE IF NOT EXISTS offers (
    tmdb_id INTEGER NOT NULL,
    country TEXT NOT NULL,
    providers TEXT NOT NULL,
    PRIMARY KEY (tmdb_id, country),
    FOREIGN KEY (tmdb_id) REFERENCES films (tmdb_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS scans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created REAL NOT NULL,
    country TEXT NOT NULL,
    source_name TEXT NOT NULL DEFAULT '',
    watchlist_key TEXT,
    results TEXT NOT NULL,
    unavailable TEXT NOT NULL,
    stats TEXT NOT NULL DEFAULT '{}',
    profile_id INTEGER NOT NULL,
    FOREIGN KEY (profile_id) REFERENCES profiles (id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS changes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created REAL NOT NULL,
    country TEXT NOT NULL,
    film_key TEXT NOT NULL,
    title TEXT NOT NULL,
    year INTEGER,
    provider TEXT NOT NULL,
    change TEXT NOT NULL,
    profile_id INTEGER NOT NULL,
    FOREIGN KEY (profile_id) REFERENCES profiles (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS changes_by_country ON changes (country, created);
CREATE INDEX IF NOT EXISTS changes_by_owner ON changes (profile_id, country, created);
CREATE INDEX IF NOT EXISTS scans_by_owner ON scans (profile_id, country, created);
CREATE TABLE IF NOT EXISTS favorites (
    profile_id INTEGER NOT NULL,
    movie_key TEXT NOT NULL,
    title TEXT NOT NULL,
    year INTEGER,
    poster_path TEXT,
    tmdb_url TEXT,
    trailer_url TEXT,
    rating REAL,
    status TEXT NOT NULL DEFAULT 'plan',
    notes TEXT NOT NULL DEFAULT '',
    added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (profile_id, movie_key),
    FOREIGN KEY (profile_id) REFERENCES profiles (id) ON DELETE RESTRICT
);
CREATE TABLE IF NOT EXISTS service_history (
    profile_id INTEGER NOT NULL,
    country TEXT NOT NULL,
    day TEXT NOT NULL,
    service TEXT NOT NULL,
    films INTEGER NOT NULL,
    only_here INTEGER NOT NULL,
    PRIMARY KEY (profile_id, country, day, service),
    FOREIGN KEY (profile_id) REFERENCES profiles (id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS flags (
    profile_id INTEGER NOT NULL,
    movie_key TEXT NOT NULL,
    flag TEXT NOT NULL,
    until REAL,
    PRIMARY KEY (profile_id, movie_key),
    FOREIGN KEY (profile_id) REFERENCES profiles (id) ON DELETE RESTRICT
);
CREATE TABLE IF NOT EXISTS jobs (
    id TEXT PRIMARY KEY,
    status TEXT NOT NULL,
    trigger TEXT NOT NULL DEFAULT 'manual',
    country TEXT NOT NULL,
    source_name TEXT,
    phase TEXT,
    message TEXT,
    completed INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL DEFAULT 0,
    available INTEGER NOT NULL DEFAULT 0,
    unavailable INTEGER NOT NULL DEFAULT 0,
    failed TEXT NOT NULL DEFAULT '[]',
    tmdb_requests INTEGER NOT NULL DEFAULT 0,
    reused INTEGER NOT NULL DEFAULT 0,
    started_at REAL NOT NULL,
    heartbeat_at REAL,
    finished_at REAL,
    scan_id INTEGER,
    profile_id INTEGER NOT NULL,
    FOREIGN KEY (scan_id) REFERENCES scans (id) ON DELETE SET NULL,
    FOREIGN KEY (profile_id) REFERENCES profiles (id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS profile_settings (
    profile_id INTEGER NOT NULL,
    key TEXT NOT NULL,
    value TEXT,
    PRIMARY KEY (profile_id, key),
    FOREIGN KEY (profile_id) REFERENCES profiles (id) ON DELETE RESTRICT
);
CREATE TABLE IF NOT EXISTS watched (
    profile_id INTEGER NOT NULL,
    film_key TEXT NOT NULL,
    PRIMARY KEY (profile_id, film_key),
    FOREIGN KEY (profile_id) REFERENCES profiles (id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS watchlist_items (
    profile_id INTEGER NOT NULL,
    tmdb_id INTEGER NOT NULL,
    title VARCHAR(300) NOT NULL,
    year INTEGER,
    added_at REAL NOT NULL,
    PRIMARY KEY (profile_id, tmdb_id),
    FOREIGN KEY (profile_id) REFERENCES profiles (id) ON DELETE RESTRICT
);
""" + _SEEN_TABLE.replace(
    "    added_at REAL NOT NULL\n);",
    "    added_at REAL NOT NULL,\n"
    "    FOREIGN KEY (profile_id) REFERENCES profiles (id) ON DELETE RESTRICT\n);",
)
LINKED_TABLE_NAMES = (
    "offers",
    "scans",
    "changes",
    "favorites",
    "service_history",
    "flags",
    "jobs",
    "profile_settings",
    "watched",
    "watchlist_items",
    "seen_films",
)

# Layout 8: "Vote with someone" (store_votes.py). Transient, never in a backup: a row lives 24 hours.
# `token` is the link's secret, `a_key`/`b_key` the voters' secrets (cookies); `films` and `choices` are
# JSON. CASCADE: a vote is a short-lived cache of the profile's films, not a hand-made record.
_VOTE_TABLE = """
CREATE TABLE IF NOT EXISTS votes (
    token VARCHAR(64) NOT NULL PRIMARY KEY,
    profile_id INTEGER NOT NULL,
    created_at REAL NOT NULL,
    expires_at REAL NOT NULL,
    films TEXT NOT NULL,
    choices TEXT NOT NULL,
    a_key VARCHAR(64) NOT NULL,
    b_key VARCHAR(64),
    FOREIGN KEY (profile_id) REFERENCES profiles (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS votes_by_expiry ON votes (expires_at);
"""

_SCHEMA = _BASE_TABLES + _LINKED_TABLES + _VOTE_TABLE
# Every table in foreign-key order (a table after the ones it points at), for copying them.
TABLE_ORDER = ("film_ids", "films", "settings", "provider_catalog", "profiles", *LINKED_TABLE_NAMES, "votes")


def postgres_schema() -> list[str]:
    """The current layout (_SCHEMA) as PostgreSQL statements, one each.

    PostgreSQL starts at SCHEMA_VERSION; the migrations above stay SQLite-only. REAL is 4 bytes there,
    too small for times in seconds; ids SQLite gives out itself become identity columns.
    """
    sql = (
        _SCHEMA.replace(
            "INTEGER PRIMARY KEY AUTOINCREMENT", "INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY"
        )
        .replace(  # seen_films: a rowid alias in SQLite (profiles.id is given out by the code)
            "id INTEGER PRIMARY KEY,\n    profile_id",
            "id INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,\n    profile_id",
        )
        .replace(" REAL", " DOUBLE PRECISION")
        .replace(" DEFAULT CURRENT_TIMESTAMP", "")  # add_favorite always sets added_at
    )
    return [statement.strip() for statement in sql.split(";") if statement.strip()]


def _relink_sql() -> str:
    """Migration 7: rebuild the tables of _LINKED_TABLES with their foreign keys, every row kept.

    The old tables are renamed first, so _LINKED_TABLES can create the new ones under their names. That is
    safe only because layout 6 has no foreign keys (a rename rewrites the references to a table); a later
    rebuild must create `x_new`, copy, drop `x` and rename `x_new` instead. Runs with foreign keys off.
    """
    memory = sqlite3.connect(":memory:")
    memory.executescript(_SCHEMA)
    columns = {
        table: ", ".join(row[1] for row in memory.execute(f"PRAGMA table_info({table})"))
        for table in LINKED_TABLE_NAMES
    }
    memory.close()
    lines = [f"ALTER TABLE {table} RENAME TO {table}_v6;" for table in LINKED_TABLE_NAMES]
    # Indexes move with a renamed table and would go with it; the new tables create them again.
    for index in ("changes_by_country", "changes_by_owner", "scans_by_owner", "seen_by_film", "seen_by_day"):
        lines.append(f"DROP INDEX IF EXISTS {index};")
    lines.append(_LINKED_TABLES)
    # Layout 6 trimmed and purged scans without touching their jobs: apply the new SET NULL rule to them.
    lines.append("UPDATE jobs_v6 SET scan_id = NULL WHERE scan_id NOT IN (SELECT id FROM scans_v6);")
    for table, names in columns.items():
        lines.append(f"INSERT INTO {table} ({names}) SELECT {names} FROM {table}_v6;")
    # Keep the AUTOINCREMENT counters: a new scan must not get the id of a trimmed one.
    for table in ("scans", "changes"):
        lines.append(f"DELETE FROM sqlite_sequence WHERE name = '{table}';")
        lines.append(f"UPDATE sqlite_sequence SET name = '{table}' WHERE name = '{table}_v6';")
    lines += [f"DROP TABLE {table}_v6;" for table in LINKED_TABLE_NAMES]
    return "BEGIN;\n" + "\n".join(lines) + "\nPRAGMA user_version = 7;\nCOMMIT;\n"


# The old "seen" marks (flags, no date) become seen films; titles and posters from the stored film data.
# Migration 6 only (SQLite: GLOB, julianday); a backup made before it goes through MarkStore.adopt_seen_flags.
ADOPT_SEEN_FLAGS_SQL = """
INSERT INTO seen_films (profile_id, tmdb_id, title, year, poster_path, source, added_at)
SELECT f.profile_id, CAST(f.movie_key AS INTEGER),
    COALESCE(
        (SELECT i.title FROM film_ids i WHERE i.tmdb_id = CAST(f.movie_key AS INTEGER) LIMIT 1), f.movie_key
    ),
    (SELECT i.year FROM film_ids i WHERE i.tmdb_id = CAST(f.movie_key AS INTEGER) LIMIT 1),
    (SELECT m.poster_path FROM films m WHERE m.tmdb_id = CAST(f.movie_key AS INTEGER)),
    'app', (julianday('now') - 2440587.5) * 86400.0
FROM flags f
WHERE f.flag = 'seen' AND f.movie_key NOT GLOB '*[^0-9]*' AND f.movie_key != ''
    AND NOT EXISTS (SELECT 1 FROM seen_films s
        WHERE s.profile_id = f.profile_id AND s.tmdb_id = CAST(f.movie_key AS INTEGER));
-- A mark without a TMDB id cannot become a seen film; nothing reads "seen" flags any more.
DELETE FROM flags WHERE flag = 'seen';
"""

# The database layout is versioned with SQLite's `user_version`. Version 1 is the baseline of 2026-11-22 (the
# production database already had it); layouts before it are not migrated. _SCHEMA above is the current layout
# and only runs on an empty database (in one transaction); an older one goes through the migrations.
# A later change: put the SQL from version N-1 to N into _MIGRATIONS[N] (in BEGIN; ... COMMIT; with its
# user_version, so a crash leaves the old layout), raise SCHEMA_VERSION to N and change _SCHEMA the same way.
# PostgreSQL keeps the version in table schema_version and has no migrations yet: add one in store_base.
SCHEMA_VERSION = 8
_MIGRATIONS: dict[int, str] = {
    # 2: profiles; favorites, flags and service_history get profile_id in their key, scans, changes and jobs
    # an owner column. Everything that exists belongs to profile 1.
    2: """
BEGIN;
CREATE TABLE profiles (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    email TEXT,
    created REAL NOT NULL
);
INSERT INTO profiles (id, name, created) VALUES (
    1,
    COALESCE(NULLIF((SELECT trim(value) FROM settings WHERE key = 'letterboxd_username'), ''), 'Me'),
    (julianday('now') - 2440587.5) * 86400.0
);
CREATE TABLE favorites_new (
    profile_id INTEGER NOT NULL DEFAULT 1,
    movie_key TEXT NOT NULL,
    title TEXT NOT NULL,
    year INTEGER,
    poster_path TEXT,
    tmdb_url TEXT,
    trailer_url TEXT,
    rating REAL,
    status TEXT NOT NULL DEFAULT 'plan',
    notes TEXT NOT NULL DEFAULT '',
    added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (profile_id, movie_key)
);
INSERT INTO favorites_new (
    profile_id, movie_key, title, year, poster_path, tmdb_url, trailer_url, rating, status, notes, added_at
)
SELECT 1, movie_key, title, year, poster_path, tmdb_url, trailer_url, rating, status, notes, added_at
FROM favorites;
DROP TABLE favorites;
ALTER TABLE favorites_new RENAME TO favorites;
CREATE TABLE service_history_new (
    profile_id INTEGER NOT NULL DEFAULT 1,
    country TEXT NOT NULL,
    day TEXT NOT NULL,
    service TEXT NOT NULL,
    films INTEGER NOT NULL,
    only_here INTEGER NOT NULL,
    PRIMARY KEY (profile_id, country, day, service)
);
INSERT INTO service_history_new (profile_id, country, day, service, films, only_here)
SELECT 1, country, day, service, films, only_here FROM service_history;
DROP TABLE service_history;
ALTER TABLE service_history_new RENAME TO service_history;
CREATE TABLE flags_new (
    profile_id INTEGER NOT NULL DEFAULT 1,
    movie_key TEXT NOT NULL,
    flag TEXT NOT NULL,
    until REAL,
    PRIMARY KEY (profile_id, movie_key)
);
INSERT INTO flags_new (profile_id, movie_key, flag, until) SELECT 1, movie_key, flag, until FROM flags;
DROP TABLE flags;
ALTER TABLE flags_new RENAME TO flags;
ALTER TABLE scans ADD COLUMN profile_id INTEGER NOT NULL DEFAULT 1;
ALTER TABLE changes ADD COLUMN profile_id INTEGER NOT NULL DEFAULT 1;
ALTER TABLE jobs ADD COLUMN profile_id INTEGER NOT NULL DEFAULT 1;
CREATE INDEX changes_by_owner ON changes (profile_id, country, created);
CREATE INDEX scans_by_owner ON scans (profile_id, country, created);
PRAGMA user_version = 2;
COMMIT;
""",
    # 3: the settings of one person move from settings to profile_settings, owned by profile 1. Version 2
    # has already named profile 1 after the stored letterboxd_username.
    3: f"""
BEGIN;
CREATE TABLE profile_settings (
    profile_id INTEGER NOT NULL,
    key TEXT NOT NULL,
    value TEXT,
    PRIMARY KEY (profile_id, key)
);
INSERT INTO profile_settings (profile_id, key, value)
SELECT 1, key, value FROM settings WHERE {_PROFILE_KEYS_SQL};
DELETE FROM settings WHERE {_PROFILE_KEYS_SQL};
PRAGMA user_version = 3;
COMMIT;
""",
    # 4: the films each profile has watched on Letterboxd (`lb:{slug}`), a cache that is not backed up,
    # and when it was loaded.
    4: """
BEGIN;
ALTER TABLE profiles ADD COLUMN watched_fetched_at REAL;
CREATE TABLE watched (
    profile_id INTEGER NOT NULL,
    film_key TEXT NOT NULL,
    PRIMARY KEY (profile_id, film_key)
);
PRAGMA user_version = 4;
COMMIT;
""",
    # 5: films a profile put on its watchlist in the app, next to (or instead of) Letterboxd.
    5: """
BEGIN;
CREATE TABLE IF NOT EXISTS watchlist_items (
    profile_id INTEGER NOT NULL,
    tmdb_id INTEGER NOT NULL,
    title VARCHAR(300) NOT NULL,
    year INTEGER,
    added_at REAL NOT NULL,
    PRIMARY KEY (profile_id, tmdb_id)
);
PRAGMA user_version = 5;
COMMIT;
""",
    # 6: the films a profile has seen, with date, stars and note; the old "seen" marks move there.
    6: "BEGIN;" + _SEEN_TABLE + ADOPT_SEEN_FLAGS_SQL + "PRAGMA user_version = 6;\nCOMMIT;\n",
    # 7: foreign keys (rules at _LINKED_TABLES), no default profile; store_base refuses orphans first.
    7: _relink_sql(),
    # 8: votes of "Vote with someone" (a new table only, nothing moves).
    8: "BEGIN;" + _VOTE_TABLE + "PRAGMA user_version = 8;\nCOMMIT;\n",
}

SEEN_FIELDS = (
    "id", "tmdb_id", "title", "year", "poster_path", "runtime",
    "seen_on", "rating", "note", "source", "added_at",
)  # fmt: skip

MATCH_FIELDS = ("film_key", "title", "year", "tmdb_id", "source", "checked_at", "last_seen")

FAVORITE_FIELDS = (
    "key", "title", "year", "poster_path", "tmdb_url", "trailer_url", "rating", "status", "notes", "added_at",
)  # fmt: skip
