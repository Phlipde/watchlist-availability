"""The connection of the Store: opening and migrating the database, locked reads and writes."""

import sqlite3
import threading
import time
from pathlib import Path

from . import db
from .integrity import orphans
from .store_schema import _MIGRATIONS, _SCHEMA, FIRST_PROFILE_SQL, SCHEMA_VERSION, postgres_schema

# Any number, the same in every process: two app processes starting at once create the layout only once.
_SCHEMA_LOCK = 7426


def _refuse_orphans(db: sqlite3.Connection, path: str) -> None:
    """Layout 7 adds foreign keys: rows that point at nothing need a person's decision, not a guess.

    Not a job's missing scan: migration 7 clears that link (layout 6 left it behind when trimming scans).
    """
    found = {
        name: count
        for name, (count, _) in orphans(db).items()
        if count and name != "jobs.scan_id -> scans.id"
    }
    if found:
        raise RuntimeError(
            f"Rows point at missing profiles, scans or films: {found}. Layout 7 was not applied; run "
            f"`python -m watchlist_app.integrity {path}` and delete or reassign them before upgrading."
        )


def create_postgres_layout(connection) -> None:
    """The current layout in an empty PostgreSQL schema with its version, in the caller's transaction."""
    connection.execute("CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)")
    for statement in postgres_schema():
        connection.execute(statement)
    connection.execute("INSERT INTO schema_version (version) VALUES (?)", (SCHEMA_VERSION,))


class StoreBase:
    """One database connection (SQLite file, or PostgreSQL for a `postgresql://` URL), used under a lock
    by all Store methods."""

    def __init__(self, path: Path | str):
        self.path = str(path)
        self.postgres = db.is_postgres(self.path)
        if not self.postgres and self.path != ":memory:":
            Path(path).parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self.offers_version = 0  # counts the saved offers, so answers built from them can be cached safely
        self.matches_cache: tuple | None = None  # (key, rows) of the status page's match check
        self._db = db.connect(self.path)
        if self.postgres:
            try:
                with self._lock, self._db:
                    self._open_postgres()
            except BaseException:
                self._db.close()
                raise
            return  # PostgreSQL always checks foreign keys
        try:
            with self._lock:
                self._open()
        except BaseException:
            self._db.rollback()  # a script that failed halfway leaves its transaction open
            self._db.close()
            raise
        # Only now: migrations rebuild tables, and a DROP TABLE with foreign keys on would cascade.
        # Set outside a transaction, on every connection (SQLite-only, see docs/PLAN-server-freunde.md).
        self._db.execute("PRAGMA foreign_keys = ON")

    def _open_postgres(self) -> None:
        """PostgreSQL starts at the current layout; its version lives in a table (no PRAGMA user_version)."""
        self._db.execute("SELECT pg_advisory_xact_lock(?)", (_SCHEMA_LOCK,))
        self._db.execute("CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)")
        version = self._db.execute("SELECT max(version) FROM schema_version").fetchone()[0]
        if version is None:
            create_postgres_layout(self._db)
            self._db.execute(FIRST_PROFILE_SQL, (time.time(),))
        elif version != SCHEMA_VERSION:
            # No PostgreSQL migrations yet: a new layout needs one here, next to the SQLite one.
            raise RuntimeError(f"The database has layout {version}; this app needs {SCHEMA_VERSION}.")

    def _open(self) -> None:
        version = self._db.execute("PRAGMA user_version").fetchone()[0]
        if version > SCHEMA_VERSION:
            raise RuntimeError(f"The database is from a newer version of the app (layout {version}).")
        if not self._db.execute("SELECT 1 FROM sqlite_master WHERE type = 'table'").fetchone():
            # An empty database gets the current layout at once, in one transaction; _SCHEMA would not fit
            # an older one.
            self._db.executescript(f"BEGIN;\n{_SCHEMA}")
            self._db.execute(FIRST_PROFILE_SQL, (time.time(),))
            self._db.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
            self._db.commit()
            return
        version = max(version, 1)  # tables without a version: the baseline layout 1
        copy_path = Path(f"{self.path}.pre-v{SCHEMA_VERSION}")
        # An existing copy is kept: a refused upgrade leaves a half-way layout that must not replace it.
        if version < SCHEMA_VERSION and self.path != ":memory:" and not copy_path.exists():
            # A migration cannot be undone: keep a copy of the old layout next to the database first.
            with sqlite3.connect(copy_path) as copy:
                self._db.backup(copy)
            copy.close()
        for step in range(version + 1, SCHEMA_VERSION + 1):
            if step == 7:
                _refuse_orphans(self._db, self.path)
            if step in _MIGRATIONS:
                self._db.executescript(_MIGRATIONS[step])
        self._db.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
        self._db.commit()

    def close(self) -> None:
        with self._lock:
            self._db.close()

    # `with self._db` commits, or rolls back on an error (PostgreSQL refuses every later statement of a
    # failed transaction); every block that writes uses it.
    def _write(self, sql: str, parameters=()) -> sqlite3.Cursor:
        with self._lock, self._db:
            return self._db.execute(sql, parameters)

    def _insert(self, sql: str, parameters=()) -> int:
        """Run an INSERT and return the id the database gave the new row (no lastrowid in PostgreSQL)."""
        with self._lock, self._db:
            return self._db.execute(f"{sql} RETURNING id", parameters).fetchone()[0]

    def _read(self, sql: str, parameters=()) -> list[tuple]:
        with self._lock, self._db:  # ends PostgreSQL's transaction; nothing to commit in SQLite
            return self._db.execute(sql, parameters).fetchall()
