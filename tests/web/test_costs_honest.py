"""The subscriptions page marks estimates and shows no euro sign outside the eurozone."""

FILMS = [
    {"key": "1", "title": "Heat", "runtime": 120, "providers": {"Netflix": ["flatrate"]}},
    {"key": "2", "title": "Alien", "runtime": 90, "providers": {"MUBI": ["flatrate"]}},
]


def test_estimates_are_marked_and_missing_prices_named(client, store, settings):
    settings.update({"subscriptions": ["Netflix", "MUBI"]})
    store.save_scan("DE", "letterboxd", None, FILMS, [], {}, profile_id=1)
    client.put("/api/settings", json={"costs": {"Netflix": {"price": "10"}}})
    page = client.get("/subscriptions").get_data(as_text=True)
    assert 'class="est"' in page and "Estimate:" in page
    assert "1 without price" in page
    assert 'data-currency="€"' in page


def test_no_euro_sign_outside_the_eurozone(client, store, settings):
    settings.update({"country": "US", "subscriptions": ["Netflix"]})
    store.save_scan("US", "letterboxd", None, FILMS, [], {}, profile_id=1)
    page = client.get("/subscriptions").get_data(as_text=True)
    assert 'data-currency=""' in page and "€" not in page
