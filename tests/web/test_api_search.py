"""Route tests: the search dialog's TMDB endpoints (/api/search and /api/film/<id>)."""

import pytest
from flask import Flask

from watchlist_app import tmdb
from watchlist_app.config import Settings
from watchlist_app.scan_service import ScanService
from watchlist_app.settings import AppSettings
from web import api_search, routes

FOUND = [
    {
        "tmdb_id": 949,
        "title": "Heat",
        "original_title": "Heat",
        "year": 1995,
        "poster_path": None,
        "overview": "x",
    },
    {
        "tmdb_id": 111,
        "title": "Heat 2",
        "original_title": "Heat 2",
        "year": 2026,
        "poster_path": "/p.jpg",
        "overview": "",
        "genres": ["Crime", "Drama"],
        "rating": 7.2,
    },
]
BUNDLE = {
    "poster_path": "/poster.jpg",
    "details": {
        "tmdb_title": "Das Boot",
        "original_title": "Das Boot",
        "release_date": "1981-09-17",
        "director": "Wolfgang Petersen",
        "runtime": 149,
        "tmdb_url": "https://www.themoviedb.org/movie/387",
        "release_dates": {"DE": {"certification": "12"}},
    },
    "providers": {
        "DE": {"Netflix": ["flatrate"], "Amazon Video": ["rent", "buy"]},
        "GB": {"BBC iPlayer": ["free"]},
    },
}


@pytest.fixture(autouse=True)
def empty_caches():
    api_search._searches.clear()
    api_search._bundles.clear()


@pytest.fixture
def calls(monkeypatch):
    sent = []

    def search(query, year=None, api_key=None, limit=10):
        sent.append(("search", query))
        return FOUND

    def bundle(tmdb_id, api_key=None):
        sent.append(("film", tmdb_id))
        return BUNDLE if tmdb_id == 387 else None

    monkeypatch.setattr(tmdb, "search_movies", search)
    monkeypatch.setattr(tmdb, "get_movie_bundle", bundle)
    return sent


def test_search_leaves_out_watchlist_films_and_caches(client, store, calls):
    store.save_scan(
        "DE",
        "src",
        "k",
        [{"key": "949", "tmdb_id": 949, "title": "Heat", "providers": {}}],
        [],
        {},
        profile_id=1,
    )
    answer = client.get("/api/search?q=%20heat%20")
    assert answer.status_code == 200
    assert answer.get_json() == {
        "films": [
            {
                "tmdb_id": 111,
                "title": "Heat 2",
                "original_title": "Heat 2",
                "year": 2026,
                "poster_path": "/p.jpg",
                "rating": 7.2,
                "genres": ["Crime", "Drama"],
            }
        ]
    }
    client.get("/api/search?q=HEAT")
    assert calls == [("search", "heat")]  # the second search came from the cache


def test_search_without_genres_or_rating_sends_none_of_them(client, monkeypatch):
    bare = {"tmdb_id": 5, "title": "Bare", "original_title": "Bare", "year": None, "poster_path": None}
    monkeypatch.setattr(tmdb, "search_movies", lambda *args, **kwargs: [bare])
    [film] = client.get("/api/search?q=bare").get_json()["films"]
    assert film["genres"] == [] and film["rating"] is None


@pytest.mark.parametrize("query", ["", "a", " b ", "x" * 101])
def test_search_refuses_bad_queries(client, calls, query):
    answer = client.get("/api/search", query_string={"q": query})
    assert answer.status_code == 400
    assert "error" in answer.get_json()
    assert calls == []


def test_search_reports_tmdb_errors(client, monkeypatch):
    def broken(*args, **kwargs):
        raise tmdb.TmdbError("TMDB returned 500.")

    monkeypatch.setattr(tmdb, "search_movies", broken)
    answer = client.get("/api/search?q=heat")
    assert answer.status_code == 502
    assert answer.get_json() == {"error": "TMDB returned 500."}


def test_film_is_shaped_like_a_watchlist_film_for_the_active_country(client, store, calls):
    film = client.get("/api/film/387").get_json()
    assert film["key"] == "387"
    assert (film["title"], film["year"], film["director"], film["certification"]) == (
        "Das Boot",
        1981,
        "Wolfgang Petersen",
        "12",
    )
    assert film["providers"] == {
        "Netflix": ["flatrate"],
        "Amazon VOD": ["rent", "buy"],
    }  # display names, as in a scan
    assert film["in_watchlist"] is False
    assert isinstance(film["logos"], dict)
    client.get("/api/film/387")
    assert calls == [("film", 387)]  # cached


@pytest.mark.parametrize("raw", ["0", "-1", "abc", "1.5", "99999999999"])
def test_film_refuses_bad_ids(client, calls, raw):
    answer = client.get(f"/api/film/{raw}")
    assert answer.status_code == 400
    assert "error" in answer.get_json()
    assert calls == []


def test_unknown_film_is_404(client, calls):
    answer = client.get("/api/film/5")
    assert answer.status_code == 404
    assert "error" in answer.get_json()


def test_without_a_tmdb_key_both_say_so(store, tmp_path, calls):
    settings = AppSettings(
        store, Settings(tmdb_api_key=None, letterboxd_username=None, country="DE", downloads_dir=tmp_path)
    )
    app = Flask(__name__, template_folder="../../templates", static_folder="../../static")
    routes.register_routes(app, store=store, settings=settings, service=ScanService(store, settings))
    client = app.test_client()
    for path in ("/api/search?q=heat", "/api/film/387"):
        answer = client.get(path)
        assert answer.status_code == 400
        assert answer.get_json() == {"error": "Other films need a TMDB key.", "needs_key": True}
    assert calls == []


def test_a_film_from_the_search_goes_on_the_own_watchlist_and_into_the_grid(client, store, calls):
    store.save_scan(
        "DE",
        "src",
        "k",
        [{"key": "949", "tmdb_id": 949, "title": "Heat", "providers": {}, "watchlist_position": 0}],
        [],
        {},
        profile_id=1,
    )
    answer = client.post("/api/watchlist", json={"tmdb_id": 387, "title": "ignored, TMDB names it"})
    assert answer.status_code == 201 and answer.get_json()["shown"] is True
    assert client.get("/api/watchlist").get_json() == [
        {
            "tmdb_id": 387,
            "title": "Das Boot",
            "year": 1981,
            "added_at": store.list_watchlist_items(profile_id=1)[0]["added_at"],
        }
    ]
    scan = store.latest_scan("DE", profile_id=1)
    boot = next(film for film in scan["results"] if film["key"] == "387")
    assert (boot["director"], boot["watchlist_position"]) == ("Wolfgang Petersen", 0)  # added last
    assert next(film for film in scan["results"] if film["key"] == "949")["watchlist_position"] == 1
    assert client.get("/api/film/387").get_json()["in_watchlist"] is True
    assert calls == [("film", 387)]  # the bundle of the add is reused

    assert client.delete("/api/watchlist/387").status_code == 200
    assert store.list_watchlist_items(profile_id=1) == []
    assert [film["key"] for film in store.latest_scan("DE", profile_id=1)["results"]] == ["949"]
    assert client.delete("/api/watchlist/387").status_code == 404


def test_adding_without_a_scan_says_it_shows_later_and_bad_ids_are_refused(client, store, calls):
    answer = client.post("/api/watchlist", json={"tmdb_id": 387})
    assert answer.status_code == 201 and answer.get_json()["shown"] is False
    assert [item["tmdb_id"] for item in store.list_watchlist_items(profile_id=1)] == [387]
    assert client.post("/api/watchlist", json={"tmdb_id": "abc"}).status_code == 400
    assert client.post("/api/watchlist", json={"tmdb_id": 5}).status_code == 404  # TMDB does not know it
    assert [item["tmdb_id"] for item in store.list_watchlist_items(profile_id=1)] == [387]


LETTERBOXD_CSV = (
    "Date,Name,Year,Letterboxd URI\n"
    "2020-01-01,Heat,1995,x\n2024-05-01,Heat 2,2026,y\n2023-01-01,Nope,1900,z\n"
)
IMDB_CSV = (
    "Const,Created,Title,Year\n"
    "tt0113277,2021-01-01,Heat,1995\ntt0082096,2024-01-01,Das Boot,1981\nbad,2024-01-01,x,1\n"
)


def test_a_letterboxd_csv_import_shows_a_preview_and_adds_only_new_films(client, store, monkeypatch, calls):
    monkeypatch.setattr(
        tmdb, "search_movie_id", lambda title, year, api_key=None: {"Heat": 949, "Heat 2": 111}.get(title)
    )
    store.add_watchlist_item(949, "Heat", 1995, profile_id=1)
    preview = client.post("/api/watchlist/import/preview", json={"csv": LETTERBOXD_CSV}).get_json()
    assert preview == {
        "found": 2,
        "already": 1,
        "new": [{"tmdb_id": 111, "title": "Heat 2", "year": 2026}],
        "missing": ["Nope"],
    }
    assert [item["tmdb_id"] for item in store.list_watchlist_items(profile_id=1)] == [
        949
    ]  # nothing saved yet
    assert client.post("/api/watchlist/import", json={"films": preview["new"] + ["junk"]}).get_json() == {
        "added": 1
    }
    assert [item["tmdb_id"] for item in store.list_watchlist_items(profile_id=1)] == [949, 111]


def test_an_imdb_csv_is_found_by_its_id_newest_first(client, store, monkeypatch, calls):
    asked = []
    monkeypatch.setattr(
        tmdb,
        "find_imdb_id",
        lambda imdb_id, api_key=None: asked.append(imdb_id) or {"tt0113277": 949, "tt0082096": 387}[imdb_id],
    )
    preview = client.post("/api/watchlist/import/preview", json={"csv": IMDB_CSV}).get_json()
    assert [film["tmdb_id"] for film in preview["new"]] == [387, 949]  # Das Boot was added later
    assert sorted(asked) == ["tt0082096", "tt0113277"] and calls == []  # no title search
    client.post("/api/watchlist/import", json={"films": preview["new"]})
    items = store.list_watchlist_items(profile_id=1)  # oldest first: the first film of the file is the newest
    assert [item["tmdb_id"] for item in items] == [949, 387]


@pytest.mark.parametrize(
    ("body", "status"),
    [({"csv": "a,b\n1,2\n"}, 400), ({"csv": 5}, 400), ({"csv": "Name,Year\n"}, 400), ({}, 400)],
)
def test_a_bad_file_is_refused(client, calls, body, status):
    answer = client.post("/api/watchlist/import/preview", json=body)
    assert answer.status_code == status and answer.get_json()["error"]
    assert client.post("/api/watchlist/import", json={"films": "x"}).status_code == 400


DIARY_CSV = (
    "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n"
    "2026-11-03,Heat,1995,https://boxd.it/a,4.5,,,2026-11-02\n"
    "2026-10-02,Heat,1995,https://boxd.it/b,4,Yes,,2026-10-01\n"
    "2026-10-02,Nope,2001,https://boxd.it/c,,,,2026-10-01\n"
)


def test_a_diary_import_adds_each_viewing_once_and_dates_an_undated_one(client, store, monkeypatch, calls):
    monkeypatch.setattr(tmdb, "search_movie_id", lambda title, year, api_key=None: {"Heat": 949}.get(title))
    client.post("/api/seen", json={"tmdb_id": 949, "title": "Heat", "seen_on": "2026-10-01"})
    preview = client.post("/api/seen/import/preview", json={"csv": DIARY_CSV}).get_json()
    assert preview == {
        "found": 2,
        "already": 1,
        "new": [{"tmdb_id": 949, "title": "Heat", "year": 1995, "seen_on": "2026-11-02", "rating": 4.5}],
        "missing": ["Nope"],
    }
    assert client.post("/api/seen/import", json={"films": preview["new"] + ["junk"]}).get_json() == {
        "added": 1,
        "dated": 0,
    }
    days = [(entry["seen_on"], entry["source"]) for entry in store.list_seen(profile_id=1)]
    assert days == [("2026-11-02", "import"), ("2026-10-01", "app")]
    again = client.post("/api/seen/import/preview", json={"csv": DIARY_CSV}).get_json()
    assert again["new"] == [] and again["already"] == 2


def test_a_bad_seen_file_is_refused(client, calls):
    answer = client.post("/api/seen/import/preview", json={"csv": "a,b\n1,2\n"})
    assert answer.status_code == 400 and answer.get_json()["error"]
    assert client.post("/api/seen/import", json={"films": "x"}).status_code == 400
