"""GET /api/changes/<film key>: one film's past availability changes."""

import time


def _change(key, provider, change):
    return {"film_key": key, "title": "Heat", "year": 1995, "provider": provider, "change": change}


def test_a_film_gets_its_own_past_changes_newest_first(client, store):
    now = time.time()
    store.add_changes("DE", [_change("lb:heat", "Netflix", "added")], now - 5 * 86400, profile_id=1)
    store.add_changes("DE", [_change("lb:heat", "Sky Go", "removed")], now - 86400, profile_id=1)
    store.add_changes("DE", [_change("lb:heat", "MUBI", "added")], now + 86400, profile_id=1)  # future
    store.add_changes("DE", [_change("lb:alien", "Netflix", "added")], now - 86400, profile_id=1)
    store.add_changes("GB", [_change("lb:heat", "BBC", "added")], now - 86400, profile_id=1)  # other country
    answer = client.get("/api/changes/lb:heat")
    assert answer.status_code == 200
    assert [(c["provider"], c["change"]) for c in answer.get_json()] == [
        ("Sky Go", "removed"),
        ("Netflix", "added"),
    ]


def test_the_key_is_checked_and_an_unknown_film_has_no_changes(client):
    assert client.get("/api/changes/lb:nothing").get_json() == []
    assert client.get("/api/changes/" + "x" * 400).get_json() == []  # cut to 300, matches nothing


def test_seen_survives_the_api_and_a_backup_round_trip(client):
    assert client.put("/api/flags/lb%3Aheat", json={"flag": "seen"}).get_json()["until"] is None
    backup = client.get("/api/backup").get_json()
    assert [(f["key"], f["flag"]) for f in backup["profiles"][0]["flags"]] == [("lb:heat", "seen")]
