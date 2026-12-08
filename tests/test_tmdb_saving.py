"""F3: the daily TMDB brake, scans only for recently active profiles, and the 5-month purge."""

import time

import pytest

from watchlist_app import scheduler, tmdb
from watchlist_app.config import Settings
from watchlist_app.settings import AppSettings
from watchlist_app.store import Store
from watchlist_app.store_schema import LAST_SEEN_SETTING


@pytest.fixture
def store():
    database = Store(":memory:")
    yield database
    database.close()


def test_the_daily_limit_stops_requests(monkeypatch):
    monkeypatch.setenv("WATCHLIST_TMDB_DAILY_LIMIT", "2")
    monkeypatch.setattr(tmdb, "_day", "")
    calls = []

    class Answer:
        status_code = 200

        def json(self):
            return {}

    monkeypatch.setattr(tmdb, "_http_get", lambda *a, **k: calls.append(a) or Answer())
    tmdb._request_json("/x", {})
    tmdb._request_json("/x", {})
    assert tmdb.limit_reached() and tmdb.requests_today() == 2
    with pytest.raises(tmdb.TmdbError, match="daily limit"):
        tmdb._request_json("/x", {})
    assert len(calls) == 2


def test_a_bad_limit_value_falls_back(monkeypatch):
    monkeypatch.setenv("WATCHLIST_TMDB_DAILY_LIMIT", "lots")
    assert tmdb.daily_limit() == 20000


def test_only_recently_seen_profiles_are_scheduled(store, tmp_path, monkeypatch):
    settings = AppSettings(
        store, Settings(tmdb_api_key="k", letterboxd_username="x", country="DE", downloads_dir=tmp_path)
    )
    settings.update({"scan_interval_hours": 24})
    assert scheduler.next_scan_at(store, settings) is not None  # off by default: every profile
    monkeypatch.setenv("WATCHLIST_SCAN_ACTIVE_DAYS", "14")
    assert scheduler.next_scan_at(store, settings) is None  # never seen
    store.set_profile_setting(LAST_SEEN_SETTING, str(time.time() - 20 * 86400), profile_id=1)
    assert scheduler.next_scan_at(store, settings) is None  # seen too long ago
    store.set_profile_setting(LAST_SEEN_SETTING, str(time.time()), profile_id=1)
    assert scheduler.next_scan_at(store, settings) is not None


def test_old_film_data_is_purged(store):
    now = time.time()
    with store._lock:
        store._db.executemany(
            "INSERT INTO films (tmdb_id, details, fetched_at) VALUES (?, '{}', ?)",
            [(1, now - 200 * 86400), (2, now)],
        )
        store._db.executemany(
            "INSERT INTO offers (tmdb_id, country, providers) VALUES (?, 'DE', '{}')", [(1,), (2,)]
        )
        store._db.commit()
    assert store.purge_old_films(now - scheduler.FILM_MAX_AGE_SECONDS) == 1
    assert [row[0] for row in store._read("SELECT tmdb_id FROM films")] == [2]
    assert [row[0] for row in store._read("SELECT tmdb_id FROM offers")] == [2]
