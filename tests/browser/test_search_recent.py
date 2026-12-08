"""Browser tests: the empty search dialog lists recently viewed films and recent searches."""

import pytest

playwright_api = pytest.importorskip("playwright.sync_api")

pytestmark = pytest.mark.browser


def open_search(page):
    page.keyboard.press("/")
    playwright_api.expect(page.locator("#search-dialog")).to_be_visible()
    page.keyboard.press("Backspace")  # reopening selects the last query; delete it to see the recent lists


def test_recent_films_and_searches_are_listed_clickable_and_clearable(app_server, page):
    expect = playwright_api.expect
    page.goto(app_server["url"] + "/watchlist")
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    expect(page.locator("article.film").first).to_be_visible(timeout=15000)
    open_search(page)
    expect(page.locator("#search-results [role=option]")).to_have_count(0)  # nothing yet, nothing shown
    page.keyboard.type("alien")
    page.keyboard.press("ArrowDown")
    page.keyboard.press("Enter")
    expect(page.locator("#film-details-title")).to_have_text("Alien")
    page.locator("#film-details-modal").get_by_role("button", name="Close").click()
    expect(page.locator("#film-details-modal")).to_be_hidden()
    open_search(page)
    results = page.locator("#search-results")
    expect(results).to_contain_text("Recently viewed")
    expect(results).to_contain_text("Recent searches")
    options = results.locator("[role=option]")
    expect(options).to_have_count(2)
    expect(options.first).to_contain_text("Alien")
    # Keyboard: arrow keys and Enter on a recent search run it again.
    page.keyboard.press("ArrowDown")
    page.keyboard.press("ArrowDown")
    expect(options.nth(1)).to_have_attribute("aria-selected", "true")
    page.keyboard.press("Enter")
    expect(page.locator("#search-input")).to_have_value("alien")
    page.locator("#search-input").fill("")
    expect(options).to_have_count(2)
    # A recent film opens like a result.
    options.first.click()
    expect(page.locator("#film-details-title")).to_have_text("Alien")
    page.locator("#film-details-modal").get_by_role("button", name="Close").click()
    expect(page.locator("#film-details-modal")).to_be_hidden()
    open_search(page)
    results.get_by_role("button", name="Clear").first.click()
    expect(results).not_to_contain_text("Recently viewed")
    expect(results).to_contain_text("Recent searches")
    results.get_by_role("button", name="Clear").click()
    expect(options).to_have_count(0)
