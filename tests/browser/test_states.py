"""Browser tests: what the pages show offline and when the first load fails."""

import pytest

playwright_api = pytest.importorskip("playwright.sync_api")

pytestmark = pytest.mark.browser


def test_header_keeps_an_offline_note_while_the_network_is_gone(app_server, page):
    expect = playwright_api.expect
    for path in ("/watchlist", "/subscriptions"):
        page.goto(app_server["url"] + path)
        if path == "/watchlist":  # the scan still polls; offline mid-poll is a stray fetch error
            expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
        note = page.locator("#offline-note")
        expect(note).to_be_hidden()
        page.context.set_offline(True)
        expect(note).to_be_visible()
        expect(note).to_have_text("Offline")
        page.context.set_offline(False)
        expect(note).to_be_hidden()
    # A phone hides most of the header on Subscriptions; the note stays.
    page.set_viewport_size({"width": 375, "height": 812})
    page.context.set_offline(True)
    expect(page.locator("#offline-note")).to_be_visible()
    page.context.set_offline(False)


def test_failed_first_load_says_why_instead_of_loading_forever(app_server, page):
    expect = playwright_api.expect
    page.route("**/api/latest*", lambda route: route.abort())
    page.route("**/api/scan", lambda route: route.abort())
    page.goto(app_server["url"] + "/watchlist")
    expect(page.locator("#state-banner")).to_be_visible(timeout=15000)
    expect(page.locator("#results .skeleton-grid")).to_have_count(0)
    expect(page.locator("#results")).to_have_attribute("aria-busy", "false")
