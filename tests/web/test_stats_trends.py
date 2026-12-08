"""/stats: trends over months, each with a link that opens the watchlist filtered."""

from watchlist_app.trends import WATCHLIST_ROW


def _trends(client) -> str:
    return client.get("/stats").get_data(as_text=True).split('id="trends"')[1].split("</section>")[0]


def test_two_months_show_coverage_growth_and_exclusives_with_their_links(client, store, settings):
    settings.update({"subscriptions": ["Netflix"]})
    store.record_service_counts(
        "DE", "2026-10-30", {WATCHLIST_ROW: (100, 40), "Netflix": (50, 8)}, profile_id=1
    )
    store.record_service_counts(
        "DE", "2026-11-15", {WATCHLIST_ROW: (110, 55), "Netflix": (60, 12)}, profile_id=1
    )
    store.add_profile("Anna")
    store.record_service_counts("DE", "2026-11-15", {WATCHLIST_ROW: (1, 1)}, profile_id=2)  # not this profile
    html = _trends(client)
    assert "Oct 2026" in html and "50%" in html and "trends-note" not in html
    assert "availability=free,ads,other_subscription,rent_buy,unavailable&amp;unavailable=1" in html
    assert "Show uncovered films" in html and "exclusives-note" not in html
    assert "+10 / 0" in html  # ten more films on the watchlist, none seen
    assert '/watchlist?providers=Netflix&amp;only=1&amp;cost=subscription">Plan a Netflix month' in html
    assert WATCHLIST_ROW not in html


def test_one_month_shows_a_note_instead_of_an_empty_chart(client, store, settings):
    settings.update({"subscriptions": ["Netflix"]})
    store.record_service_counts(
        "DE", "2026-11-15", {WATCHLIST_ROW: (110, 55), "Netflix": (6, 3)}, profile_id=1
    )
    html = _trends(client)
    assert 'id="trends-note"' in html and "one month so far" in html and "bar-track" not in html
    assert 'id="exclusives-note"' in html and "Plan a" not in html


def test_the_subscriptions_page_does_not_list_the_watchlist_row(client, store, settings):
    settings.update({"subscriptions": ["Netflix"]})
    store.record_service_counts("DE", "2026-11-15", {WATCHLIST_ROW: (110, 55)}, profile_id=1)
    assert WATCHLIST_ROW not in client.get("/subscriptions").get_data(as_text=True)
