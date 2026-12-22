"""Films seen: one row per viewing (layout 6), the API, backups, and the old "seen" marks moving over."""

import sqlite3

import pytest

from watchlist_app import validation
from watchlist_app.store import Store

NOW = 1_800_000_000.0  # 2027-01-15


@pytest.fixture
def store():
    database = Store(":memory:")
    yield database
    database.close()


def _seen(**fields) -> dict:
    entry = validation.clean_seen({"tmdb_id": 949, "title": "Heat", "year": 1995, **fields}, NOW)
    assert entry is not None
    return entry


def test_a_viewing_needs_a_film_and_takes_an_optional_day_stars_and_note():
    assert _seen() == {
        "tmdb_id": 949,
        "title": "Heat",
        "year": 1995,
        "poster_path": None,
        "runtime": None,
        "seen_on": None,
        "rating": None,
        "note": "",
        "source": "app",
        "added_at": NOW,
    }
    full = _seen(seen_on="2027-01-14", rating=4.5, note="again", poster_path="/p.jpg", runtime=170)
    assert (full["seen_on"], full["rating"], full["note"], full["runtime"]) == (
        "2027-01-14",
        4.5,
        "again",
        170,
    )
    for wrong in (
        {"seen_on": "2027-02-30"},  # no such day
        {"seen_on": "2027-03-01"},  # ahead
        {"seen_on": "14.01.2027"},
        {"rating": 4.3},
        {"rating": 6},
        {"rating": "x"},
    ):
        assert validation.clean_seen({"tmdb_id": 949, "title": "Heat", **wrong}, NOW) is None, wrong
    assert validation.clean_seen({"tmdb_id": 949}, NOW) is None
    assert _seen(poster_path="https://evil/x.jpg", source="hacker")["poster_path"] is None
    assert _seen(source="hacker")["source"] == "app"


def test_viewings_list_newest_first_per_profile(store):
    store.add_seen(_seen(seen_on="2026-01-01"), profile_id=1)
    later = store.add_seen(_seen(seen_on="2026-06-01", rating=4.0), profile_id=1)
    store.add_seen(_seen(), profile_id=1)  # some day, not known
    store.add_profile("Anna")
    store.add_seen(_seen(seen_on="2026-02-01"), profile_id=2)
    assert [entry["seen_on"] for entry in store.list_seen(profile_id=1)] == ["2026-06-01", "2026-01-01", None]
    assert store.remove_seen(later, profile_id=2) is False  # another profile's id
    assert store.remove_seen(later, profile_id=1) is True
    assert len(store.list_seen(profile_id=1)) == 2


def test_the_api_stores_a_viewing_and_takes_the_film_off_the_own_watchlist(client, store):
    store.add_watchlist_item(949, "Heat", 1995, profile_id=1)
    answer = client.post(
        "/api/seen", json={"tmdb_id": 949, "title": "Heat", "seen_on": "2026-01-02", "source": "x"}
    )
    assert answer.status_code == 201
    body = answer.get_json()
    assert (body["source"], body["left_watchlist"]) == ("app", True)
    assert store.list_watchlist_items(profile_id=1) == []
    assert [entry["id"] for entry in client.get("/api/seen").get_json()] == [body["id"]]
    assert (
        client.post("/api/seen", json={"tmdb_id": 949, "title": "Heat"}).get_json()["left_watchlist"] is False
    )
    assert client.post("/api/seen", json={"tmdb_id": 949, "title": "Heat", "rating": 7}).status_code == 400
    assert client.delete(f"/api/seen/{body['id']}").status_code == 200
    assert client.delete(f"/api/seen/{body['id']}").status_code == 404
    assert client.put("/api/flags/949", json={"flag": "seen"}).status_code == 400  # the old mark is gone


def test_seen_films_survive_a_backup_and_a_second_restore_adds_nothing(store):
    store.add_seen(_seen(seen_on="2026-01-01", rating=3.5, note="cinema"), profile_id=1)
    backup = store.export_backup()
    assert [entry["note"] for entry in backup["profiles"][0]["seen"]] == ["cinema"]
    fresh = Store(":memory:")
    assert fresh.import_backup(backup)["seen"] == 1
    assert fresh.import_backup(backup)["seen"] == 0
    assert [(e["title"], e["rating"]) for e in fresh.list_seen(profile_id=1)] == [("Heat", 3.5)]
    fresh.close()


def test_old_seen_marks_of_a_backup_become_seen_films(store):
    store.set_id("lb:heat", 949, "letterboxd", title="Heat", year=1995)
    backup = store.export_backup()
    backup["profiles"][0]["flags"] = [{"key": "949", "flag": "seen"}, {"key": "lb:x", "flag": "watched"}]
    store.import_backup(backup)
    assert [(e["tmdb_id"], e["title"], e["year"]) for e in store.list_seen(profile_id=1)] == [
        (949, "Heat", 1995)
    ]
    assert [flag["flag"] for flag in store.list_flags(profile_id=1)] == ["watched"]


@pytest.mark.sqlite_only
def test_layout_5_moves_its_seen_marks_over(tmp_path):
    path = tmp_path / "old.sqlite3"
    Store(path).close()
    old = sqlite3.connect(path)  # back to layout 5: no seen_films, the marks are flags
    old.executescript(
        "DROP TABLE seen_films; PRAGMA user_version = 5;"
        "INSERT INTO film_ids (film_key, tmdb_id, title, year) VALUES ('lb:heat', 949, 'Heat', 1995);"
        "INSERT INTO films (tmdb_id, poster_path) VALUES (949, '/heat.jpg');"
        "INSERT INTO flags (profile_id, movie_key, flag) VALUES (1, '949', 'seen'), (1, '348', 'seen'),"
        " (1, 'lb:gone', 'seen'), (1, '11', 'not_now');"  # lb:gone: no TMDB id, the mark is dropped
    )
    old.close()
    store = Store(path)
    seen = {e["tmdb_id"]: (e["title"], e["poster_path"]) for e in store.list_seen(profile_id=1)}
    assert seen == {949: ("Heat", "/heat.jpg"), 348: ("348", None)}  # unknown film: the id stands in
    assert store._read("SELECT movie_key, flag FROM flags") == [("11", "not_now")]
    store.close()


def _archive(html: str) -> dict:
    import json

    start = html.index('<script type="application/json" id="seen-data">') + len(
        '<script type="application/json" id="seen-data">'
    )
    return json.loads(html[start : html.index("</script>", start)])


def test_the_seen_page_carries_every_viewing_and_the_film_details_as_json(client, store):
    html = client.get("/seen").get_data(as_text=True)
    assert "No film marked as watched yet" in html and "tap Watched in its details" in html
    assert 'id="seen-data"' not in html
    store.add_seen(_seen(seen_on="2026-11-02", rating=3.5, note="<i>cinema</i>"), profile_id=1)
    store.add_seen(_seen(seen_on="2027-01-14"), profile_id=1)
    store.add_seen(_seen(tmdb_id=348, title="Alien"), profile_id=1)
    store._write(
        "INSERT INTO films (tmdb_id, details) VALUES (949, ?)",
        (
            '{"genres": ["Crime"], "director": "Michael Mann", "cast": ["Al Pacino"], "runtime": 170,'
            ' "release_date": "1995-12-15"}',
        ),
    )
    html = client.get("/seen").get_data(as_text=True)
    assert "<i>cinema" not in html  # the note is escaped inside the JSON
    archive = _archive(html)
    assert [(v["tmdb_id"], v["seen_on"], v["rating"]) for v in archive["viewings"]] == [
        (949, "2027-01-14", None),
        (949, "2026-11-02", 3.5),
        (348, None, None),
    ]
    assert archive["viewings"][1]["note"] == "<i>cinema</i>"
    assert archive["viewings"][0]["source"] == "app"  # an undo stores it back unchanged
    assert archive["films"]["949"] == {
        "genres": ["Crime"],
        "director": "Michael Mann",
        "cast": ["Al Pacino"],
        "runtime": 170,
        "release_year": 1995,
        "on_watchlist": False,
    }
    # A film whose details a cleanup removed: empty details, nothing made up.
    assert archive["films"]["348"] == {
        "genres": [],
        "director": "",
        "cast": [],
        "runtime": None,
        "release_year": None,
        "on_watchlist": False,
    }
    assert 'aria-current="page"' in html.split('href="/seen"')[1][:60]


def test_seen_archive_marks_the_films_on_the_watchlist():
    from watchlist_app.seen_stats import seen_archive

    entries = [{**_seen(), "id": 1}, {**_seen(tmdb_id=2, title="X"), "id": 2}]
    archive = seen_archive(entries, {949: {"cast": [f"Actor {n}" for n in range(30)]}}, {949})
    assert archive["films"]["949"]["on_watchlist"] is True
    assert archive["films"]["2"]["on_watchlist"] is False
    assert len(archive["films"]["949"]["cast"]) == 10


def test_watchlist_tmdb_ids_reads_the_newest_scan_of_the_country(store):
    assert store.watchlist_tmdb_ids("DE", profile_id=1) == set()
    store.save_scan(
        country="DE",
        source_name="me",
        watchlist_key="me",
        results=[{"key": "949", "tmdb_id": 949, "title": "Heat", "providers": {}}],
        unavailable=[{"key": "Gone|2000", "tmdb_id": None, "title": "Gone", "providers": {}}],
        stats={},
        profile_id=1,
    )
    assert store.watchlist_tmdb_ids("DE", profile_id=1) == {949}
    assert store.watchlist_tmdb_ids("GB", profile_id=1) == set()


def test_letterboxd_and_imdb_exports_become_viewings():
    from watchlist_app.list_import import parse_seen_csv

    watched = parse_seen_csv("Date,Name,Year,Letterboxd URI\n2026-01-01,Heat,1995,https://boxd.it/a\n")
    assert watched == [{"title": "Heat", "year": 1995, "imdb_id": None, "seen_on": None, "rating": None}]
    imdb = parse_seen_csv(
        "Const,Your Rating,Date Rated,Title,Title Type,Year\n"
        "tt0113277,7,2026-05-04,Heat,Movie,1995\n"
        "tt0903747,10,2026-05-05,Breaking Bad,TV Series,2008\n"
    )
    assert imdb == [
        {"title": "Heat", "year": 1995, "imdb_id": "tt0113277", "seen_on": "2026-05-04", "rating": 3.5}
    ]
    with pytest.raises(ValueError):
        parse_seen_csv("a,b\n1,2\n")
    # A field over the csv module's limit is a bad file (400), not a csv.Error (500).
    from watchlist_app.list_import import parse_list_csv

    huge = 'Name,Year\nX,"' + "a" * 140_000 + '"\n'
    for parse in (parse_seen_csv, parse_list_csv):
        with pytest.raises(ValueError):
            parse(huge)


def test_an_import_fills_in_the_day_and_skips_what_is_there(store):
    store.add_seen(_seen(), profile_id=1)  # some day
    entries = [_seen(seen_on="2027-01-10", rating=4), _seen(seen_on="2027-01-10"), _seen(), _seen(tmdb_id=1)]
    assert store.import_seen(entries, profile_id=1) == (1, 1)
    assert [(e["tmdb_id"], e["seen_on"], e["rating"]) for e in store.list_seen(profile_id=1)] == [
        (949, "2027-01-10", 4.0),
        (1, None, None),
    ]


def test_films_letterboxd_lists_as_watched_become_viewings_once(store):
    store.set_id("lb:heat", 949, "letterboxd", title="Heat", year=1995)
    store.replace_watched(["lb:heat", "lb:unknown"], profile_id=1)
    assert store.adopt_letterboxd_seen(NOW, profile_id=1) == 1
    assert store.adopt_letterboxd_seen(NOW, profile_id=1) == 0
    assert [(e["tmdb_id"], e["title"], e["source"]) for e in store.list_seen(profile_id=1)] == [
        (949, "Heat", "letterboxd")
    ]


def test_seen_stats_count_hours_stars_months_and_directors():
    import datetime

    from watchlist_app.seen_stats import seen_stats

    entries = [
        _seen(seen_on="2027-01-14", rating=4, runtime=120),
        _seen(seen_on="2026-02-03", rating=3),  # its runtime comes from the stored details
        _seen(tmdb_id=1, seen_on="2025-12-31"),  # thirteen months back: not in the chart
        _seen(tmdb_id=2),
    ]
    details = {949: {"runtime": 180, "director": "Michael Mann"}, 2: {"director": "Michael Mann"}}
    stats = seen_stats(entries, details, datetime.date(2027, 1, 20))
    assert (stats["viewings"], stats["films"], stats["hours"], stats["stars"]) == (4, 3, 5, 3.5)
    assert stats["months"][0] == ("Feb 2026", 1, "2026-02") and stats["months"][-1] == (
        "Jan 2027",
        1,
        "2027-01",
    )
    assert len(stats["months"]) == 12 and stats["busiest"] == 1
    assert stats["directors"] == [("Michael Mann", 2)]


def test_the_stats_page_shows_what_was_seen(client, store):
    import datetime

    assert "What have I seen?" not in client.get("/stats").get_data(as_text=True)
    this_month = datetime.date.today().replace(day=14)  # inside the last twelve months
    store.add_seen(_seen(seen_on=this_month.isoformat(), rating=4.5), profile_id=1)
    html = client.get("/stats").get_data(as_text=True)
    assert "What have I seen?" in html and "4.5" in html
    assert f'<a href="/seen#seen-{this_month:%Y-%m}">' in html  # a month with viewings jumps to it on /seen
    # /seen draws the month group (id "seen-YYYY-MM") in the browser from this viewing; see
    # tests/browser/test_seen_archive.py for the jump itself.
    seen_html = client.get("/seen").get_data(as_text=True)
    assert [v["seen_on"][:7] for v in _archive(seen_html)["viewings"]] == [f"{this_month:%Y-%m}"]
