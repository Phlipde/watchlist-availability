"""Layout 7: foreign keys with a deliberate delete rule per relation, no default profile, the migration from
layout 6 that keeps every row, and the read-only orphan check that guards it."""

import sqlite3

import pytest

from tests.test_store_migration import _dump, _v1_database
from watchlist_app import integrity, store_base
from watchlist_app import store as store_module
from watchlist_app.store import SCHEMA_VERSION, Store
from watchlist_app.store_schema import LINKED_TABLE_NAMES, OWNED_TABLES

# SQLite's layout history, files and messages; PostgreSQL starts at the current layout.
pytestmark = pytest.mark.sqlite_only

# Rows of a layout-6 database with two people, one of every kind.
V6_ROWS = {
    "profiles": [
        "INSERT INTO profiles (id, name, created) VALUES (2, 'Ben', 5.0)",
    ],
    "film_ids": [
        "INSERT INTO film_ids (film_key, tmdb_id, source, title, year) "
        "VALUES ('lb:up', 14160, 'search', 'Up', 2009)"
    ],
    "films": [
        "INSERT INTO films (tmdb_id, poster_path, details, fetched_at) VALUES (949, '/heat.jpg', '{}', 10.0)",
        "INSERT INTO films (tmdb_id, poster_path, details, fetched_at) VALUES (14160, NULL, '{}', 10.0)",
    ],
    "offers": [
        "INSERT INTO offers VALUES (949, 'DE', '{\"flatrate\": []}')",
        "INSERT INTO offers VALUES (949, 'FR', '{}')",
        "INSERT INTO offers VALUES (14160, 'DE', '{}')",
    ],
    "provider_catalog": ["INSERT INTO provider_catalog VALUES ('DE', 'Netflix', '/n.png', 1, 10.0)"],
    "scans": [
        "INSERT INTO scans (id, created, country, source_name, watchlist_key, results, unavailable, stats, "
        "profile_id) VALUES (40, 200.0, 'DE', 'ben', 'k2', '[]', '[]', '{}', 2)",
    ],
    "changes": [
        "INSERT INTO changes (created, country, film_key, title, year, provider, change, profile_id) "
        "VALUES (200.0, 'DE', 'lb:up', 'Up', 2009, 'Netflix', 'added', 2)",
    ],
    "jobs": [
        "INSERT INTO jobs (id, status, country, started_at, scan_id, profile_id) "
        "VALUES ('ben1', 'complete', 'DE', 200.0, 40, 2)",
        "INSERT INTO jobs (id, status, country, started_at, scan_id, profile_id) "
        "VALUES ('ben0', 'error', 'DE', 100.0, NULL, 2)",
    ],
    "favorites": ["INSERT INTO favorites (profile_id, movie_key, title) VALUES (2, 'lb:up', 'Up')"],
    "service_history": ["INSERT INTO service_history VALUES (2, 'DE', '2026-12-01', 'Netflix', 9, 2)"],
    "flags": ["INSERT INTO flags VALUES (2, 'lb:up', 'not_now', 9e9)"],
    "profile_settings": ["INSERT INTO profile_settings VALUES (2, 'country', 'FR')"],
    "watched": ["INSERT INTO watched VALUES (2, 'lb:up')"],
    "watchlist_items": ["INSERT INTO watchlist_items VALUES (2, 949, 'Heat', 1995, 50.0)"],
    "seen_films": [
        "INSERT INTO seen_films (profile_id, tmdb_id, title, seen_on, rating, note, added_at) "
        "VALUES (2, 14160, 'Up', '2026-11-30', 4.5, 'cried', 60.0)",
    ],
}


def _v6_database(path, monkeypatch, extra=()):
    """A layout-6 database (made through the real migrations) with rows in every table."""
    _v1_database(path)  # profile 1 with favorites, flags, a scan, a change, a job and settings
    with monkeypatch.context() as patch:
        patch.setattr(store_base, "SCHEMA_VERSION", 6)
        Store(path).close()
    connection = sqlite3.connect(path)
    for statements in V6_ROWS.values():
        for sql in statements:
            connection.execute(sql)
    for sql in extra:
        connection.execute(sql)
    connection.execute("UPDATE sqlite_sequence SET seq = 90 WHERE name = 'scans'")  # trimmed scans had ids
    connection.commit()
    assert connection.execute("PRAGMA user_version").fetchone()[0] == 6
    connection.close()


def _linked_layout(path):
    connection = sqlite3.connect(path)
    marks = ", ".join("?" * len(LINKED_TABLE_NAMES))
    rows = connection.execute(
        f"SELECT type, name, tbl_name, sql FROM sqlite_master WHERE tbl_name IN ({marks}) ORDER BY 1, 2",
        LINKED_TABLE_NAMES,
    ).fetchall()
    connection.close()
    return [(kind, name, table, " ".join((sql or "").split())) for kind, name, table, sql in rows]


class TestMigrationTo7:
    def test_every_row_is_kept_and_the_layout_matches_a_new_database(self, tmp_path, monkeypatch):
        path = tmp_path / "old.sqlite3"
        _v6_database(path, monkeypatch)
        before = _dump(path)
        assert all(before[table] for table in before if table != "sqlite_sequence"), "a table without rows"
        store = Store(path)
        assert store._read("PRAGMA user_version") == [(SCHEMA_VERSION,)] == [(8,)]
        assert store._read("PRAGMA foreign_keys") == [(1,)]
        assert store._read("PRAGMA foreign_key_check") == []
        assert store._read("PRAGMA integrity_check") == [("ok",)]
        store.close()
        after = {table: rows for table, rows in _dump(path).items() if table != "votes"}  # layout 8, empty
        assert after == before  # every row, and the AUTOINCREMENT counters
        Store(tmp_path / "new.sqlite3").close()
        assert _linked_layout(path) == _linked_layout(tmp_path / "new.sqlite3")
        copy = sqlite3.connect(tmp_path / f"old.sqlite3.pre-v{SCHEMA_VERSION}")
        assert copy.execute("PRAGMA user_version").fetchone()[0] == 6
        copy.close()

    def test_a_new_scan_does_not_reuse_the_id_of_a_trimmed_one(self, tmp_path, monkeypatch):
        path = tmp_path / "old.sqlite3"
        _v6_database(path, monkeypatch)
        store = Store(path)
        assert store.save_scan("DE", "me", "k", [], [], {}, profile_id=1) == 91

    def test_a_job_of_a_trimmed_scan_is_kept_without_its_scan(self, tmp_path, monkeypatch):
        path = tmp_path / "old.sqlite3"
        dangling = "UPDATE jobs SET scan_id = 39 WHERE id = 'ben0'"  # layout 6 trimmed scan 39
        _v6_database(path, monkeypatch, extra=[dangling])
        store = Store(path)
        assert store.get_job("ben0")["scan_id"] is None
        assert store.get_job("ben1")["scan_id"] == 40
        assert store._read("SELECT count(*) FROM jobs") == [(3,)]

    def test_orphans_stop_the_migration_and_change_nothing(self, tmp_path, monkeypatch):
        path = tmp_path / "old.sqlite3"
        orphan = "INSERT INTO favorites (profile_id, movie_key, title) VALUES (7, 'lb:x', 'X')"
        _v6_database(path, monkeypatch, extra=[orphan])
        before = _dump(path)
        older_copy = tmp_path / "old.sqlite3.pre-v7"  # e.g. layout 4, kept from the first refused start
        older_copy.write_bytes(b"layout 4")
        with pytest.raises(RuntimeError, match=r"favorites\.profile_id -> profiles\.id': 1"):
            Store(path)
        assert _dump(path) == before
        assert older_copy.read_bytes() == b"layout 4"  # not replaced by the half-way layout 6
        connection = sqlite3.connect(path)
        assert connection.execute("PRAGMA user_version").fetchone()[0] == 6
        connection.close()
        assert integrity.main(str(path)) == 1

    def test_a_failing_migration_leaves_layout_6(self, tmp_path, monkeypatch):
        path = tmp_path / "old.sqlite3"
        _v6_database(path, monkeypatch)
        before = _dump(path)
        broken = store_base._MIGRATIONS[7].replace("PRAGMA user_version = 7;", "SELECT * FROM missing;")
        monkeypatch.setitem(store_base._MIGRATIONS, 7, broken)
        with pytest.raises(sqlite3.OperationalError, match="missing"):
            Store(path)
        assert _dump(path) == before


def test_the_orphan_check_counts_and_names_examples(tmp_path):
    path = tmp_path / "data.sqlite3"
    Store(path).close()
    assert integrity.main(str(path)) == 0
    connection = sqlite3.connect(path)  # foreign keys are off on a plain connection
    connection.execute(
        "INSERT INTO jobs (id, status, country, started_at, scan_id, profile_id) VALUES "
        "('j', 'complete', 'DE', 1.0, 5, 1)"
    )
    connection.commit()
    found = integrity.orphans(connection)
    connection.close()
    assert found["jobs.scan_id -> scans.id"] == (1, ["j"])
    assert sum(count for count, _ in found.values()) == 1


def test_the_orphan_check_skips_relations_older_than_the_layout(tmp_path):
    path = tmp_path / "layout1.sqlite3"
    connection = sqlite3.connect(path)  # layout 1: favorites without profiles
    connection.execute("CREATE TABLE favorites (movie_key TEXT, profile_id INTEGER)")
    connection.close()
    assert integrity.main(str(path)) == 0


def test_a_new_database_is_layout_8_with_foreign_keys_on(tmp_path):
    store = Store(tmp_path / "new.sqlite3")
    assert store._read("PRAGMA user_version") == [(8,)]
    assert store._read("PRAGMA foreign_keys") == [(1,)]


def test_a_new_database_is_made_in_one_transaction(tmp_path, monkeypatch):
    path = tmp_path / "new.sqlite3"
    monkeypatch.setattr(store_base, "_SCHEMA", store_base._SCHEMA + "\nCREATE TABLE broken (;")
    with pytest.raises(sqlite3.OperationalError):
        Store(path)
    connection = sqlite3.connect(path)
    assert connection.execute("SELECT name FROM sqlite_master").fetchall() == []
    assert connection.execute("PRAGMA user_version").fetchone()[0] == 0
    connection.close()


@pytest.fixture
def store():
    database = Store(":memory:")
    database.add_profile("Ben")  # id 2
    yield database
    database.close()


def _fill_ben(store) -> None:
    store.add_favorite({"key": "lb:up", "title": "Up"}, profile_id=2)
    store.set_flag("lb:up", "not_now", 9e9, profile_id=2)
    store.add_watchlist_item(949, "Heat", 1995, profile_id=2)
    store._write("INSERT INTO seen_films (profile_id, tmdb_id, title, added_at) VALUES (2, 949, 'Heat', 1.0)")
    store.set_profile_setting("country", "FR", profile_id=2)
    scan = store.save_scan("DE", "ben", "k", [], [], {}, profile_id=2)
    store.add_changes(
        "DE",
        [{"film_key": "lb:up", "title": "Up", "year": 2009, "provider": "N", "change": "added"}],
        profile_id=2,
    )
    store.record_service_counts("DE", "2026-12-01", {"Netflix": (1, 0)}, profile_id=2)
    store.create_job("ben", "DE", "manual", 1.0, profile_id=2)
    store.update_job("ben", scan_id=scan)
    store.replace_watched(["lb:up"], profile_id=2)
    store.create_vote([{"tmdb_id": 949, "title": "Heat"}], 1.0, profile_id=2)


RESTRICTED = ("favorites", "flags", "watchlist_items", "seen_films", "profile_settings")
CASCADED = ("scans", "changes", "jobs", "service_history", "watched", "votes")


def test_every_owned_table_has_a_rule():
    assert sorted(RESTRICTED + CASCADED) == sorted(OWNED_TABLES)


@pytest.mark.parametrize("table", RESTRICTED)
def test_a_profile_with_hand_made_rows_cannot_be_deleted_by_sql(store, table):
    _fill_ben(store)
    for other in RESTRICTED:
        if other != table:
            store._write(f"DELETE FROM {other} WHERE profile_id = 2")
    with pytest.raises(sqlite3.IntegrityError, match="FOREIGN KEY"):
        store._write("DELETE FROM profiles WHERE id = 2")
    assert store._read(f"SELECT count(*) FROM {table} WHERE profile_id = 2") == [(1,)]


def test_history_and_caches_go_with_the_profile(store):
    _fill_ben(store)
    for table in RESTRICTED:
        store._write(f"DELETE FROM {table} WHERE profile_id = 2")
    store._write("DELETE FROM profiles WHERE id = 2")
    for table in CASCADED:
        assert store._read(f"SELECT count(*) FROM {table} WHERE profile_id = 2") == [(0,)], table


def test_delete_profile_still_removes_everything(store):
    _fill_ben(store)
    assert store.delete_profile(2)
    for table in RESTRICTED + CASCADED:
        assert store._read(f"SELECT count(*) FROM {table}") == [(0,)], table


@pytest.mark.parametrize(
    "sql",
    [
        "INSERT INTO scans (created, country, results, unavailable) VALUES (1, 'DE', '[]', '[]')",
        "INSERT INTO changes (created, country, film_key, title, provider, change) "
        "VALUES (1, 'DE', 'k', 't', 'p', 'added')",
        "INSERT INTO favorites (movie_key, title) VALUES ('k', 't')",
        "INSERT INTO service_history (country, day, service, films, only_here) VALUES ('DE', 'd', 's', 1, 0)",
        "INSERT INTO flags (movie_key, flag) VALUES ('k', 'not_now')",
        "INSERT INTO jobs (id, status, country, started_at) VALUES ('j', 'running', 'DE', 1)",
    ],
)
def test_a_write_without_a_profile_fails(store, sql):
    with pytest.raises(sqlite3.IntegrityError, match="NOT NULL constraint failed: .*profile_id"):
        store._write(sql)


def test_a_write_for_an_unknown_profile_fails(store):
    with pytest.raises(sqlite3.IntegrityError, match="FOREIGN KEY"):
        store.set_flag("lb:up", "not_now", 9e9, profile_id=99)


def test_a_trimmed_scan_leaves_its_job_without_a_scan(store, monkeypatch):
    monkeypatch.setattr(store_module, "MAX_SCANS", 1)
    first = store.save_scan("DE", "me", "k", [], [], {}, created=1.0, profile_id=1)
    store.create_job("a", "DE", "manual", 1.0, profile_id=1)
    store.update_job("a", scan_id=first)
    store.save_scan("DE", "me", "k", [], [], {}, created=2.0, profile_id=1)  # pushes the first one out
    assert store.get_job("a")["scan_id"] is None


def test_purged_films_take_their_offers_along(store):
    store.save_bundle(949, {"details": {}, "providers": {"DE": {}, "FR": {}}}, fetched_at=1.0)
    store._write("DELETE FROM films WHERE tmdb_id = 949")
    assert store._read("SELECT count(*) FROM offers") == [(0,)]
    before = store.matches_signature()
    store.purge_old_films(before=10.0)
    assert store.matches_signature() != before  # the status page shows film data: its cache must go
    with pytest.raises(sqlite3.IntegrityError, match="FOREIGN KEY"):
        store._write("INSERT INTO offers VALUES (1, 'DE', '{}')")
