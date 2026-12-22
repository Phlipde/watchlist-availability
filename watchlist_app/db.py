"""The two databases the Store can use: SQLite (a file, the default) and PostgreSQL (`DATABASE_URL`).

The store mixins write one SQL for both (rules in docs/PLAN-server-freunde.md, "Datenbank") and talk to
the part of sqlite3's API they always used; PostgresConnection offers that part on top of psycopg.
"""

import sqlite3


def is_postgres(target: str) -> bool:
    return target.startswith(("postgres://", "postgresql://"))


def connect(target: str):
    """A connection to a PostgreSQL URL, else to the SQLite file (or ":memory:") at `target`."""
    if is_postgres(target):
        return PostgresConnection(target)
    return sqlite3.connect(target, check_same_thread=False)


class PostgresConnection:
    """psycopg with sqlite3's manners: `?` placeholders, execute/executemany returning a cursor,
    commit/rollback, and `with connection:` committing or rolling back (it does not close)."""

    def __init__(self, url: str):
        import psycopg  # here, not at the top: SQLite installs and tests never need it

        self._psycopg = psycopg
        self._url = url
        self._conn = self._open()

    def _open(self):
        # No prepared statements: the pooled addresses of hosted databases (PgBouncer) can lose them.
        return self._psycopg.connect(self._url, prepare_threshold=None)

    @staticmethod
    def _sql(sql: str) -> str:
        # The one place `?` becomes `%s`; a literal % must be doubled for psycopg. No SQL of the store
        # has `?` or `%` inside a string literal.
        return sql.replace("%", "%%").replace("?", "%s")

    def execute(self, sql: str, parameters=()):
        try:
            return self._conn.execute(self._sql(sql), parameters)
        except self._psycopg.IntegrityError as error:
            # The store catches one error type for a broken UNIQUE or foreign key, whatever the database.
            raise sqlite3.IntegrityError(str(error)) from error

    def executemany(self, sql: str, rows):
        cursor = self._conn.cursor()
        try:
            cursor.executemany(self._sql(sql), rows)
        except self._psycopg.IntegrityError as error:
            raise sqlite3.IntegrityError(str(error)) from error
        return cursor

    def commit(self) -> None:
        self._conn.commit()

    def rollback(self) -> None:
        if not self._conn.closed:
            self._conn.rollback()

    def close(self) -> None:
        self._conn.close()

    def __enter__(self):
        if self._conn.closed:  # the server dropped it (a free database sleeps when idle): open a new one
            self._conn = self._open()
        return self

    def __exit__(self, kind, error, trace) -> None:
        if kind is None:
            self.commit()
        else:
            self.rollback()
