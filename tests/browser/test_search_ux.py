"""Browser tests: the search dialog's groups (counts, people roles, collections, keywords), second lines,
removable recent searches and the empty state (docs/PLAN-ux-konzepte.md, S1-S6)."""

import pytest

from tests.browser.conftest import BUNDLES, CANDIDATES
from watchlist_app import tmdb
from web import api_search

playwright_api = pytest.importorskip("playwright.sync_api")

pytestmark = pytest.mark.browser


@pytest.fixture
def rich_films(app_server, monkeypatch):
    """People, keywords for the watchlist films; genres and a rating for the other film; no hits for "zzz"."""
    monkeypatch.setitem(BUNDLES[348]["details"], "director", "Ridley Scott")
    monkeypatch.setitem(BUNDLES[348]["details"], "cast", ["Sigourney Weaver"])
    monkeypatch.setitem(BUNDLES[949]["details"], "cast", ["Al Pacino", "Ridley Scott"])  # a cameo, say
    monkeypatch.setitem(BUNDLES[949]["details"], "keywords", ["heist", "saga ending"])
    monkeypatch.setitem(BUNDLES[348]["details"], "keywords", ["space", "saga ending"])
    found = [{**film, "genres": ["Crime", "Drama"], "rating": 7.24} for film in CANDIDATES]

    def search(query, *args, **kwargs):
        return [] if query.startswith("zzz") else found

    # The conftest fake is a Mock: give it a side effect (dropped with the Mock, whatever the teardown order).
    monkeypatch.setattr(tmdb.search_movies, "side_effect", search)
    api_search._searches.clear()
    yield
    api_search._searches.clear()


def open_watchlist(page, url):
    page.goto(url + "/watchlist")
    playwright_api.expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    playwright_api.expect(page.locator("article.film").first).to_be_visible(timeout=15000)


def search(page, text):
    page.keyboard.press("/")
    playwright_api.expect(page.locator("#search-dialog")).to_be_visible()
    page.locator("#search-input").fill(text)


def test_groups_have_counts_and_people_show_their_role(app_server, page, rich_films):
    expect = playwright_api.expect
    open_watchlist(page, app_server["url"])
    search(page, "saga")
    results = page.locator("#search-results")
    groups = results.locator(".search-group")
    expect(groups).to_have_count(3)  # collections, keywords, other films, in this order
    expect(groups.nth(0).locator(".search-heading")).to_contain_text("Collections")
    expect(groups.nth(0).locator(".search-count")).to_have_text("1")
    expect(groups.nth(0).locator("[role=option]")).to_contain_text("Test Saga2 films in your watchlist")
    expect(groups.nth(1).locator(".search-heading")).to_contain_text("Keywords")
    expect(groups.nth(1).locator("[role=option]")).to_contain_text("saga ending2 films in your watchlist")
    expect(groups.nth(2).locator(".search-heading")).to_contain_text("Other films")
    expect(groups.nth(2).locator(".search-count")).to_have_text("1")  # Heat is on the watchlist
    expect(groups.nth(2).locator(".search-sub")).to_have_text("2026 · Crime · ★ 7.2 TMDB")
    # A line between groups, none above the first.
    lines = groups.evaluate_all("gs => gs.map(g => getComputedStyle(g).borderTopStyle)")
    assert lines == ["none", "solid", "solid"]

    page.locator("#search-input").fill("ridley")
    person = results.locator("[data-person='Ridley Scott']")
    expect(person.locator(".search-sub")).to_have_text("Director, Cast · 2 films in your watchlist")
    page.locator("#search-input").fill("weaver")
    expect(results.locator("[data-person] .search-sub")).to_have_text("Cast · 1 film in your watchlist")
    page.locator("#search-input").fill("alien")
    hit = results.locator("[data-key]").filter(has_text="Alien")
    expect(hit.locator(".search-sub")).to_have_text("1979 · ★ 8.1 TMDB")


def test_a_keyword_opens_the_filtered_watchlist_from_the_keyboard(app_server, page, rich_films):
    expect = playwright_api.expect
    open_watchlist(page, app_server["url"])
    search(page, "saga")
    keyword = page.locator("#search-results [data-keyword='saga ending']")
    expect(keyword).to_be_visible()
    page.keyboard.press("ArrowDown")
    page.keyboard.press("ArrowDown")
    expect(keyword).to_have_attribute("aria-selected", "true")
    page.keyboard.press("Enter")
    page.wait_for_url("**/watchlist?*keyword=saga+ending*")
    expect(page.locator("article.film")).to_have_count(2, timeout=15000)
    expect(page.locator("#keyword-filter")).to_have_value("saga ending")


def test_a_collection_opens_the_watchlist_filtered_to_it(app_server, page, rich_films):
    expect = playwright_api.expect
    open_watchlist(page, app_server["url"])
    search(page, "test saga")
    page.locator("#search-results [data-collection='Test Saga']").click()
    page.wait_for_url("**/watchlist?*collection=Test+Saga*")
    expect(page.locator("article.film")).to_have_count(2, timeout=15000)
    expect(page.get_by_text("Series: Test Saga")).to_be_visible()


def test_recent_searches_are_removed_one_by_one(app_server, page, rich_films):
    expect = playwright_api.expect
    open_watchlist(page, app_server["url"])
    page.evaluate("localStorage.setItem('p1:recentSearches', JSON.stringify(['alien', 'heat', 'saga']))")
    search(page, "")
    results = page.locator("#search-results")
    rows = results.locator("[data-search]")
    expect(rows).to_have_count(3)
    recent = results.locator(".search-group", has_text="Recent searches")
    expect(recent.locator(".search-count")).to_have_text("3")
    # Mouse: the x removes its row only and does not run the search.
    results.get_by_role("button", name='Remove "heat" from recent searches').click()
    expect(rows).to_have_count(2)
    expect(page.locator("#search-input")).to_have_value("")
    # The focus moved to the next remove button; Enter on it removes that row too.
    expect(results.get_by_role("button", name='Remove "saga" from recent searches')).to_be_focused()
    page.keyboard.press("Enter")
    expect(rows).to_have_count(1)
    # Keyboard in the field: Delete removes the highlighted recent search.
    page.locator("#search-input").focus()
    page.keyboard.press("ArrowDown")
    expect(rows.first).to_have_attribute("aria-selected", "true")
    page.keyboard.press("Delete")
    expect(rows).to_have_count(0)
    assert page.evaluate("localStorage.getItem('p1:recentSearches')") == "[]"


def test_no_results_names_the_query_and_gives_hints(app_server, page, rich_films):
    expect = playwright_api.expect
    open_watchlist(page, app_server["url"])
    search(page, "zzzqx")
    status = page.locator("#search-status")
    expect(status.locator(".search-empty-title")).to_have_text('No results for "zzzqx"')
    expect(status.locator(".search-empty-hint")).to_contain_text("Check the spelling")
    expect(page.locator("#search-results [role=option]")).to_have_count(0)
