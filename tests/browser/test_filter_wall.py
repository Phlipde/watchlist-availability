"""Browser tests: the "More filters" panel in folded groups and the keyword type-ahead."""

import pytest

from tests.browser.conftest import BUNDLES, ENTRIES, IDS
from tests.browser.helpers import tick_all_services
from watchlist_app.models import WatchlistEntry

playwright_api = pytest.importorskip("playwright.sync_api")

pytestmark = pytest.mark.browser


@pytest.fixture
def keyworded_films(monkeypatch):
    """Three films: "heist" is on all of them, "gangster" on two (too few for the suggestions)."""
    monkeypatch.setattr("tests.browser.conftest.ENTRIES", ENTRIES, raising=True)
    ENTRIES.append(WatchlistEntry("Heat 2", 2026))
    IDS["Heat 2"] = 111
    words = {949: ["heist", "gangster"], 348: ["heist", "space"], 111: ["heist", "gangster"]}
    for tmdb_id, keywords in words.items():
        monkeypatch.setitem(BUNDLES[tmdb_id]["details"], "keywords", keywords)
    yield
    ENTRIES.pop()
    IDS.pop("Heat 2")


def open_content(page):
    page.locator("#more-filters > summary").click()
    group = page.locator(".filter-group", has_text="Content")
    if not group.evaluate("e => e.open"):
        group.locator("summary").click()


def test_keyword_type_ahead_offers_common_keywords_only(app_server, page, keyworded_films):
    expect = playwright_api.expect
    page.goto(app_server["url"] + "/watchlist")
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    tick_all_services(page)
    shown = page.locator("#visible-count").inner_text()
    open_content(page)
    field = page.locator("#keyword-search")
    field.click()
    options = page.locator("#keyword-list [role=option]")
    expect(options).to_have_count(1)  # gangster and space are on fewer than 3 films
    expect(options.first).to_contain_text("heist")
    field.fill("gang")
    expect(page.locator("#keyword-list")).to_be_hidden()
    field.fill("hei")
    expect(field).to_have_attribute("aria-expanded", "true")
    # Escape closes the suggestions first, the panel stays open.
    page.keyboard.press("Escape")
    expect(page.locator("#keyword-list")).to_be_hidden()
    expect(page.locator("#more-filters")).to_have_attribute("open", "")
    page.keyboard.press("ArrowDown")
    page.keyboard.press("ArrowDown")
    page.keyboard.press("Enter")
    expect(page.locator("#keyword-filter")).to_have_value("heist")
    expect(field).to_have_value("heist")
    expect(page.locator('#filter-chips [data-filter-id="keyword-filter"]')).to_have_text("Keyword: heist")
    expect(page.locator("#visible-count")).to_have_text(shown)  # "heist" is on every film
    # Emptying the field clears the filter.
    field.fill("")
    expect(page.locator("#keyword-filter")).to_have_value("all")
    expect(page.locator('#filter-chips [data-filter-id="keyword-filter"]')).to_have_count(0)
    # A mouse choice works too, and the chip's x empties the field again.
    field.click()
    page.locator("#keyword-list [role=option]", has_text="heist").click()
    expect(page.locator("#keyword-filter")).to_have_value("heist")
    page.locator('#filter-chips [data-filter-id="keyword-filter"] .chip-remove').click()
    expect(field).to_have_value("")


def test_keyword_link_fills_the_field(app_server, page, keyworded_films):
    expect = playwright_api.expect
    page.goto(app_server["url"] + "/watchlist?keyword=heist")
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    expect(page.locator("#keyword-filter")).to_have_value("heist")
    expect(page.locator('#filter-chips [data-filter-id="keyword-filter"]')).to_have_text("Keyword: heist")
    open_content(page)
    expect(page.locator("#keyword-search")).to_have_value("heist")


def test_more_filters_groups_fold_and_count(app_server, page):
    expect = playwright_api.expect
    page.goto(app_server["url"] + "/watchlist")
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    page.locator("#more-filters > summary").click()
    groups = page.locator(".filter-group")
    expect(groups).to_have_count(4)
    for index in range(4):  # nothing set: all folded
        expect(groups.nth(index)).not_to_have_attribute("open", "")
    page.locator("#more-filters > summary").click()
    page.locator("#more-filters > summary").click()  # reopen to be sure it stays folded
    page.locator(".filter-group", has_text="Extras").locator("summary").click()
    page.locator("#media-filter").select_option("trailer")
    expect(page.locator(".filter-group", has_text="Extras").locator(".group-count")).to_have_text("· 1")
    expect(page.locator(".filter-group", has_text="Content").locator(".group-count")).to_have_text("")
    # Closing and opening the panel again opens just the group with a set filter.
    page.keyboard.press("Escape")
    page.locator("#more-filters > summary").click()
    expect(page.locator(".filter-group", has_text="Extras")).to_have_attribute("open", "")
    expect(page.locator(".filter-group", has_text="Content")).not_to_have_attribute("open", "")


def test_one_control_per_range(app_server, page):
    expect = playwright_api.expect
    page.goto(app_server["url"] + "/watchlist")
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    # Runtime and year: presets or decades, two fields and a slider with two handles; the ratings: chips only.
    expect(page.locator("#runtime-presets [data-runtime]")).to_have_count(4)
    expect(page.locator("#decade-chips [data-decade]")).to_have_count(6)
    expect(page.locator("#runtime-low, #runtime-high, #year-min, #year-max")).to_have_count(4)
    expect(page.locator("#rating-slider-lb, #rating-slider-tmdb")).to_have_count(0)
    # A link can still carry any value; it shows as a chip and in the summary.
    page.goto(app_server["url"] + "/watchlist?max=100&tmdb=6.5")
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    expect(page.locator("#runtime-summary")).to_have_text("≤ 100 min")
    expect(page.locator("#rating-summary")).to_have_text("TMDB 6.5+")
