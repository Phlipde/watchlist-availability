"""'Vote with someone' (web/api_vote.py, watchlist_app/store_votes.py): a token link, two voters, a result."""

import pytest

from watchlist_app import store_votes
from web import api_vote


def _film(tmdb_id: int, title: str, providers=None) -> dict:
    return {
        "key": str(tmdb_id),
        "tmdb_id": tmdb_id,
        "title": title,
        "year": 2000 + tmdb_id % 20,
        "runtime": 100,
        "poster_path": f"/p{tmdb_id}.jpg",
        "tmdb_url": f"https://www.themoviedb.org/movie/{tmdb_id}",
        "providers": providers if providers is not None else {"Netflix": ["flatrate"]},
    }


FILMS = [_film(i, f"Film {i}") for i in range(1, 11)]
IDS = [film["tmdb_id"] for film in FILMS]


@pytest.fixture
def films(store, settings):
    settings.update({"subscriptions": ["Netflix"]})
    rent_only = _film(99, "Rent only", {"Apple TV": ["rent"]})
    store.save_scan("DE", "letterboxd", None, [*FILMS, rent_only], [], {}, profile_id=1)


def _make(client, ids=IDS) -> str:
    response = client.post("/api/vote", json={"tmdb_ids": ids})
    assert response.status_code == 201, response.get_json()
    return response.get_json()["token"]


def _guest(client):
    """A second browser: its own cookies."""
    return client.application.test_client()


def _vote_all(client, token, liked: set[int]):
    answers = [client.put(f"/api/vote/{token}", json={"tmdb_id": i, "like": i in liked}) for i in IDS]
    assert [answer.status_code for answer in answers] == [200] * len(IDS)
    return answers[-1].get_json()


# ----- the store -----


class TestStore:
    def test_a_vote_keeps_snapshots_and_two_voters(self, store):
        made = store.create_vote([{"tmdb_id": 5, "title": "Heat"}], 100.0, profile_id=1)
        assert len(made["token"]) >= 22 and made["expires_at"] == 100.0 + 24 * 3600
        vote = store.get_vote(made["token"], 200.0)
        assert vote["films"] == [{"tmdb_id": 5, "title": "Heat"}] and vote["b_key"] is None
        assert store.voter_of(vote, made["a_key"]) == "a" and store.voter_of(vote, "nope") is None
        b_key = store.claim_guest(made["token"], 200.0)
        assert b_key and store.claim_guest(made["token"], 201.0) is None  # only one guest
        assert store.voter_of(store.get_vote(made["token"], 202.0), b_key) == "b"
        assert store.set_choice(made["token"], "b", 5, True, 203.0) == {"a": {}, "b": {"5": True}}
        assert store.set_choice(made["token"], "b", 5, False, 204.0)["b"] == {"5": False}  # changeable
        with pytest.raises(ValueError):
            store.set_choice(made["token"], "c", 5, True, 205.0)

    def test_an_expired_vote_is_gone_on_access_and_by_the_daily_clean_up(self, store):
        first = store.create_vote([], 0.0, profile_id=1)
        second = store.create_vote([], 10.0, profile_id=1)
        later = 10.0 + store_votes.VOTE_SECONDS
        assert store.get_vote(first["token"], later) is None
        assert store._read("SELECT token FROM votes") == [(second["token"],)]  # only the one opened
        assert store.set_choice(second["token"], "a", 1, True, later) is None
        assert store.delete_expired_votes(later) == 1
        assert store._read("SELECT count(*) FROM votes") == [(0,)]

    def test_votes_are_not_part_of_the_backup(self, store):
        store.create_vote([{"tmdb_id": 5, "title": "Heat"}], 1e10, profile_id=1)
        assert "vote" not in str(store.export_backup()).lower()

    def test_a_deleted_profile_takes_its_votes(self, store):
        anna = store.add_profile("Anna")
        store.create_vote([], 1e10, profile_id=anna)
        assert store.delete_profile(anna)
        assert store._read("SELECT count(*) FROM votes") == [(0,)]


# ----- the API -----


def test_two_people_vote_and_see_the_films_they_both_liked(client, films):
    token = _make(client)
    guest = _guest(client)
    assert guest.get(f"/api/vote/{token}").get_json()["role"] == "guest"
    mine = _vote_all(client, token, {1, 2, 3, 4})
    assert mine["role"] == "a" and mine["done"] and not mine["other_done"] and mine["matches"] is None
    theirs = _vote_all(guest, token, {2, 3, 4, 9})
    assert theirs["role"] == "b" and theirs["finished"] and theirs["matches"] == [2, 3, 4]
    assert client.get(f"/api/vote/{token}").get_json()["matches"] == [2, 3, 4]


def test_a_third_browser_only_watches(client, films):
    token = _make(client)
    guest = _guest(client)
    guest.put(f"/api/vote/{token}", json={"tmdb_id": 1, "like": True})
    third = _guest(client)
    state = third.get(f"/api/vote/{token}").get_json()
    assert state["role"] == "viewer" and state["mine"] == {} and state["matches"] is None
    assert third.put(f"/api/vote/{token}", json={"tmdb_id": 1, "like": True}).status_code == 403
    _vote_all(client, token, {1})
    _vote_all(guest, token, {1})
    assert third.get(f"/api/vote/{token}").get_json()["matches"] == [1]


def test_a_voter_cannot_answer_for_the_other(client, films):
    token = _make(client)
    response = client.put(f"/api/vote/{token}", json={"tmdb_id": 1, "like": True, "voter": "b"})
    assert response.status_code == 403
    assert (
        client.put(f"/api/vote/{token}", json={"tmdb_id": 1, "like": True, "voter": "a"}).status_code == 200
    )


@pytest.mark.parametrize(
    "body",
    [
        {"tmdb_id": 99, "like": True},  # not one of the ten
        {"tmdb_id": "1", "like": True},
        {"tmdb_id": True, "like": True},  # True == 1 in Python
        {"tmdb_id": 1, "like": "yes"},
        {"tmdb_id": 1},
    ],
)
def test_bad_answers_are_refused(client, films, body):
    token = _make(client)
    assert client.put(f"/api/vote/{token}", json=body).status_code == 400


@pytest.mark.parametrize(
    "ids",
    [
        [1],  # too few
        list(range(1, 12)),  # too many
        [1, 99],  # rent only: not on your services
        [1, 12345],  # not on the list
        "1,2",
        [1, True],
    ],
)
def test_a_vote_needs_two_to_ten_films_on_your_services(client, films, ids):
    assert client.post("/api/vote", json={"tmdb_ids": ids}).status_code == 400


def test_the_snapshot_holds_what_the_card_needs_and_the_maker_gets_a_cookie(client, films):
    response = client.post("/api/vote", json={"tmdb_ids": [1, 2]})
    token = response.get_json()["token"]
    assert response.get_json()["url"].endswith(f"/vote/{token}")
    cookie = response.headers["Set-Cookie"]
    assert f"wl_vote_{token}=" in cookie and "HttpOnly" in cookie and "SameSite=Lax" in cookie
    film = client.get(f"/api/vote/{token}").get_json()["films"][0]
    assert film["service"] == "Netflix" and film["title"] == "Film 1" and film["runtime"] == 100
    assert film["watch_url"] == "https://www.themoviedb.org/movie/1/watch?locale=DE"


def test_unknown_malformed_and_expired_links_are_404(client, films, monkeypatch):
    assert client.get("/api/vote/" + "x" * 24).status_code == 404
    assert client.get("/api/vote/bad!token").status_code == 404
    assert client.put("/api/vote/" + "x" * 24, json={"tmdb_id": 1, "like": True}).status_code == 404
    page = client.get("/vote/" + "x" * 24)
    assert page.status_code == 404 and "This vote has expired" in page.get_data(as_text=True)
    token = _make(client)
    now = api_vote.time.time()
    monkeypatch.setattr(api_vote.time, "time", lambda: now + 24 * 3600 + 1)
    assert client.get(f"/api/vote/{token}").get_json() == {"error": "This vote has expired."}
    assert client.get(f"/vote/{token}").status_code == 404


def test_the_page_is_standalone_and_leaves_the_profile_alone(client, films, store):
    store.add_favorite({"key": "lb:secret", "title": "Zzsecret favorite"}, profile_id=1)
    token = _make(client)
    page = _guest(client).get(f"/vote/{token}")
    html = page.get_data(as_text=True)
    assert page.status_code == 200 and f'data-token="{token}"' in html
    assert "Set-Cookie" not in page.headers and "zzsecret" not in html.lower()
    assert "app-header" not in html and "data-profile" not in html


def test_writes_from_other_sites_are_refused(client, films):
    token = _make(client)
    headers = {"Sec-Fetch-Site": "cross-site"}
    assert client.post("/api/vote", json={"tmdb_ids": IDS}, headers=headers).status_code == 403
    response = client.put(f"/api/vote/{token}", json={"tmdb_id": 1, "like": True}, headers=headers)
    assert response.status_code == 403


def test_open_votes_per_profile_are_limited(client, films, monkeypatch):
    monkeypatch.setattr(api_vote, "MAX_OPEN_VOTES", 2)
    _make(client)
    _make(client)
    assert client.post("/api/vote", json={"tmdb_ids": IDS}).status_code == 429


def test_a_large_body_is_refused(client, films):
    body = {"tmdb_ids": IDS, "padding": "x" * 5000}
    assert client.post("/api/vote", json=body).status_code == 413


def test_together_votes_may_use_a_partners_films_and_services(client, films, store, settings):
    anna = store.add_profile("Anna")
    settings.for_profile(anna).update({"subscriptions": ["MUBI"]})
    store.save_scan(
        "DE", "letterboxd", None, [_film(50, "Anna's", {"MUBI": ["flatrate"]})], [], {}, profile_id=anna
    )
    assert client.post("/api/vote", json={"tmdb_ids": [1, 50]}).status_code == 400
    response = client.post("/api/vote", json={"tmdb_ids": [1, 50], "with": [anna]})
    assert response.status_code == 201
    films = client.get(f"/api/vote/{response.get_json()['token']}").get_json()["films"]
    assert [film["service"] for film in films] == ["Netflix", "MUBI"]
    assert client.post("/api/vote", json={"tmdb_ids": [1, 50], "with": [424242]}).status_code == 403
