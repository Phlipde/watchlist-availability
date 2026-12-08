"""Browser tests: the status line and the rating source on a watchlist card."""

import pytest

playwright_api = pytest.importorskip("playwright.sync_api")

pytestmark = pytest.mark.browser


def test_card_says_on_your_services_and_names_the_rating_source(app_server, page):
    expect = playwright_api.expect
    page.goto(app_server["url"] + "/watchlist")
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    card = page.locator('article.film[data-key="949"]')
    expect(card.locator(".card-status")).to_have_text("On your services")
    expect(card.locator(".card-status")).to_have_class(r"pill pill-ok card-status")
    rating = card.locator(".year .rating")
    expect(rating).to_have_attribute("data-tip", "TMDB rating")
    assert "rating" in rating.text_content()


def test_card_meta_line_is_not_cut_off_on_a_phone(app_server, page):
    page.set_viewport_size({"width": 375, "height": 800})
    page.goto(app_server["url"] + "/watchlist")
    playwright_api.expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    # Even a long line ("ends 23:10" included) wraps instead of being clipped by an ellipsis.
    clipped = page.locator('article.film[data-key="949"] .year').evaluate(
        "el => { el.append(' · ends 23:10 and more words to force a long line');"
        " return el.scrollWidth > el.clientWidth; }"
    )
    assert not clipped
