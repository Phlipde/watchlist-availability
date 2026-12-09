"""Read-only check for rows that point at nothing: run it before a layout adds foreign keys.

    python -m watchlist_app.integrity path/to/.watchlist.sqlite3

opens the database read-only and prints the orphan count of every relation (exit code 1 if any).
"""

import sqlite3
import sys

from .store_schema import OWNED_TABLES

# (name, table, the row's id, the condition that makes the row an orphan)
RELATIONS = tuple(
    (
        f"{table}.profile_id -> profiles.id",
        table,
        "profile_id",
        "NOT EXISTS (SELECT 1 FROM profiles p WHERE p.id = t.profile_id)",
    )
    for table in OWNED_TABLES
) + (
    (
        "jobs.scan_id -> scans.id",
        "jobs",
        "id",
        "t.scan_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM scans s WHERE s.id = t.scan_id)",
    ),
    # A cache: TMDB offers are saved with their film and purged with it.
    (
        "offers.tmdb_id -> films.tmdb_id",
        "offers",
        "tmdb_id",
        "NOT EXISTS (SELECT 1 FROM films f WHERE f.tmdb_id = t.tmdb_id)",
    ),
)


def orphans(db: sqlite3.Connection, examples: int = 5) -> dict[str, tuple[int, list]]:
    """{relation: (orphan count, a few example ids)}; relations of missing tables are left out."""
    tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    found = {}
    for name, table, id_column, condition in RELATIONS:
        if table not in tables or name.split("-> ")[1].split(".")[0] not in tables:
            continue  # a layout older than the relation (no profiles table before layout 2)
        count = db.execute(f"SELECT count(*) FROM {table} t WHERE {condition}").fetchone()[0]
        ids = db.execute(
            f"SELECT DISTINCT t.{id_column} FROM {table} t WHERE {condition} LIMIT ?", (examples,)
        ).fetchall()
        found[name] = (count, [row[0] for row in ids])
    return found


def main(path: str) -> int:
    db = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    try:
        found = orphans(db)
    finally:
        db.close()
    for name, (count, ids) in found.items():
        print(f"{name}: {count}" + (f" (e.g. {ids})" if count else ""))
    return 1 if any(count for count, _ in found.values()) else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
