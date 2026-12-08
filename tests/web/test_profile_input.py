"""Missing or odd input on the profile-scoped routes is a 400 (or 404 for an id), never a 500."""

import io

import pytest

BAD_BODIES: list = [None, [1], "text", 5, [], {}]  # None: no JSON at all (a plain-text body)

# (method, url, what the route needs): every write route that reads a JSON body.
JSON_WRITES = [
    ("POST", "/api/favorites"),
    ("PATCH", "/api/favorites/949"),
    ("PUT", "/api/flags/949"),
    ("POST", "/api/seen"),
    ("POST", "/api/seen/import"),
    ("POST", "/api/seen/import/preview"),
    ("POST", "/api/watchlist"),
    ("POST", "/api/watchlist/import"),
    ("POST", "/api/watchlist/import/preview"),
    ("PUT", "/api/settings"),
    ("POST", "/api/profiles"),
    ("PUT", "/api/profiles/1"),
    ("POST", "/api/profiles/active"),
    ("PUT", "/api/matches/949"),
]
# Routes that read the body with `request.get_json(silent=True) or {}` and then call .get on it: a JSON
# list, string or number is truthy, so it is not replaced by {} and the .get raises (500).
BUG_NON_DICT = pytest.mark.xfail(strict=True, reason="BUG: a non-object JSON body gives 500, not 400")
HANDLES_NON_DICT = {("POST", "/api/favorites"), ("PUT", "/api/settings")}


def _send(client, method: str, url: str, body):
    if body is None:
        return client.open(url, method=method, data="not json", content_type="text/plain")
    return client.open(url, method=method, json=body)


def _bodies():
    for method, url in JSON_WRITES:
        for body in BAD_BODIES:
            odd = isinstance(body, (list, str, int)) and bool(body)
            marks = [BUG_NON_DICT] if odd and (method, url) not in HANDLES_NON_DICT else []
            yield pytest.param(method, url, body, marks=marks, id=f"{method} {url} {body!r}")


@pytest.mark.parametrize(("method", "url", "body"), list(_bodies()))
def test_a_bad_body_is_a_client_error(client, method, url, body):
    response = _send(client, method, url, body)
    if (method, url, body) == ("PUT", "/api/settings", {}):
        assert response.status_code == 200  # nothing to change is fine
    else:
        assert response.status_code in {400, 404}, (method, url, response.status_code)


@pytest.mark.parametrize(
    ("method", "url", "body"),
    [
        ("POST", "/api/favorites", {"key": "1", "title": ["T"]}),
        ("PATCH", "/api/favorites/1", {"status": "nonsense"}),
        ("PATCH", "/api/favorites/1", {"status": ["x"]}),
        ("PUT", "/api/flags/1", {"flag": "seen"}),
        ("PUT", "/api/flags/1", {"flag": ["watched"]}),
        ("POST", "/api/seen", {"tmdb_id": "abc", "title": "T"}),
        ("POST", "/api/seen", {"tmdb_id": -1, "title": "T"}),
        ("POST", "/api/seen", {"tmdb_id": 10**30, "title": "T"}),
        ("POST", "/api/seen", {"tmdb_id": True, "title": "T"}),
        ("POST", "/api/seen", {"tmdb_id": 1, "title": "T", "seen_on": "2999-01-01"}),
        ("POST", "/api/seen", {"tmdb_id": 1, "title": "T", "seen_on": ["2020-01-01"]}),
        ("POST", "/api/seen", {"tmdb_id": 1, "title": "T", "rating": "lots"}),
        ("POST", "/api/seen/import", {"films": "x"}),
        ("POST", "/api/seen/import", {"films": {"a": 1}}),
        ("POST", "/api/seen/import/preview", {"csv": 5}),
        ("POST", "/api/seen/import/preview", {"csv": ""}),
        ("POST", "/api/watchlist", {"tmdb_id": "x"}),
        ("POST", "/api/watchlist", {"tmdb_id": 0}),
        ("POST", "/api/watchlist/import", {"films": "x"}),
        ("POST", "/api/watchlist/import/preview", {"csv": ["x"]}),
        ("POST", "/api/watchlist/import/preview", {"csv": ""}),
        ("PUT", "/api/settings", {"country": "ZZ"}),
        ("PUT", "/api/settings", {"country": ["DE"]}),
        ("PUT", "/api/settings", {"subscriptions": "MUBI"}),
        ("PUT", "/api/settings", {"costs": "free"}),
        ("PUT", "/api/settings", {"weekly_hours": "lots"}),
        ("PUT", "/api/settings", {"notify_url": 5}),
        ("POST", "/api/profiles", {"name": ""}),
        ("POST", "/api/profiles", {"name": ["x"]}),
        ("POST", "/api/profiles/active", {"id": "1"}),
        ("POST", "/api/profiles/active", {"id": True}),
        ("POST", "/api/profiles/active", {"id": 2**80}),
        ("PUT", "/api/matches/949", {"tmdb_id": "not a film"}),
        pytest.param(
            "PUT",
            "/api/matches/949",
            {"tmdb_id": [1]},
            marks=pytest.mark.xfail(strict=True, reason="BUG: a list as tmdb_id gives 500"),
        ),
    ],
    ids=lambda v: v[:40] if isinstance(v, str) else None,
)
def test_bad_values_are_a_client_error(client, method, url, body):
    response = client.open(url, method=method, json=body)
    assert response.status_code in {400, 404}, (method, url[:40], response.status_code)


@pytest.mark.parametrize(
    "url",
    [
        "/api/latest?country=XX",
        "/api/abroad?country=zz",
        "/api/together?with=abc",
        "/api/together?with=",
        "/api/together?with=1",
        "/api/together?with=99999999999999999999",
        "/api/search?q=a",
        "/api/search?q=" + "x" * 500,
        "/api/film/abc",
        "/api/film/0",
        "/api/film/99999999999999999999",
        "/api/seen/abc",
        "/api/watchlist/abc",
        "/api/scan/" + "x" * 300,
    ],
    ids=lambda v: v[:40],
)
def test_bad_query_or_path_is_a_client_error(client, url):
    assert client.get(url).status_code in {400, 404}, url[:60]


def test_missing_uploads_and_unknown_ids_are_client_errors(client):
    assert client.post("/api/backup").status_code == 400  # no file
    assert client.post("/api/backup", data={"backup": (io.BytesIO(b"{"), "b.json")}).status_code == 400
    assert client.delete("/api/seen/999").status_code == 404
    assert client.delete("/api/watchlist/999").status_code == 404
    assert client.get("/api/scan/nope").status_code == 404
    assert client.post("/api/scan/nope/cancel").status_code == 404
    assert client.post("/api/notify/test").status_code == 400  # no target saved
    assert client.post("/api/scan", json={"country": "ZZ"}).status_code == 400


@pytest.mark.xfail(strict=True, reason="BUG: a non-object JSON body on POST /api/scan gives 500")
def test_scan_with_a_list_body(client):
    assert client.post("/api/scan", json=[1]).status_code == 400


def test_long_or_odd_values_do_not_crash(client):
    long = "x" * 5000
    assert client.post("/api/favorites", json={"key": long, "title": "T"}).status_code < 500
    assert client.patch("/api/favorites/1", json={"notes": {"a": 1}}).status_code < 500
    assert client.put(f"/api/flags/{long}", json={"flag": "watched"}).status_code < 500
    for url in ("/api/latest?country=", f"/api/abroad?services={long}", f"/api/changes/{long}"):
        assert client.get(url).status_code < 500, url[:30]
