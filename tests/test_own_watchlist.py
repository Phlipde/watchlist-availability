"""L1: a watchlist kept in the app, next to (or instead of) Letterboxd."""

import json
from unittest.mock import patch

import pytest

from tests.helpers import BUNDLE, know_services
from tests.test_scan_service import SyncThread
from watchlist_app import scan_service
from watchlist_app.config import Settings
from watchlist_app.models import WatchlistEntry
from watchlist_app.scan_run import OWN_SOURCE
from watchlist_app.scan_service import ScanService, perform_scan
from watchlist_app.settings import AppSettings
from watchlist_app.store import Store

HEAT = WatchlistEntry("Heat", 1995)
OWN_HEAT = WatchlistEntry("Heat", 1995, tmdb_id=949)


@pytest.fixture
def store():
    database = Store(":memory:")
    know_services(database)
    yield database
    database.close()


@pytest.fixture
def settings(store, tmp_path):
    defaults = Settings(tmdb_api_key="k", letterboxd_username=None, country="DE", downloads_dir=tmp_path)
    return AppSettings(store, defaults)


class TestStore:
    def test_add_keeps_the_first_date_remove_and_list(self, store):
        store.add_watchlist_item(949, "Heat", 1995, 10.0, profile_id=1)
        store.add_watchlist_item(348, "Alien", None, 20.0, profile_id=1)
        store.add_watchlist_item(949, "Heat (1995)", 1995, 30.0, profile_id=1)  # again: title updated
        assert store.list_watchlist_items(profile_id=1) == [
            {"tmdb_id": 949, "title": "Heat (1995)", "year": 1995, "added_at": 10.0},
            {"tmdb_id": 348, "title": "Alien", "year": None, "added_at": 20.0},
        ]
        assert store.list_watchlist_items(profile_id=2) == []
        assert store.remove_watchlist_item(949, profile_id=1) and not store.remove_watchlist_item(
            949, profile_id=1
        )
        assert [item["tmdb_id"] for item in store.list_watchlist_items(profile_id=1)] == [348]

    def test_the_own_watchlist_is_in_the_backup(self, store):
        store.add_watchlist_item(949, "Heat", 1995, 10.0, profile_id=1)
        backup = json.loads(json.dumps(store.export_backup()))
        backup["profiles"][0]["watchlist"].append({"tmdb_id": "nope", "title": "Broken"})
        fresh = Store(":memory:")
        counts = fresh.import_backup(backup)
        assert (counts["watchlist"], counts["skipped"]) == (1, 1)
        assert fresh.list_watchlist_items(profile_id=1) == store.list_watchlist_items(profile_id=1)


class TestLoadWatchlist:
    def test_without_letterboxd_the_own_films_are_enough(self, settings, store):
        anna = store.add_profile("Anna")
        entries, source = scan_service.load_watchlist(settings.for_profile(anna), [OWN_HEAT])
        assert (entries, source) == ([OWN_HEAT], OWN_SOURCE)
        with pytest.raises(ValueError, match="Letterboxd username"):
            scan_service.load_watchlist(settings.for_profile(anna), [])

    def test_own_films_come_first_and_letterboxd_keeps_its_name(self, settings):
        settings.update({"letterboxd_username": "anna"})
        with patch("watchlist_app.letterboxd.fetch_watchlist_from_letterboxd", return_value=[HEAT]):
            entries, source = scan_service.load_watchlist(settings, [OWN_HEAT])
        assert (entries, source) == ([OWN_HEAT, HEAT], "Letterboxd @anna")

    def test_a_letterboxd_error_is_not_hidden_by_the_own_films(self, settings):
        settings.update({"letterboxd_username": "typo"})
        error = scan_service.letterboxd.LetterboxdError("not found")
        with patch("watchlist_app.letterboxd.fetch_watchlist_from_letterboxd", side_effect=error):
            with pytest.raises(scan_service.letterboxd.LetterboxdError):
                scan_service.load_watchlist(settings, [OWN_HEAT])


class TestScan:
    def test_an_own_film_needs_no_title_search_and_shows_once(self, store):
        with (
            patch("watchlist_app.tmdb.search_movie_id", return_value=949) as search,
            patch("watchlist_app.tmdb.get_movie_bundle", return_value=BUNDLE),
        ):
            perform_scan(store, [OWN_HEAT], "own", "DE", "k", profile_id=1)
            assert search.call_count == 0
            outcome = perform_scan(store, [HEAT, OWN_HEAT], "both", "DE", "k", profile_id=1)
        assert outcome is not None
        assert [film["key"] for film in outcome.results] == ["949"]
        assert [film["key"] for film in store.latest_scan("DE", profile_id=1)["results"]] == ["949"]

    def test_the_scan_service_adds_the_own_films(self, store, settings):
        store.add_watchlist_item(949, "Heat", 1995, profile_id=1)
        service = ScanService(store, settings, thread_factory=SyncThread)
        with patch("watchlist_app.tmdb.get_movie_bundle", return_value=BUNDLE):
            job_id, _ = service.start("DE", profile_id=1)
        assert store.get_job(job_id)["status"] == "complete"
        scan = store.latest_scan("DE", profile_id=1)
        assert scan["source_name"] == OWN_SOURCE and scan["results"][0]["tmdb_id"] == 949
