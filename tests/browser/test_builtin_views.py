"""Browser tests: the ready-made views in the Views menu."""

import pytest

from tests.browser.helpers import visible_titles

playwright_api = pytest.importorskip("playwright.sync_api")

pytestmark = pytest.mark.browser


def test_ready_made_views_sit_above_the_own_ones_and_set_filters(app_server, page):
    expect = playwright_api.expect
    page.goto(app_server["url"] + "/watchlist")
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    page.locator("#views-pop summary").click()
    items = page.locator("#views-menu [data-builtin-view]")
    assert items.all_text_contents() == [
        "Hidden gems",
        "Short but highly rated",
        "Only on one of my services",
        "Forgotten favorites",
    ]
    expect(page.locator("#views-menu [data-remove-view]")).to_have_count(0)
    items.nth(2).click()
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    expect(page.locator("#provider-count-filter")).to_have_value("only1")
    assert visible_titles(page) == ["Heat"]


def test_hidden_gems_link_shows_a_chip_that_clears(app_server, page):
    expect = playwright_api.expect
    page.goto(app_server["url"] + "/watchlist?tmdb=7.5&maxvotes=2000")
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    expect(page.locator("#max-votes")).to_have_value("2000")
    chip = page.locator('.filter-chip[data-filter-id="max-votes"]')
    expect(chip).to_contain_text("2,000")
    # The test films carry no vote count, so a vote ceiling leaves none of them.
    assert visible_titles(page) == []
    chip.locator(".chip-remove").click()
    expect(page.locator("#max-votes")).to_have_value("0")
    assert visible_titles(page) == ["Heat"]  # Alien streams only on a service that is not ticked
    assert "maxvotes" not in page.url
