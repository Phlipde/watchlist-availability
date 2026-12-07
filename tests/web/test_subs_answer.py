"""/subscriptions opens with one answer; /stats links there instead of repeating it."""

from html import unescape
from urllib.parse import unquote


def answer(client):
    return (
        client.get("/subscriptions").get_data(as_text=True).split('class="answer"')[1].split("</section>")[0]
    )


def _scan(store, settings, costs=None):
    settings.update({"subscriptions": ["Netflix", "MUBI"], "costs": costs or {}})
    films = [
        {
            "key": "1",
            "title": "Heat",
            "runtime": 120,
            "providers": {"Netflix": ["flatrate"], "MUBI": ["flatrate"]},
        },
        {"key": "2", "title": "Alien", "runtime": 90, "providers": {"Netflix": ["flatrate"]}},
        {"key": "3", "title": "Ran", "runtime": 150, "providers": {"Disney+": ["flatrate"]}},
        {"key": "4", "title": "Kes", "runtime": 100, "providers": {"Rakuten TV": ["rent"]}},
    ]
    store.save_scan("DE", "letterboxd", None, films, [], {}, profile_id=1)


def test_the_answer_card_comes_before_the_coverage_and_has_one_action_a_row(client, store, settings):
    _scan(store, settings)
    page = client.get("/subscriptions").get_data(as_text=True)
    card = page.split('class="answer"')[1].split("</section>")[0]
    assert page.index('class="answer"') < page.index('class="coverage"')
    assert "Cancel MUBI" in card and "Plan to cancel MUBI…" in card
    assert "Subscribe to Disney+ for a month" in card
    # No price: the saving is said to be unknown, not invented.
    assert "the saving is not known" in card and "Saves" not in card
    for row in card.split('class="answer-row"')[1:]:
        assert row.count('class="btn ') == 1


def test_prices_missing_row_when_nothing_can_be_judged(client, store, settings):
    _scan(store, settings)
    settings.update({"subscriptions": ["Netflix"]})  # Alien is only on Netflix, no price: no verdict
    card = answer(client)
    assert "Keep or cancel: prices missing" in card and "Missing: Netflix" in card


def test_keep_row_names_the_services_without_a_price(client, store, settings):
    # 0.50 a film only on Netflix, long films (not watched within a month): keep. MUBI has no price.
    settings.update({"subscriptions": ["Netflix", "MUBI"], "costs": {"Netflix": {"price": 1.0}}})
    store.save_scan(
        "DE",
        "letterboxd",
        None,
        [
            {"key": "2", "title": "Alien", "runtime": 6000, "providers": {"Netflix": ["flatrate"]}},
            {"key": "5", "title": "Up", "runtime": 6000, "providers": {"Netflix": ["flatrate"]}},
            {"key": "6", "title": "Big", "providers": {"MUBI": ["flatrate"]}},
        ],
        [],
        {},
        profile_id=1,
    )
    card = answer(client)
    assert "Keep the subscriptions with a price" in card and "the price is missing: MUBI" in card


def test_insight_sentences_use_the_watchlist_base(client, store, settings):
    _scan(store, settings)
    page = client.get("/subscriptions").get_data(as_text=True)
    # 4 films on the watchlist: Netflix has 2 (50 %), Alien only there.
    assert "Netflix covers 50 % of your watchlist; 1 film is only there." in page
    assert "MUBI covers 25 % of your watchlist; no film is only there." in page


def test_rent_only_links_tick_the_shops_that_rent_the_films(client, store, settings):
    _scan(store, settings)
    page = client.get("/subscriptions").get_data(as_text=True)
    links = [unquote(unescape(part.split('"')[0])) for part in page.split('href="/watchlist?providers=')[1:]]
    rent = [link for link in links if "cost=rent" in link]
    assert rent and all(link == "Rakuten TV&availability=rent_buy&cost=rent" for link in rent)
    assert 'href="/watchlist?cost=rent"' not in page


def test_stats_page_has_no_subscription_section_of_its_own(client):
    script = client.get("/static/js/stats-sections.js").get_data(as_text=True)
    assert "Are my subscriptions worth it?" not in script and "Subscriptions you do not have" not in script
    assert 'href="/subscriptions"' in script
