"""Browser tests: the search dialog ("/" or the magnifier in the header) on the film pages and elsewhere."""

import pytest

from tests.browser.helpers import tick_all_services

playwright_api = pytest.importorskip("playwright.sync_api")

pytestmark = pytest.mark.browser


def open_watchlist(page, url):
    page.goto(url + "/watchlist")
    # Start after the first scan's redraw: it can swallow keys typed into the search.
    playwright_api.expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    playwright_api.expect(page.locator("article.film").first).to_be_visible(timeout=15000)
    page.wait_for_load_state("networkidle")


def test_slash_finds_a_watchlist_film_with_a_typo_and_opens_its_details(app_server, page):
    expect = playwright_api.expect
    open_watchlist(page, app_server["url"])
    page.keyboard.press("/")
    expect(page.locator("#search-dialog")).to_be_visible()
    expect(page.locator("#search-input")).to_be_focused()
    page.keyboard.type("aliem")  # one letter wrong
    hit = page.locator("#search-results [role=option]").filter(has_text="Alien")
    expect(hit).to_have_count(1)
    page.keyboard.press("ArrowDown")
    expect(hit).to_have_attribute("aria-selected", "true")
    page.keyboard.press("Enter")
    expect(page.locator("#search-dialog")).to_be_hidden()
    expect(page.locator("#film-details-title")).to_have_text("Alien")
    page.keyboard.press("Escape")
    expect(page.locator("#film-details-modal")).to_be_hidden()
    # The watchlist's own search field is untouched.
    expect(page.locator("#film-search")).to_have_value("")


def test_an_other_film_opens_in_the_drawer_with_its_offers(app_server, page):
    expect = playwright_api.expect
    open_watchlist(page, app_server["url"])
    page.get_by_role("button", name="Search", exact=True).click()
    page.locator("#search-input").fill("heat")
    options = page.locator("#search-results [role=option]")
    expect(options.filter(has_text="Heat 2")).to_have_count(1)  # TMDB; Heat itself is on the watchlist
    expect(page.locator("#search-results")).to_contain_text("In your watchlist")
    expect(page.locator("#search-results")).to_contain_text("Other films")
    options.filter(has_text="Heat 2").click()
    expect(page.locator("#film-details-title")).to_have_text("Heat 2")
    content = page.locator("#film-details-content")
    expect(content).to_contain_text("Not on your watchlist")
    expect(content.get_by_role("link", name="Add on Letterboxd ↗")).to_have_attribute(
        "href", "https://letterboxd.com/tmdb/111/"
    )
    expect(content.locator('[aria-label^="MUBI"]').first).to_be_attached()
    expect(content.locator(".modal-favorite, .modal-flag")).to_have_count(0)
    assert "film=" not in page.url  # no address: the film is not on this watchlist


def test_slash_on_a_settings_page_shows_an_other_film_in_the_dialog(app_server, page):
    expect = playwright_api.expect
    open_watchlist(page, app_server["url"])  # the scan stores the watchlist
    page.goto(app_server["url"] + "/settings")
    page.wait_for_load_state("networkidle")  # header.js loads the search on its own (dynamic import)
    page.keyboard.press("/")
    expect(page.locator("#search-input")).to_be_focused()
    page.keyboard.type("heat")
    options = page.locator("#search-results [role=option]")
    expect(options.filter(has_text="Heat 2")).to_have_count(1)
    options.filter(has_text="Heat 2").click()
    panel = page.locator("#search-panel")
    expect(panel).to_contain_text("MUBI")
    expect(panel.get_by_role("link", name="Add on Letterboxd ↗")).to_be_visible()
    panel.get_by_role("button", name="Back to the results").click()
    expect(page.locator("#search-input")).to_be_focused()
    # A watchlist film opens on the watchlist, in its details.
    page.locator('#search-results [data-key="949"]').click()
    expect(page.locator("#film-details-title")).to_have_text("Heat", timeout=15000)


def test_an_other_film_goes_on_the_watchlist_kept_here_and_comes_off_again(app_server, page):
    expect = playwright_api.expect
    open_watchlist(page, app_server["url"])
    page.get_by_role("button", name="Search", exact=True).click()
    page.locator("#search-input").fill("heat")
    page.locator("#search-results [role=option]").filter(has_text="Heat 2").click()
    content = page.locator("#film-details-content")
    content.get_by_role("button", name="Add to watchlist").click()
    expect(page.locator(".toast, #toast").first).to_contain_text("Added to your watchlist")
    content.get_by_label("More actions").click()  # Remove sits in the drawer's More menu
    remove = content.get_by_role("button", name="Remove from your watchlist (added here)")
    expect(remove).to_be_visible()  # the drawer now shows it as a film of the list
    latest = (
        "fetch('/api/latest?country=DE').then(r => r.json())"
        ".then(d => [...d.results, ...d.unavailable].map(f => f.key))"
    )
    assert "111" in page.evaluate(latest)  # in the saved scan without a rescan
    remove.click()
    expect(page.locator("#film-details-modal")).to_be_hidden()
    assert "111" not in page.evaluate(latest)


def test_a_watchlist_film_without_a_card_says_why_in_the_search(app_server, page):
    expect = playwright_api.expect
    open_watchlist(page, app_server["url"])  # the first scan runs here
    page.goto(app_server["url"] + "/watchlist")
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)

    def note_for(query, title):
        page.keyboard.press("/")
        page.locator("#search-input").fill(query)
        hit = page.locator("#search-results [role=option]").filter(has_text=title).first
        expect(hit).to_be_visible()
        return hit.locator(".search-why")

    # Netflix not ticked: Heat runs only there, so it has no card and the search says why.
    tick_all_services(page)
    page.locator("#services-button").click()
    page.locator('#services-menu input[value="Netflix"]').set_checked(False)
    page.locator("#services-apply").click()
    expect(page.locator('#results article.film[data-key="949"]')).to_have_count(0)
    expect(note_for("heat", "Heat")).to_have_text(
        "Not in the grid: only on services you have not ticked (Netflix)."
    )
    page.keyboard.press("Escape")
    tick_all_services(page)
    expect(page.locator('#results article.film[data-key="949"]')).to_have_count(1)
    expect(note_for("heat", "Heat")).to_have_count(0)  # it has its card now: no note
