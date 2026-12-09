"""One base set on every page: the same watchlist total and the same extra groups, in the same words."""

from watchlist_app import base, matches

EXTRA = ' · +1 coming soon · <a href="/settings/matches">+2 to check</a>'


def test_pages_agree_on_the_watchlist_total(client, store, monkeypatch):
    results = [
        {"key": "1", "title": "Heat", "providers": {"Netflix": ["flatrate"]}},
        # Rentable now with a home release still ahead: on the watchlist, not coming soon.
        {"key": "2", "title": "Fresh", "providers": {"Apple TV": ["rent"]}, "home_date": "2999-01-01"},
    ]
    unavailable = [
        {"key": "3", "title": "Soon", "providers": {}, "cinema_date": "2999-01-01"},
        {"key": "4", "title": "Gone", "providers": {}},
    ]
    store.save_scan("DE", "letterboxd", None, results, unavailable, {}, profile_id=1)
    # To check: a film on this list and one TMDB did not find; another profile's film does not count.
    rows = [
        {"tmdb_id": 1, "reason": "year"},
        {"tmdb_id": None, "reason": "not_found"},
        {"tmdb_id": 99, "reason": "year"},
    ]
    monkeypatch.setattr(matches, "list_matches", lambda *a, **k: rows)

    # /watchlist and /stats count in the browser (baseCounts, toCheckCount) from these films.
    latest = client.get("/api/latest").get_json()
    assert base.base_counts(latest) == {
        "watchlist": 3,
        "available": 2,
        "not_available": 1,
        "coming_soon": 1,
        "to_check": 0,
    }
    status = client.get("/settings/data").get_data(as_text=True)
    assert f"Watchlist: <strong>3</strong> films{EXTRA}</div>" in status
    subscriptions = client.get("/subscriptions").get_data(as_text=True)
    assert f"of 3 films{EXTRA})." in subscriptions
