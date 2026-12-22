"""Copy the app's SQLite database into an empty PostgreSQL database; the SQLite file is only read.

    .venv/Scripts/python.exe scripts/sqlite_to_postgres.py <sqlite file> <DATABASE_URL>

The SQLite file needs the app's current layout: open it once with this version of the app first (a copy
is fine; stop the app so the copy is complete). The target must be empty (no tables in its schema).
Layout and rows go in one transaction: after an error the target stays empty. Then start the app with
DATABASE_URL set.
"""

import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from watchlist_app.db import PostgresConnection, is_postgres  # noqa: E402
from watchlist_app.integrity import table_names  # noqa: E402
from watchlist_app.store_base import create_postgres_layout  # noqa: E402
from watchlist_app.store_schema import SCHEMA_VERSION, TABLE_ORDER  # noqa: E402

# Tables whose ids the database gives out: their counters continue after the copied ids.
IDENTITY_TABLES = ("scans", "changes", "seen_films")


def copy(sqlite_path: str, url: str) -> dict[str, int]:
    """Copy every table; returns {table: rows}. ValueError when the source or the target does not fit."""
    if not is_postgres(url):
        raise ValueError("The target must be a postgresql:// address.")
    if not Path(sqlite_path).is_file():
        raise ValueError(f"No SQLite file at {sqlite_path}.")
    source = sqlite3.connect(f"file:{Path(sqlite_path).resolve().as_posix()}?mode=ro", uri=True)
    try:
        version = source.execute("PRAGMA user_version").fetchone()[0]
        if version != SCHEMA_VERSION:
            raise ValueError(
                f"The SQLite file has layout {version}, this app {SCHEMA_VERSION}: open it with the app once."
            )
        tables = table_names(source)
        unknown = tables - set(TABLE_ORDER) - {"sqlite_sequence"}
        if unknown or set(TABLE_ORDER) - tables:
            raise ValueError(
                f"Unexpected tables in the SQLite file: {sorted(unknown or set(TABLE_ORDER) - tables)}"
            )
        # AUTOINCREMENT remembers ids of deleted rows too; a new scan must not reuse one.
        counters = dict(source.execute("SELECT name, seq FROM sqlite_sequence").fetchall())
        target = PostgresConnection(url)
        try:
            with target:
                if table_names(target):
                    raise ValueError("The target database is not empty; give an empty database or schema.")
                create_postgres_layout(target)
                counts = {}
                for table in TABLE_ORDER:  # foreign-key order: a row's parent is already there
                    cursor = source.execute(f"SELECT * FROM {table}")
                    columns = [column[0] for column in cursor.description]
                    sql = (
                        f"INSERT INTO {table} ({', '.join(columns)}) VALUES ({', '.join('?' * len(columns))})"
                    )
                    counts[table] = 0
                    while rows := cursor.fetchmany(1000):
                        target.executemany(sql, rows)
                        counts[table] += len(rows)
                for table in IDENTITY_TABLES:
                    highest = target.execute(f"SELECT coalesce(max(id), 0) FROM {table}").fetchone()[0]
                    target.execute(
                        "SELECT setval(pg_get_serial_sequence(?, 'id'), ?, false)",
                        (table, max(highest, counters.get(table, 0)) + 1),
                    )
        finally:
            target.close()
    finally:
        source.close()
    return counts


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print(__doc__)
        return 2
    try:
        counts = copy(*argv)
    except ValueError as error:
        print(f"Nothing copied: {error}")
        return 1
    for table, rows in counts.items():
        print(f"{table}: {rows}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
