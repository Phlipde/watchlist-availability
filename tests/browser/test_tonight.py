"""Browser tests: the Tonight page."""

import re

import pytest

from tests.browser.helpers import open_watchlist

playwright_api = pytest.importorskip("playwright.sync_api")

pytestmark = pytest.mark.browser


def test_tonight_page_rows_chips_and_pick_for_me(app_server, page):
    expect = playwright_api.expect
    page.clock.set_fixed_time("2026-11-29T23:00:00")  # Heat would end after 23:30, so no "Top picks" row
    page.goto(app_server["url"])
    # Only Netflix is a saved subscription: one row for it, nothing free.
    expect(page.locator(".film-row h2").first).to_have_text("On Netflix 1", timeout=15000)
    expect(page.locator("#context-text")).to_contain_text("1 film available on 1 service")
    expect(page.locator(".film-row .film-title")).to_have_text(["Heat"])
    # The one quick chip narrows every row: Heat would end after the 23:30 cutoff.
    page.locator('.quick-chip[data-chip="fits"]').click()
    expect(page.locator("#tonight-rows")).to_contain_text("No film fits")
    page.locator('.quick-chip[data-chip="fits"]').click()
    expect(page.locator(".film-row .film-title")).to_have_text(["Heat"])
    # "Just pick one" in the decide dialog opens the details of a film from the rows.
    page.locator("#decide-open").click()
    page.get_by_role("button", name="Just pick one").click()
    expect(page.locator("#decide-dialog")).to_be_hidden()
    expect(page.locator("#film-details-title")).to_have_text("Heat")
    # The drawer covers the button, so it carries the reason and a way to roll again.
    expect(page.locator("#film-details-content .pick-reason")).to_contain_text("Picked for you")
    # A pick has no place in a list: no previous / next arrows, and the arrow keys do nothing.
    expect(page.locator("#film-next")).to_be_hidden()
    expect(page.locator("#film-prev")).to_be_hidden()
    page.keyboard.press("ArrowRight")
    expect(page.locator("#film-details-content .pick-reason")).to_be_visible()
    page.get_by_role("button", name="Pick another").click()
    expect(page.locator("#film-details-title")).to_have_text("Heat")  # the only film that fits
    # The skipped film is remembered on this device for a week (keyed per profile).
    assert (
        page.evaluate("Object.keys(JSON.parse(localStorage.getItem('p1:pickSkipped') || '{}')).length") == 1
    )
    # Focus stays in the drawer after the redraw, so Escape closes it.
    expect(page.locator("#film-details-content .pick-again")).to_be_focused()
    page.keyboard.press("Escape")
    # Opened from a row, the drawer has its arrows again.
    expect(page.locator("#film-details-modal")).to_be_hidden()
    page.locator("#tonight-rows article.film .film-open").first.click()
    expect(page.locator("#film-details-title")).to_have_text("Heat")
    expect(page.locator("#film-next")).to_be_visible()


def test_deadline_banner_and_hidden_recommendation(app_server, page):
    expect = playwright_api.expect
    import datetime

    open_watchlist(page, app_server["url"] + "/watchlist")
    soon = (datetime.date.today() + datetime.timedelta(days=2)).isoformat()
    app_server["settings"].update({"costs": {"Netflix": {"price": 10, "remind_on": soon}}})
    page.goto(app_server["url"] + "/subscriptions")
    expect(page.locator("#deadline-banner")).to_contain_text(
        "Netflix: renewal or cancellation date in 2 days"
    )
    page.get_by_role("button", name="Dismiss").click()
    expect(page.locator("#deadline-banner")).to_be_hidden()
    page.reload()
    expect(page.locator("#deadline-banner")).to_be_hidden()  # dismissed in this browser
    page.goto(app_server["url"])  # Tonight shows the same banner unless dismissed
    expect(page.locator("#deadline-banner")).to_be_hidden()
    page.evaluate("localStorage.clear()")
    page.reload()
    expect(page.locator("#deadline-banner")).to_be_visible()
    expect(page.locator("#deadline-banner a")).to_have_attribute("href", "/subscriptions")


def test_a_saved_view_comes_back_as_a_chip_on_tonight(app_server, page):
    expect = playwright_api.expect
    page.goto(app_server["url"] + "/watchlist?max=150")
    expect(page.locator("article.film").first).to_be_visible(timeout=15000)
    page.get_by_text("Save view", exact=True).click()  # the ghost button opens a small popover
    page.locator("#view-name").fill("Short before bed")
    page.locator(".save-pop").get_by_role("button", name="Save this view", exact=True).click()
    expect(page.locator("#views-menu .menu-item:not([data-builtin-view])")).to_have_count(
        1
    )  # in Views, under the built-ins
    page.goto(app_server["url"])
    link = page.locator("#tonight-views .saved-view a")
    expect(link).to_have_text("Short before bed")
    assert "max=150" in link.get_attribute("href") and "film=" not in link.get_attribute("href")
    page.get_by_role("button", name="Delete the view Short before bed").click()
    expect(page.locator("#tonight-views")).to_be_hidden()


def test_evening_cards_say_when_the_film_ends_and_the_chip_uses_the_cutoff(app_server, page):
    expect = playwright_api.expect
    page.clock.set_fixed_time("2026-11-29T20:00:00")  # local time; Heat runs 120 minutes
    page.goto(app_server["url"])
    year = page.locator(".film-row .year")
    expect(year).to_have_text(re.compile(r"^1995 · ★ 8\.0 TMDB.*8\.0Ends 22:00$"), timeout=15000)
    expect(year).to_contain_text("TMDB rating")  # the source, read out by screen readers
    page.locator('.quick-chip[data-chip="fits"]').click()
    expect(page.locator(".film-row .film-title")).to_have_text(["Heat"])
    page.clock.set_fixed_time("2026-11-29T22:00:00")  # would end at midnight, after the 23:30 cutoff
    page.locator('.quick-chip[data-chip="fits"]').click()  # off and on again: the rows are drawn anew
    page.locator('.quick-chip[data-chip="fits"]').click()
    expect(page.locator("#tonight-rows")).to_contain_text("No film fits")
    page.clock.set_fixed_time("2026-11-29T10:00:00")  # before 17:00 the cards keep their line
    page.locator('.quick-chip[data-chip="fits"]').click()
    expect(page.locator(".film-row .year")).not_to_contain_text("ends")


def test_chips_saved_before_they_moved_into_the_dialog_filter_nothing(app_server, page):
    expect = playwright_api.expect
    page.goto(app_server["url"])
    expect(page.locator(".film-row .film-title")).to_have_text(["Heat"], timeout=15000)
    # "Light" was a chip on the page once; with no chip left to turn it off it must not hide Heat.
    page.evaluate("localStorage.setItem('p1:tonightChips', JSON.stringify(['mood-light', 'week']))")
    page.reload()
    expect(page.locator(".film-row .film-title")).to_have_text(["Heat"], timeout=15000)
    expect(page.locator("#rows-sentinel")).to_have_count(0)  # one row: nothing more to load
