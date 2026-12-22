"""Film titles in the app language: the setting on /settings, the cards, the search and the drawer."""

import pytest

from tests.browser.helpers import open_watchlist

playwright_api = pytest.importorskip("playwright.sync_api")

pytestmark = pytest.mark.browser


def test_film_titles_follow_the_setting(app_server, page):
    expect = playwright_api.expect
    # Polish: the fake TMDB has a Polish title for Heat only. The name is saved, not from the server config:
    # the settings form would send its empty field along and clear that one.
    app_server["settings"].update({"language": "pl", "letterboxd_username": "tester"})
    page.goto(f"{app_server['url']}/settings")
    expect(page.locator("#film-titles")).to_have_value("original")
    page.locator("#film-titles").select_option("local")
    expect(page.locator("#toast")).to_be_visible()
    assert app_server["settings"].film_titles == "local"

    page.goto(app_server["url"] + "/watchlist")  # in Polish: open_watchlist waits for the English "Complete"
    heat = page.locator('article.film[data-key="949"] .film-open')
    expect(heat).to_have_text("Gorączka", timeout=15000)
    page.wait_for_load_state("networkidle")
    expect(heat).to_have_attribute("data-tip", "Heat")

    page.locator("#search-open").click()
    page.locator("#search-input").fill("heat")  # the watchlist title still finds it
    expect(page.locator("#search-results [role=option]").filter(has_text="Gorączka")).to_have_count(1)
    page.keyboard.press("Escape")

    heat.click()
    expect(page.locator("#film-details-content .film-hero-title")).to_have_text("Gorączka")
    expect(page.locator("#film-details-content .film-original-title")).to_have_text("Heat")
    page.keyboard.press("Escape")

    app_server["settings"].update({"film_titles": "original", "language": "en"})
    open_watchlist(page, app_server["url"] + "/watchlist")
    expect(page.locator('article.film[data-key="949"] .film-open')).to_have_text("Heat")
