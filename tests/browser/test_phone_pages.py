"""Browser tests: subscriptions, settings and stats on a 390px phone (F35-F48)."""

import pytest

from tests.browser import conftest
from tests.browser.helpers import open_watchlist

playwright_api = pytest.importorskip("playwright.sync_api")

pytestmark = pytest.mark.browser


def scanned(page, url):
    page.set_viewport_size({"width": 390, "height": 800})
    open_watchlist(page, f"{url}/watchlist")


def test_phone_service_card_hides_the_secondary_figures_behind_more(app_server, page):
    expect = playwright_api.expect
    scanned(page, app_server["url"])
    page.goto(f"{app_server['url']}/subscriptions")
    row = page.locator('tr[data-service="Netflix"]')
    expect(row.locator("td.extra").first).to_be_hidden()
    row.get_by_role("button", name="More").click()
    expect(row.locator("td.extra")).to_have_count(3)
    expect(row.locator("td.extra").first).to_be_visible()
    # No price yet: no total line; the answer at the top is the one place that asks for prices.
    expect(page.locator("#totals")).to_be_hidden()
    expect(page.locator(".terms")).to_contain_text("Your pace")


def test_what_if_shows_the_top_five_and_a_show_all_button(app_server, page, monkeypatch):
    expect = playwright_api.expect
    names = [f"Service {n}" for n in range(8)]
    monkeypatch.setitem(conftest.BUNDLES[949]["providers"], "DE", {name: ["flatrate"] for name in names})
    scanned(page, app_server["url"])
    page.goto(f"{app_server['url']}/subscriptions")
    page.locator("#planner-box > summary").click()
    fields = page.locator("#whatif .check-field")
    assert fields.count() >= 8
    expect(page.locator("#whatif .check-field:visible")).to_have_count(5)
    height = fields.first.evaluate("el => el.getBoundingClientRect().height")
    assert height >= 44
    page.locator("#whatif-more").click()
    expect(page.locator("#whatif .check-field:visible")).to_have_count(fields.count())
    expect(page.locator("#whatif-more")).to_be_hidden()


def test_settings_tabs_are_one_row_and_developer_words_sit_under_advanced(app_server, page):
    expect = playwright_api.expect
    page.set_viewport_size({"width": 390, "height": 800})
    page.goto(f"{app_server['url']}/settings")
    tops = page.locator(".settings-nav a").evaluate_all("els => [...new Set(els.map(el => el.offsetTop))]")
    assert len(tops) == 1
    expect(page.locator("#advanced")).not_to_have_attribute("open", "")
    expect(page.locator("#tmdb-test")).to_be_hidden()
    page.locator("#advanced > summary").click()
    expect(page.locator("#tmdb-test")).to_be_visible()
    expect(page.locator("#letterboxd-source")).to_contain_text("Set on the server")
    assert "TMDB_API_KEY" not in page.locator("#settings-form > section").first.inner_text()


def test_empty_seen_page_names_a_button_and_stats_say_select_a_bar(app_server, page):
    expect = playwright_api.expect
    scanned(page, app_server["url"])
    page.goto(f"{app_server['url']}/seen")
    expect(page.get_by_role("link", name="Open the watchlist")).to_be_visible()
    page.goto(f"{app_server['url']}/stats")
    expect(page.locator("#stats-root")).to_have_attribute("aria-busy", "false")
    expect(page.locator("body")).to_contain_text("Select a bar to open those films")
    lists = page.locator(".stats-list")
    right = lists.last.evaluate("el => el.getBoundingClientRect().right")
    assert right <= 390


def test_back_to_top_shows_far_down_and_takes_the_page_up(app_server, page):
    expect = playwright_api.expect
    # /seen loads header.js, the film pages load app.js: both bring the button.
    for width, side, path in (
        (1280, "right", "/watchlist"),
        (390, "right", "/watchlist"),
        (390, "right", "/seen"),
    ):
        page.set_viewport_size({"width": width, "height": 700})
        page.goto(app_server["url"] + path)
        button = page.get_by_role("button", name="Back to top")
        expect(button).to_be_hidden()
        page.evaluate(
            "document.querySelector('main').append(Object.assign(document.createElement('div'), "
            "{style: 'height: 3000px'}))"
        )
        page.evaluate("scrollTo(0, 1500)")
        expect(button).to_be_visible()
        box = button.bounding_box()
        assert (box["x"] > width / 2) == (side == "right")  # phones too: beside Filters or Help me decide
        button.click()
        page.wait_for_function("scrollY === 0")
        expect(button).to_be_hidden()
        expect(page.locator("main")).to_be_focused()
    # Phones: a tap on the current tab goes up too, without reloading.
    page.evaluate("window.stay = true; scrollTo(0, 1500)")
    page.locator('.page-nav a[aria-current="page"]').click()
    page.wait_for_function("scrollY === 0")
    assert page.evaluate("window.stay === true")
