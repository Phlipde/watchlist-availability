"""Browser tests: the sheet of a service you do not have, opened from "Worth a month?" on /subscriptions."""

import pytest

from tests.browser import conftest
from tests.browser.helpers import open_watchlist

playwright_api = pytest.importorskip("playwright.sync_api")

pytestmark = pytest.mark.browser


@pytest.fixture
def mubi_offers(monkeypatch):
    """Heat is on Netflix (yours) and MUBI; Alien only on the MUBI Amazon Channel: MUBI would add Alien."""
    heat, alien = conftest.BUNDLES[949], conftest.BUNDLES[348]
    monkeypatch.setitem(heat, "providers", {"DE": {"Netflix": ["flatrate"], "MUBI": ["flatrate"]}})
    monkeypatch.setitem(alien, "providers", {"DE": {"MUBI Amazon Channel": ["flatrate"]}})


def scanned(app_server, page):
    open_watchlist(page, app_server["url"] + "/watchlist")
    page.goto(f"{app_server['url']}/subscriptions")
    page.locator("#worth-box > summary").click()  # "Worth a month?" starts closed


def test_worth_row_opens_what_booking_would_add_and_gives_the_focus_back(mubi_offers, app_server, page):
    expect = playwright_api.expect
    scanned(app_server, page)
    opener = page.locator('tr[data-worth="MUBI"] .worth-open')
    opener.click()
    drawer = page.locator("#service-drawer")
    expect(drawer).to_be_visible()
    expect(page.locator("#service-drawer-title")).to_have_text("MUBI")
    expect(drawer.locator(".figures")).to_contain_text("Would add")
    add = drawer.locator("h3:has-text('Would add') + ul.poster-grid")
    expect(add.locator("li")).to_have_count(1)
    expect(add).to_contain_text("Alien (1979)")
    expect(add.locator("a")).to_have_attribute("href", "/watchlist?film=348")
    yours = drawer.locator("#on-yours-list")
    expect(yours).to_contain_text("Heat (1995)")
    expect(yours).to_contain_text("on Netflix")
    # No price stored for MUBI: no price line, and no notes form (that is for your paid services).
    expect(drawer.locator(".figures")).not_to_contain_text("/ film")
    expect(drawer.locator("input, textarea")).to_have_count(0)
    page.keyboard.press("Escape")
    expect(drawer).to_be_hidden()
    expect(opener).to_be_focused()


def test_keyboard_opens_the_booking_sheet_and_the_close_button_returns_focus(mubi_offers, app_server, page):
    expect = playwright_api.expect
    scanned(app_server, page)
    opener = page.locator('tr[data-worth="MUBI"] .worth-open')
    opener.focus()
    page.keyboard.press("Enter")
    expect(page.locator("#service-drawer")).to_be_visible()
    page.locator("#service-drawer-close").click()
    expect(page.locator("#service-drawer")).to_be_hidden()
    expect(opener).to_be_focused()
    # The sheet of an own service still has its notes after a booking sheet was open.
    page.locator('tr[data-service="Netflix"] .service-open').click()
    expect(page.locator("#drawer-note")).to_be_visible()
