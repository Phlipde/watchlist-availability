"""scripts/sqlite_to_postgres.py: a SQLite file into an empty PostgreSQL database, the file only read.

The copy itself needs TEST_DATABASE_URL (CI job "postgres"); the refusals run everywhere.
"""

import hashlib
import importlib.util
import secrets
import sqlite3
from pathlib import Path

import pytest

from tests.conftest import TEST_DATABASE_URL
from watchlist_app import integrity
from watchlist_app.store import Store

pytestmark = pytest.mark.own_databases

_SPEC = importlib.util.spec_from_file_location(
    "sqlite_to_postgres", Path(__file__).resolve().parent.parent / "scripts" / "sqlite_to_postgres.py"
)
assert _SPEC and _SPEC.loader
script = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(script)

needs_postgres = pytest.mark.skipif(not TEST_DATABASE_URL, reason="needs TEST_DATABASE_URL")


@pytest.fixture
def target():
    """The address of a new, empty PostgreSQL schema; dropped afterwards."""
    import psycopg

    schema = f"test_copy_{secrets.token_hex(6)}"
    admin = psycopg.connect(TEST_DATABASE_URL, autocommit=True)
    admin.execute(f"CREATE SCHEMA {schema}")
    joiner = "&" if "?" in TEST_DATABASE_URL else "?"
    yield f"{TEST_DATABASE_URL}{joiner}options=-csearch_path%3D{schema}"
    admin.execute(f"DROP SCHEMA {schema} CASCADE")
    admin.close()


def _filled(path: Path) -> dict:
    """A SQLite database with a row in the main tables; returns its backup and the highest scan id."""
    store = Store(path)
    ben = store.add_profile("Ben")
    store.save_bundle(
        949,
        {
            "poster_path": "/p.jpg",
            "details": {"title": "Heat"},
            "providers": {"DE": {"Netflix": ["flatrate"]}},
        },
    )
    store.set_id("lb:heat", 949, "manual", title="Heat", year=1995)
    store.add_favorite({"key": "lb:heat", "title": "Heat", "year": 1995}, profile_id=ben)
    store.set_flag("lb:alien", "not_now", 9e9, profile_id=1)
    store.add_watchlist_item(949, "Heat", 1995, 5.0, profile_id=ben)
    store.add_seen({"tmdb_id": 949, "title": "Heat", "year": 1995, "poster_path": None, "runtime": 170,
                    "seen_on": "2026-12-01", "rating": 4.5, "note": "", "source": "app", "added_at": 6.0},
                   profile_id=ben)  # fmt: skip
    first = store.save_scan("DE", "list", "k", [], [], {}, created=1.0, profile_id=ben)
    store.save_scan("DE", "list", "k", [], [], {}, created=2.0, profile_id=ben)
    store._write("DELETE FROM scans WHERE id = ?", (first + 1,))  # the counter stays above the rows
    store.add_changes("DE", [{"film_key": "lb:heat", "title": "Heat", "year": 1995, "provider": "Netflix",
                              "change": "added"}], created=3.0, profile_id=ben)  # fmt: skip
    store.record_service_counts("DE", "2026-12-20", {"Netflix": (3, 1)}, profile_id=ben)
    store.create_job("job1", "DE", "manual", 4.0, profile_id=ben)
    store.update_job("job1", scan_id=first, reused=True)
    store.set_profile_setting("country", "DE", profile_id=ben)
    store.save_provider_catalog("DE", [{"name": "Netflix", "logo_path": "/n.png", "priority": 1}])
    store.replace_watched(["lb:heat"], 7.0, profile_id=ben)
    backup = store.export_backup()
    store.close()
    return {"backup": backup, "highest_scan": first + 1}


@needs_postgres
def test_every_row_moves_and_the_file_stays_as_it_was(tmp_path, target):
    source = tmp_path / "w.sqlite3"
    filled = _filled(source)
    before = hashlib.sha256(source.read_bytes()).hexdigest()

    counts = script.copy(str(source), target)

    assert hashlib.sha256(source.read_bytes()).hexdigest() == before
    assert counts["profiles"] == 2 and counts["scans"] == 1 and counts["seen_films"] == 1
    moved = Store(target)
    try:
        backup = moved.export_backup()
        assert {**backup, "exported_at": 0} == {**filled["backup"], "exported_at": 0}
        assert moved.get_job("job1")["reused"] is True
        assert moved.watched_keys(profile_id=2) == {"lb:heat"}
        # Ids the database gives out continue after the copied ones (and after a deleted scan).
        assert moved.save_scan("DE", "list", "k2", [], [], {}, profile_id=2) > filled["highest_scan"]
        assert moved.add_seen(backup["profiles"][1]["seen"][0], profile_id=2) == 2
        assert moved.add_profile("Cleo") == 3
        assert not any(count for count, _ in integrity.orphans(moved._db).values())
    finally:
        moved.close()


@needs_postgres
def test_a_target_with_tables_is_refused_and_keeps_them(tmp_path, target):
    source = tmp_path / "w.sqlite3"
    _filled(source)
    Store(target).close()  # the app has already made its layout there

    with pytest.raises(ValueError, match="not empty"):
        script.copy(str(source), target)
    store = Store(target)
    assert [profile["name"] for profile in store.list_profiles()] == ["Me"]
    store.close()


@needs_postgres
def test_the_connection_takes_question_marks_and_opens_again_after_a_drop(target):
    store = Store(target)
    try:
        assert store._read("SELECT '100%' || ?", ("!",)) == [("100%!",)]  # a literal % stays one
        store._db._conn.close()  # as when the server drops an idle connection
        assert store.list_profiles()[0]["name"] == "Me"
    finally:
        store.close()


def test_a_file_of_an_older_layout_is_refused(tmp_path):
    path = tmp_path / "old.sqlite3"
    with sqlite3.connect(path) as old:
        old.execute("CREATE TABLE film_ids (film_key TEXT)")
    old.close()
    with pytest.raises(ValueError, match="layout 0"):
        script.copy(str(path), "postgresql://nobody@localhost/none")


def test_the_target_must_be_postgresql_and_the_file_must_exist(tmp_path):
    with pytest.raises(ValueError, match="postgresql://"):
        script.copy(str(tmp_path / "w.sqlite3"), str(tmp_path / "other.sqlite3"))
    with pytest.raises(ValueError, match="No SQLite file"):
        script.copy(str(tmp_path / "missing.sqlite3"), "postgresql://nobody@localhost/none")
    assert script.main(["only-one"]) == 2
