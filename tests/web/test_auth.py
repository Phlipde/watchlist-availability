"""Login mode behind Cloudflare Access (web/auth.py): only a signed token picks the profile."""

import json
import re
import time

import flask
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa

from web import auth

TEAM = "https://team.example.org"
AUD = "test-aud"
KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
OTHER_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


class FakeKeys:
    """Stands in for PyJWKClient: no network, always our test key."""

    def get_signing_key_from_jwt(self, token):
        return type("Key", (), {"key": KEY.public_key()})()


def token(email="anna@example.org", *, aud=AUD, iss=TEAM, exp=None, key=KEY) -> str:
    claims = {"email": email, "aud": [aud], "iss": iss, "exp": exp or time.time() + 600}
    return jwt.encode(claims, key, algorithm="RS256")


def signed(email="anna@example.org", **kwargs) -> dict:
    return {auth.TOKEN_HEADER: token(email, **kwargs)}


@pytest.fixture(autouse=True)
def login_mode(monkeypatch):
    monkeypatch.setenv("WATCHLIST_CF_TEAM_DOMAIN", TEAM)
    monkeypatch.setenv("WATCHLIST_CF_AUD", AUD)
    monkeypatch.setenv("WATCHLIST_ADMIN_EMAILS", "me@example.org")
    monkeypatch.setitem(auth._clients, TEAM, FakeKeys())


@pytest.fixture
def anna(store):
    store.rename_profile(1, "Me", "me@example.org")
    return store.add_profile("Anna", "anna@example.org")


def test_every_endpoint_is_classified(client):
    # /health is registered in app.py, not by register_routes.
    endpoints = {rule.endpoint for rule in client.application.url_map.iter_rules()} | {"health"}
    sets = (auth.PUBLIC, auth.ADMIN, auth.OWN, auth.VOTE)
    assert endpoints == set().union(*sets), "classify new endpoints in web/auth.py"
    assert sum(len(s) for s in sets) == len(set().union(*sets)), "an endpoint is in two sets"


def test_off_without_the_cloudflare_settings(client, monkeypatch, anna):
    monkeypatch.delenv("WATCHLIST_CF_AUD")
    monkeypatch.delenv("WATCHLIST_CF_TEAM_DOMAIN")
    assert client.get("/api/flags").status_code == 200


@pytest.mark.parametrize("missing", ["WATCHLIST_CF_AUD", "WATCHLIST_CF_TEAM_DOMAIN"])
def test_a_half_filled_config_refuses_everyone(client, monkeypatch, anna, missing):
    monkeypatch.delenv(missing)
    assert client.get("/api/flags", headers=signed()).status_code == 401


@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"Cf-Access-Authenticated-User-Email": "me@example.org"},  # the plain header alone is not trusted
        signed(exp=time.time() - 3600),
        signed(aud="other-app"),
        signed(iss="https://other.example.org"),
        signed(key=OTHER_KEY),
        {auth.TOKEN_HEADER: "not-a-token"},
    ],
)
def test_requests_without_a_valid_token_get_401(client, anna, headers):
    response = client.get("/api/flags", headers=headers)
    assert response.status_code == 401
    assert client.get("/watchlist", headers=headers).status_code == 401


def test_unknown_email_gets_403(client, anna):
    assert client.get("/api/flags", headers=signed("stranger@example.org")).status_code == 403


def test_a_friend_always_gets_their_own_profile(client, anna):
    headers = signed()
    client.set_cookie("wl_profile", "1")
    with client:
        client.get("/api/flags?profile=1", headers=headers)
        assert flask.g.profile_id == anna
    assert [p["id"] for p in client.get("/api/profiles", headers=headers).get_json()] == [anna]


def test_a_friend_cannot_reach_admin_endpoints(client, anna):
    headers = signed()
    assert client.post("/api/profiles/active", json={"id": 1}, headers=headers).status_code == 403
    assert client.post("/api/profiles", json={"name": "X"}, headers=headers).status_code == 403
    assert client.delete("/api/profiles/1", headers=headers).status_code == 403
    assert client.get("/api/together?with=1", headers=headers).status_code == 403
    assert client.get("/settings/profiles", headers=headers).status_code == 403
    assert client.get("/api/matches", headers=headers).status_code == 403
    assert client.put("/api/settings", json={"scan_interval_hours": 6}, headers=headers).status_code == 403
    assert client.put("/api/settings", json={"weekly_hours": 6}, headers=headers).status_code == 200


def test_a_friends_export_holds_only_their_profile(client, store, anna):
    backup = json.loads(client.get("/api/backup", headers=signed()).data)
    assert [p["name"] for p in backup["profiles"]] == ["Anna"]
    assert backup["settings"] == {} and backup["matches"] == []


def test_the_admin_may_switch_profiles_and_export_everything(client, anna):
    headers = signed("me@example.org")
    with client:
        client.get(f"/api/flags?profile={anna}", headers=headers)
        assert flask.g.profile_id == anna
    with client:
        client.get("/api/flags", headers=headers)
        assert flask.g.profile_id == 1  # the e-mail, not the lowest id
    backup = json.loads(client.get("/api/backup", headers=headers).data)
    assert [p["name"] for p in backup["profiles"]] == ["Me", "Anna"]
    assert client.get("/settings/profiles", headers=headers).status_code == 200


def test_a_friends_status_lists_no_title_matches(client, monkeypatch, anna):
    from watchlist_app import matches

    other = {"film_key": "lb:secret", "title": "Someone else's film", "reason": "not_found"}
    monkeypatch.setattr(matches, "list_matches", lambda store, *a, **k: [other])
    assert "Someone else" not in client.get("/api/status", headers=signed()).get_data(as_text=True)
    assert "Someone else" in client.get("/api/status", headers=signed("me@example.org")).get_data(
        as_text=True
    )


def test_a_friend_can_save_settings_while_the_page_sends_the_unchanged_interval(client, settings, anna):
    same = {"scan_interval_hours": settings.scan_interval_hours, "weekly_hours": 7}
    assert client.put("/api/settings", json=same, headers=signed()).status_code == 200


def test_a_friend_does_not_see_the_admin_links(client, anna):
    for path in ("/settings", "/settings/data"):
        html = client.get(path, headers=signed()).get_data(as_text=True)
        assert "/settings/profiles" not in html and "/settings/matches" not in html
        assert 'id="backup-file"' not in html
    assert "/settings/profiles" in client.get("/settings", headers=signed("me@example.org")).get_data(
        as_text=True
    )


def test_a_friends_notification_cannot_reach_a_private_address(client, store, monkeypatch, anna):
    from watchlist_app import notifications

    sent = []
    monkeypatch.setattr(notifications.requests, "post", lambda *a, **k: sent.append(a))
    client.put(
        "/api/settings",
        json={"notify_kind": "webhook", "notify_url": "http://169.254.169.254/x"},
        headers=signed(),
    )
    response = client.post("/api/notify/test", headers=signed())
    assert response.status_code == 400 and "private network" in response.get_json()["error"]
    assert sent == []


def test_feeds_open_with_the_profiles_token_without_signing_in(client, store, anna):
    secret = auth.feed_token(store, anna)
    assert auth.feed_token(store, anna) == secret  # made once, then kept
    for path in ("/calendar.ics", "/feed.xml", "/tile", "/api/sensors"):
        assert client.get(f"{path}?token={secret}").status_code == 200, path
        assert client.get(f"{path}?token=wrong").status_code == 401, path
    with client:
        client.get(f"/calendar.ics?token={secret}")
        assert flask.g.profile_id == anna and flask.g.admin is False
    # The token opens only the feeds, nothing else.
    assert client.get(f"/api/flags?token={secret}").status_code == 401


def test_the_feed_token_is_not_part_of_a_backup(client, store, anna):
    auth.feed_token(store, anna)
    body = client.get("/api/backup", headers=signed("me@example.org")).get_data(as_text=True)
    assert "feed_token" not in body


def test_the_data_page_shows_the_token_links_and_the_menu_offers_sign_out(client, store, anna):
    html = client.get("/settings/data", headers=signed()).get_data(as_text=True)
    token = auth.feed_token(store, anna)
    assert f'data-copy-url="http://localhost/calendar.ics?token={token}"' in html
    assert token not in re.sub(r"<[^>]*>", "", html)  # the secret is not visible text
    assert "/cdn-cgi/access/logout" in html
