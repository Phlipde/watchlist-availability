"""A saved scan keeps only what belongs to it; the TMDB details come back from the films table."""

import json
from unittest.mock import patch

from tests.helpers import API_KEY, MOVIE, response
from watchlist_app import tmdb
from watchlist_app.models import DETAIL_FIELDS, Film, WatchlistEntry
from watchlist_app.results import make_film
from watchlist_app.store import Store


def _inception(store: Store) -> dict:
    with patch("watchlist_app.tmdb._http_get", return_value=response(MOVIE)):
        bundle = tmdb.get_movie_bundle(27205, API_KEY)
    assert bundle is not None
    store.save_bundle(27205, bundle)
    found = {"tmdb_id": 27205, "details": bundle["details"], "poster_path": bundle.get("poster_path")}
    return make_film(WatchlistEntry("Inception", 2010), {**found, "providers": {}}, None).to_dict()


def test_a_scan_reads_back_exactly_what_was_saved():
    store = Store(":memory:")
    film = _inception(store)
    store.save_scan("DE", "src", "k", [film], [film], {}, created=10.0, profile_id=1)
    (stored,) = json.loads(store._read("SELECT results FROM scans")[0][0])
    assert "overview" not in stored and "cast" not in stored and stored["title"] == "Inception"
    scan = store.latest_scan("DE", profile_id=1)
    assert scan["results"] == [film] and scan["unavailable"] == [film]


def test_a_film_without_a_films_row_is_stored_whole_and_a_purged_one_reads_as_empty():
    store = Store(":memory:")
    loose = Film(title="Loose", year=2000, tmdb_id=5, overview="x", cast=["A"]).to_dict()
    film = _inception(store)
    store.save_scan("DE", "src", "k", [loose, film], [], {}, created=10.0, profile_id=1)
    store._write("DELETE FROM films")
    loose_back, film_back = store.latest_scan("DE", profile_id=1)["results"]
    assert loose_back == loose
    assert set(film_back) == set(film)  # every key there, with the empty values
    assert (film_back["overview"], film_back["cast"], film_back["runtime"]) == ("", [], None)
    assert all(name in film_back for name in DETAIL_FIELDS)


def test_the_daily_purge_removes_old_scans_too():
    store = Store(":memory:")
    store.save_scan("US", "src", "k", [], [], {}, created=10.0, profile_id=1)
    store.save_scan("DE", "src", "k", [], [], {}, created=100.0, profile_id=1)
    store.purge_old_films(50.0)
    assert [row[0] for row in store._read("SELECT country FROM scans")] == ["DE"]
