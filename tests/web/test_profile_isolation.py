"""Profile separation (architecture plan 11.1/11.2): profile B never sees or changes profile A's data.

The route table below classifies every rule of the app; a new route without an entry fails the first test.
  scoped  works on the data of the profile of the request (reads and writes)
  admin   other people's profiles or data shared by everyone: the admin only (web/auth.py ADMIN)
  shared  not private: stored TMDB data every profile may read
  public  static files, the healthcheck
"""

import io
import re

import flask
import pytest

from tests.web.test_auth import AUD, TEAM, FakeKeys, signed
from watchlist_app import tmdb, validation
from web import auth

MARK = "zzmarker"
HEAT = {
    "key": "949",
    "tmdb_id": 949,
    "title": "Zzmarker Heat",
    "year": 1995,
    "providers": {"MUBI": ["flatrate"]},
}
ADDED = {"film_key": "949", "title": "Zzmarker Heat", "year": 1995, "provider": "MUBI", "change": "added"}

CLASSES = {
    "scoped": {
        "tonight",
        "watchlist",
        "settings_page",
        "services_page",
        "status_page",
        "about_page",
        "stats_page",
        "seen_page",
        "subscriptions_page",
        "abroad",
        "download_backup",
        "film_changes",
        "list_favorites",
        "add_favorite",
        "update_favorite",
        "remove_favorite",
        "other_film",
        "own_watchlist",
        "add_to_watchlist",
        "preview_watchlist_import",
        "import_watchlist",
        "preview_seen_import",
        "import_seen",
        "remove_from_watchlist",
        "list_flags",
        "set_flag",
        "clear_flag",
        "greyed_out",
        "reset_greyed_out",
        "list_seen",
        "add_seen",
        "remove_seen",
        "latest_result",
        "notify_test",
        "list_profiles",
        "start_scan",
        "scan_status",
        "cancel_scan",
        "search_other_films",
        "sensors",
        "get_settings",
        "put_settings",
        "get_status",
        "calendar_feed",
        "rss_feed",
        "tile",
        "together_result",
        "create_vote",
    },  # fmt: skip
    "admin": {
        "add_profile",
        "rename_profile",
        "delete_profile",
        "choose_profile",
        "profiles_page",
        "restore_backup",
        "list_matches",
        "search_matches",
        "correct_match",
        "reset_match",
        "matches_page",
        "tmdb_test",
        "dev_ui",
    },  # fmt: skip
    "shared": {"film_countries"},
    "public": {"static", "service_worker", "manifest", "health"},
    # The link's token is the key; whoever opens it sees only the vote's films (web/api_vote.py).
    "token": {"vote_page", "vote_status", "cast_vote"},
}
FEEDS = {"calendar_feed", "rss_feed", "tile", "sensors"}
# Scoped reads fetched for both profiles; the marker must show for A and never for B.
PROBES = {
    "tonight": "/", "watchlist": "/watchlist", "settings_page": "/settings",
    "services_page": "/settings/services", "status_page": "/settings/data", "about_page": "/settings/about",
    "stats_page": "/stats", "seen_page": "/seen", "subscriptions_page": "/subscriptions",
    "abroad": "/api/abroad?services=MUBI", "download_backup": "/api/backup",
    "film_changes": "/api/changes/949", "list_favorites": "/api/favorites", "own_watchlist": "/api/watchlist",
    "list_flags": "/api/flags", "greyed_out": "/api/greyouts", "list_seen": "/api/seen",
    "latest_result": "/api/latest", "list_profiles": "/api/profiles", "sensors": "/api/sensors",
    "get_settings": "/api/settings", "get_status": "/api/status", "calendar_feed": "/calendar.ics",
    "rss_feed": "/feed.xml", "tile": "/tile",
}  # fmt: skip
VISIBLE_TO_A = {
    "latest_result", "list_favorites", "list_seen", "own_watchlist", "get_settings",
    "download_backup", "rss_feed", "tile",
}  # fmt: skip
# Routes with their own test below (they need TMDB, a scan id or a body).
OWN_TESTS = {
    "add_favorite", "update_favorite", "remove_favorite", "set_flag", "clear_flag", "reset_greyed_out",
    "add_seen", "remove_seen", "import_seen", "add_to_watchlist", "remove_from_watchlist",
    "import_watchlist", "preview_watchlist_import", "preview_seen_import", "put_settings", "start_scan",
    "scan_status", "cancel_scan", "notify_test", "other_film", "search_other_films",
    "together_result", "create_vote",
}  # fmt: skip


def _rule_url(rule) -> str:
    """A URL for a rule, with a made-up value for each <converter:name>."""
    return re.sub(r"<(int:)?\w+>|<path:\w+>", lambda m: "1" if m.group(1) else "x", rule.rule)


def _rules(client, names: set[str]) -> list:
    return [r for r in client.application.url_map.iter_rules() if r.endpoint in names]


def _mine(store) -> list[dict]:
    return store.list_favorites(profile_id=1)


@pytest.fixture
def anna(store):
    return store.add_profile("Anna", "anna@example.org")


@pytest.fixture
def mine(store, settings):
    """Profile 1 ("A") owns one of everything; the marker is in every film title."""
    store.add_favorite({"key": "949", "title": "Zzmarker Heat"}, profile_id=1)
    store.set_flag("348", "watched", profile_id=1)
    seen = validation.clean_seen({"tmdb_id": 949, "title": "Zzmarker Heat", "seen_on": "2020-01-01"})
    store.add_seen(seen, profile_id=1)
    store.add_watchlist_item(949, "Zzmarker Heat", 1995, profile_id=1)
    store.save_scan("DE", "letterboxd", None, [HEAT], [], {}, profile_id=1)
    store.add_changes("DE", [ADDED], profile_id=1)
    store.create_job("job-a", "DE", "manual", 1.0, profile_id=1)
    settings.update({"letterboxd_username": MARK, "subscriptions": ["MUBI"], "costs": {"MUBI": {"price": 9}}})


def _as(client, profile_id: int) -> None:
    client.set_cookie("wl_profile", str(profile_id))


def _body(client, url: str, **kwargs) -> str:
    response = client.get(url, **kwargs)
    assert response.status_code == 200, url
    return response.get_data(as_text=True).lower()


# ----- the route table -----


def test_every_route_is_classified(client):
    endpoints = {rule.endpoint for rule in client.application.url_map.iter_rules()} | {"health"}
    classes = list(CLASSES.values())
    assert endpoints == set().union(*classes), "classify the new route in CLASSES (and test it if scoped)"
    assert sum(len(c) for c in classes) == len(set().union(*classes)), "a route is in two classes"


def test_the_table_agrees_with_login_mode(client):
    assert CLASSES["admin"] == auth.ADMIN
    assert CLASSES["token"] == auth.VOTE
    assert CLASSES["scoped"] | CLASSES["shared"] | CLASSES["public"] - {"health"} <= auth.OWN


def test_every_scoped_route_has_a_probe_or_a_test(client):
    assert CLASSES["scoped"] == set(PROBES) | OWN_TESTS


def test_scoped_probes_are_get_routes(client):
    for rule in _rules(client, set(PROBES)):
        assert "GET" in rule.methods, rule.endpoint


# ----- B never sees A's data -----


def test_profile_b_sees_nothing_of_a(client, store, mine, anna):
    shown_to_a = set()
    for name, url in PROBES.items():
        if MARK in _body(client, url):
            shown_to_a.add(name)
    assert VISIBLE_TO_A <= shown_to_a, "the probes do not see profile A's own data"
    assert len(client.get("/api/changes/949").get_json()) == 1
    _as(client, anna)
    assert client.get("/api/changes/949").get_json() == []
    for name, url in PROBES.items():
        if name == "download_backup":  # no login: everyone is the admin and exports every profile
            continue
        assert MARK not in _body(client, url), f"LEAK in {name}"
        assert MARK not in _body(client, url + ("&" if "?" in url else "?") + "profile=999"), name


def test_a_cookie_or_query_for_b_shows_b_and_the_default_stays_a(client, mine, anna):
    assert MARK in _body(client, "/api/latest")
    assert MARK not in _body(client, f"/api/latest?profile={anna}")
    _as(client, anna)
    assert MARK not in _body(client, "/api/latest")
    assert MARK in _body(client, "/api/latest?profile=1")  # no login: the person may switch on purpose


def test_other_film_and_search_know_only_the_own_watchlist(client, monkeypatch, mine, anna):
    bundle = {"details": {"tmdb_title": "Zzmarker Heat", "release_date": "1995-12-15"}, "providers": {}}
    monkeypatch.setattr(tmdb, "get_movie_bundle", lambda *a, **k: bundle)
    found = [{"tmdb_id": 949, "title": "Heat", "original_title": "Heat", "year": 1995, "poster_path": None}]
    monkeypatch.setattr(tmdb, "search_movies", lambda *a, **k: found)
    assert client.get("/api/film/949").get_json()["in_watchlist"] is True
    assert client.get("/api/search?q=heat").get_json()["films"] == []
    _as(client, anna)
    assert client.get("/api/film/949").get_json()["in_watchlist"] is False
    assert [f["tmdb_id"] for f in client.get("/api/search?q=heat").get_json()["films"]] == [949]


def test_feeds_with_a_token_show_that_profile_only(client, store, mine, anna):
    mine_token, anna_token = auth.feed_token(store, 1), auth.feed_token(store, anna)
    assert mine_token != anna_token
    for name in FEEDS:
        url = PROBES[name]
        assert MARK in _body(client, f"{url}?token={mine_token}") or name in {"calendar_feed", "sensors"}
        for extra in ("", "&profile=1"):  # the cookie and ?profile= do not outrank the token
            _as(client, 1)
            assert MARK not in _body(client, f"{url}?token={anna_token}{extra}"), name
        assert (
            client.get(f"{url}?token={anna_token}", headers={"Authorization": "Bearer x"}).status_code == 200
        )
    bearer = {"Authorization": f"Bearer {anna_token}"}
    assert MARK not in _body(client, "/api/sensors?profile=1", headers=bearer)


# ----- B cannot change A's rows by passing A's ids -----


def test_favorites_of_a_survive_b(client, store, mine, anna):
    before = _mine(store)
    _as(client, anna)
    assert client.patch("/api/favorites/949", json={"status": "watched", "notes": "x"}).status_code == 200
    assert client.delete("/api/favorites/949").status_code == 200
    assert _mine(store) == before and store.list_favorites(profile_id=anna) == []


def test_flags_and_greyouts_of_a_survive_b(client, store, mine, anna):
    before = store.list_flags(profile_id=1)
    _as(client, anna)
    client.put("/api/flags/348", json={"flag": "not_now"})
    client.delete("/api/flags/348")
    client.post("/api/greyouts/reset")
    assert store.list_flags(profile_id=1) == before and store.list_flags(profile_id=anna) == []


def test_a_viewing_of_a_cannot_be_deleted_by_b(client, store, mine, anna):
    seen_id = store.list_seen(profile_id=1)[0]["id"]
    _as(client, anna)
    assert client.delete(f"/api/seen/{seen_id}").status_code == 404
    assert len(store.list_seen(profile_id=1)) == 1
    mark = {"tmdb_id": 949, "title": "Heat", "seen_on": "2021-01-01"}
    assert client.post("/api/seen", json=mark).status_code == 201
    assert (
        client.post("/api/seen/import", json={"films": [{**mark, "seen_on": "2022-01-01"}]}).status_code
        == 200
    )
    assert len(store.list_seen(profile_id=1)) == 1 and len(store.list_seen(profile_id=anna)) == 2
    assert [i["tmdb_id"] for i in store.list_watchlist_items(profile_id=1)] == [
        949
    ]  # B's add did not touch it


def test_the_own_watchlist_of_a_survives_b(client, store, mine, anna):
    _as(client, anna)
    assert client.delete("/api/watchlist/949").status_code == 404
    assert (
        client.post(
            "/api/watchlist/import", json={"films": [{"tmdb_id": 5, "title": "B", "year": 2000}]}
        ).status_code
        == 200
    )
    assert [i["tmdb_id"] for i in store.list_watchlist_items(profile_id=1)] == [949]
    assert [i["tmdb_id"] for i in store.list_watchlist_items(profile_id=anna)] == [5]


def test_scans_of_a_are_unknown_to_b(client, store, service, mine, anna):
    _as(client, anna)
    assert client.get("/api/scan/job-a").status_code == 404
    assert client.post("/api/scan/job-a/cancel").status_code == 404
    assert store.get_job("job-a")["status"] == "running"  # not cancelled
    job = client.post("/api/scan", json={"country": "DE"}).get_json()["job_id"]
    assert [j["id"] for j in store.list_jobs(profile_id=anna)] == [job] != ["job-a"]
    assert [j["id"] for j in store.list_jobs(profile_id=1)] == ["job-a"]


def test_settings_of_a_survive_b(client, settings, mine, anna):
    _as(client, anna)
    assert (
        client.put("/api/settings", json={"letterboxd_username": "other", "subscriptions": []}).status_code
        == 200
    )
    assert settings.for_profile(1).letterboxd_username == MARK
    assert settings.for_profile(1).subscriptions() == ["MUBI"]
    assert client.get("/api/settings").get_json()["letterboxd_username"] == "other"


def test_ids_in_the_body_or_on_a_write_url_are_not_trusted(client, store, settings, mine, anna):
    _as(client, anna)
    body = {"profile_id": 1, "profile": 1, "profile_ids": [1]}
    assert (
        client.post("/api/favorites?profile=1", json={"key": "7", "title": "Seven", **body}).status_code
        == 200
    )
    assert client.put("/api/flags/7?profile=1", json={"flag": "watched", **body}).status_code == 200
    assert client.put("/api/settings?profile=1", json={"weekly_hours": 7, **body}).status_code < 500
    assert (
        client.post("/api/seen?profile=1", json={"tmdb_id": 7, "title": "Seven", **body}).status_code == 201
    )
    assert [f["key"] for f in store.list_favorites(profile_id=anna)] == ["7"]
    assert [f["key"] for f in store.list_flags(profile_id=anna)] == ["7"]
    assert [e["tmdb_id"] for e in store.list_seen(profile_id=anna)] == [7]
    assert [f["key"] for f in _mine(store)] == ["949"] and len(store.list_seen(profile_id=1)) == 1
    assert [f["key"] for f in store.list_flags(profile_id=1)] == ["348"]
    assert settings.for_profile(1).as_dict()["weekly_hours"] != 7


def test_a_vote_shows_only_its_films_and_b_cannot_vote_on_films_of_a(client, store, mine, anna):
    up = {"key": "14160", "tmdb_id": 14160, "title": "Up", "year": 2009, "providers": {"MUBI": ["flatrate"]}}
    store.save_scan("DE", "letterboxd", None, [HEAT, up], [], {}, profile_id=1)
    made = client.post("/api/vote", json={"tmdb_ids": [949, 14160]})
    assert made.status_code == 201
    token = made.get_json()["token"]
    _as(client, anna)  # B opens A's link: the two films, none of A's favorites, settings or profile
    client.delete_cookie(f"wl_vote_{token}")
    answer = client.get(f"/api/vote/{token}").get_json()
    assert answer["role"] == "guest" and [film["tmdb_id"] for film in answer["films"]] == [949, 14160]
    assert "profile" not in str(answer) and "a_key" not in answer and "b_key" not in answer
    assert set(answer["films"][0]) == {
        "tmdb_id", "key", "title", "year", "runtime", "poster_path", "service", "logo_path", "watch_url",
    }  # fmt: skip
    page = _body(client, f"/vote/{token}")
    assert MARK not in page and "wl_profile" not in str(client.get(f"/vote/{token}").headers)
    # B has no scan with these films: no vote over A's list, unless B votes together with A.
    assert client.post("/api/vote", json={"tmdb_ids": [949, 14160]}).status_code == 400
    assert client.post("/api/vote", json={"tmdb_ids": [949, 14160], "with": [1]}).status_code == 201


def test_garbage_profile_values_fall_back_without_an_error(client, mine, anna):
    for value in ("abc", "-1", "0", "99999999999999999999999999", "1.5", "", "%00"):
        assert client.get(f"/api/flags?profile={value}").status_code == 200, value
        client.set_cookie("wl_profile", value)
        assert client.get("/api/flags").status_code == 200, value


# ----- login mode: a friend stays in their own profile -----


@pytest.fixture
def login(monkeypatch, store):
    monkeypatch.setenv("WATCHLIST_CF_TEAM_DOMAIN", TEAM)
    monkeypatch.setenv("WATCHLIST_CF_AUD", AUD)
    monkeypatch.setenv("WATCHLIST_ADMIN_EMAILS", "me@example.org")
    monkeypatch.setitem(auth._clients, TEAM, FakeKeys())
    store.rename_profile(1, "Me", "me@example.org")


@pytest.mark.usefixtures("login")
class TestFriendInLoginMode:
    def test_nothing_works_without_a_token(self, client, anna):
        for rule in client.application.url_map.iter_rules():
            method = sorted(rule.methods - {"HEAD", "OPTIONS"})[0]
            assert client.open(_rule_url(rule), method=method).status_code == 401, rule.rule

    def test_an_unknown_email_gets_nothing(self, client, anna):
        for rule in _rules(client, CLASSES["scoped"]):
            method = sorted(rule.methods - {"HEAD", "OPTIONS"})[0]
            response = client.open(_rule_url(rule), method=method, headers=signed("stranger@example.org"))
            assert response.status_code == 403, rule.rule

    def test_a_friend_cannot_switch_profile_by_query_or_cookie(self, client, store, mine, anna):
        headers = signed()
        for cookie in ("1", str(anna)):
            client.set_cookie("wl_profile", cookie)
            for name, url in PROBES.items():
                joined = url + ("&" if "?" in url else "?") + "profile=1"
                with client:
                    response = client.get(joined, headers=headers)
                    assert response.status_code == 200, name
                    assert flask.g.profile_id == anna, name
                assert MARK not in response.get_data(as_text=True).lower(), f"LEAK in {name}"
        assert client.post("/api/profiles/active", json={"id": 1}, headers=headers).status_code == 403

    def test_a_friend_cannot_reach_admin_routes(self, client, anna):
        for rule in _rules(client, CLASSES["admin"]):
            for method in sorted(rule.methods - {"HEAD", "OPTIONS"}):
                response = client.open(_rule_url(rule), method=method, headers=signed())
                assert response.status_code == 403, f"{method} {rule.rule}"

    def test_writes_with_the_cookie_of_a_land_in_the_friends_profile(self, client, store, mine, anna):
        headers = signed()
        client.set_cookie("wl_profile", "1")
        client.post("/api/favorites?profile=1", json={"key": "7", "title": "Seven"}, headers=headers)
        client.patch("/api/favorites/949", json={"status": "watched"}, headers=headers)
        client.delete("/api/favorites/949?profile=1", headers=headers)
        seen_id = store.list_seen(profile_id=1)[0]["id"]
        assert client.delete(f"/api/seen/{seen_id}", headers=headers).status_code == 404
        assert client.get("/api/scan/job-a", headers=headers).status_code == 404
        assert client.post("/api/scan/job-a/cancel", headers=headers).status_code == 404
        assert [f["key"] for f in store.list_favorites(profile_id=anna)] == ["7"]
        assert [f["key"] for f in _mine(store)] == ["949"]
        assert len(store.list_seen(profile_id=1)) == 1

    def test_a_friend_cannot_restore_a_backup_over_others(self, client, mine, anna):
        upload = {"backup": (io.BytesIO(b'{"version": 1}'), "backup.json")}
        response = client.post("/api/backup", data=upload, headers=signed())
        assert response.status_code == 403

    def test_the_export_of_a_friend_holds_no_marker(self, client, mine, anna):
        assert MARK not in client.get("/api/backup", headers=signed()).get_data(as_text=True).lower()

    def test_feed_tokens_open_only_their_own_profile(self, client, store, mine, anna):
        secret = auth.feed_token(store, anna)
        for name in FEEDS:
            url = PROBES[name]
            answer = client.get(f"{url}?token={secret}&profile=1")
            assert answer.status_code == 200 and MARK not in answer.get_data(as_text=True).lower(), name
            assert client.get(f"{url}?token={auth.feed_token(store, 1)}x").status_code == 401, name
        assert client.get(f"/api/favorites?token={secret}").status_code == 401

    def test_a_vote_link_opens_for_anyone_signed_in_even_without_a_profile(self, client, store, mine, anna):
        up = {"key": "1", "tmdb_id": 1, "title": "Up", "providers": {"MUBI": ["flatrate"]}}
        store.save_scan("DE", "letterboxd", None, [HEAT, up], [], {}, profile_id=1)
        made = client.post("/api/vote", json={"tmdb_ids": [949, 1]}, headers=signed("me@example.org"))
        token = made.get_json()["token"]
        guest = signed("stranger@example.org")
        client.delete_cookie(f"wl_vote_{token}")
        assert client.get(f"/vote/{token}", headers=guest).status_code == 200
        vote = client.put(f"/api/vote/{token}", json={"tmdb_id": 1, "like": True}, headers=guest)
        assert vote.status_code == 200 and vote.get_json()["role"] == "b"
        assert client.get(f"/vote/{token}").status_code == 401  # Access still guards it
        # A friend may not build a vote over A's films unless A agreed to Together.
        body = {"tmdb_ids": [949, 1], "with": [1]}
        assert client.post("/api/vote", json=body, headers=signed()).status_code == 403

    def test_together_shows_a_friend_only_profiles_that_agreed(self, client, store, settings, mine, anna):
        headers = signed()
        ben = store.add_profile("Ben")
        settings.for_profile(ben).update({"together_visible": True})
        store.save_scan("DE", "letterboxd", None, [], [], {}, profile_id=anna)
        # Profile 1 has not agreed: 403, like an unknown profile, and nothing of A in the answer.
        for asked in ("1", f"1,{ben}", "424242"):
            answer = client.get(f"/api/together?with={asked}", headers=headers)
            assert answer.status_code == 403, asked
            assert MARK not in answer.get_data(as_text=True).lower()
        tonight = _body(client, "/", headers=headers)
        assert 'data-name="ben"' in tonight and 'data-name="me"' not in tonight
        assert client.get(f"/api/together?with={ben}", headers=headers).status_code == 200
        # Once A agrees, the friend may pick A too (the gate is the consent, not a broken route).
        settings.update({"together_visible": True})
        assert 'data-name="me"' in _body(client, "/", headers=headers)
        assert '"name":"me"' in _body(client, "/api/together?with=1", headers=headers)  # A's film: seen
        # Switched off again: closed at once.
        settings.update({"together_visible": False})
        assert client.get("/api/together?with=1", headers=headers).status_code == 403
