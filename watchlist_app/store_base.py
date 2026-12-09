"""The connection of the Store: opening and migrating the database, locked reads and writes."""

import sqlite3
import threading
from pathlib import Path

from .integrity import orphans
from .store_schema import _MIGRATIONS, _SCHEMA, SCHEMA_VERSION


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


class StoreBase:
    """One SQLite connection, used under a lock by all Store methods."""

    def __init__(self, path: Path | str):
        if str(path) != ":memory:":
            Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.path = str(path)
        self._lock = threading.Lock()
        self.offers_version = 0  # counts the saved offers, so answers built from them can be cached safely
        self.matches_cache: tuple | None = None  # (key, rows) of the status page's match check
        self._db = sqlite3.connect(str(path), check_same_thread=False)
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

    def _open(self) -> None:
        version = self._db.execute("PRAGMA user_version").fetchone()[0]
        if version > SCHEMA_VERSION:
            raise RuntimeError(f"The database is from a newer version of the app (layout {version}).")
        if not self._db.execute("SELECT 1 FROM sqlite_master WHERE type = 'table'").fetchone():
            # An empty database gets the current layout at once, in one transaction; _SCHEMA would not fit
            # an older one.
            self._db.executescript(f"BEGIN;\n{_SCHEMA}\nPRAGMA user_version = {SCHEMA_VERSION};\nCOMMIT;")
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

    def _write(self, sql: str, parameters=()) -> sqlite3.Cursor:
        with self._lock:
            cursor = self._db.execute(sql, parameters)
            self._db.commit()
            return cursor

    def _read(self, sql: str, parameters=()) -> list[tuple]:
        with self._lock:
            return self._db.execute(sql, parameters).fetchall()
