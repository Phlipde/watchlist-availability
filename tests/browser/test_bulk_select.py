"""Browser tests: select mode in the watchlist grid (several films at once, one Undo)."""

import pytest

from tests.browser.helpers import tick_all_services, wait_until

playwright_api = pytest.importorskip("playwright.sync_api")

pytestmark = pytest.mark.browser


def open_watchlist(app_server, page):
    expect = playwright_api.expect
    page.goto(app_server["url"] + "/watchlist")
    # Waits for the finished scan (a later redraw would drop the marks) and shows every film.
    tick_all_services(page)
    expect(page.locator("article.film").nth(1)).to_be_visible(timeout=15000)


def test_select_two_hide_and_undo(app_server, page):
    expect = playwright_api.expect
    open_watchlist(app_server, page)
    store = app_server["store"]
    page.locator("#select-toggle").click()
    expect(page.locator("#select-bar")).to_be_visible()
    cards = page.locator("article.film")
    first, second = cards.nth(0), cards.nth(1)
    keys = [first.get_attribute("data-key"), second.get_attribute("data-key")]
    # A click ticks the card instead of opening the drawer.
    first.locator(".film-open").click()
    second.locator(".film-open").click()
    expect(page.locator("#film-details-modal")).to_be_hidden()
    expect(page.locator("article.film.is-picked")).to_have_count(2)
    expect(first.locator(".film-open")).to_have_attribute("aria-pressed", "true")
    expect(page.locator("#select-count")).to_have_text("2 selected")
    page.locator("#select-bar").get_by_role("button", name="Hide").click()
    expect(page.locator("#toast-message")).to_have_text("2 films hidden away.")
    expect(page.locator("#select-bar")).to_be_hidden()
    wait_until(lambda: {item["key"] for item in store.list_flags(profile_id=1)} == set(keys))
    for key in keys:
        expect(page.locator(f'article.film[data-key="{key}"] .poster-badge')).to_have_text("Hidden")
    page.locator("#toast-undo").click()
    wait_until(lambda: store.list_flags(profile_id=1) == [])
    for key in keys:
        expect(page.locator(f'article.film[data-key="{key}"] .poster-badge')).to_have_count(0)


def test_escape_leaves_select_mode(app_server, page):
    expect = playwright_api.expect
    open_watchlist(app_server, page)
    page.locator("#select-toggle").click()
    page.locator("article.film").first.locator(".film-open").click()
    expect(page.locator("article.film.is-picked")).to_have_count(1)
    # On a narrow bar the range menus move into "More filters" and stay open there; that is no open menu.
    page.evaluate(
        "document.querySelectorAll('details.filter-pop')"
        ".forEach(d => { d.classList.add('is-moved'); d.open = true; })"
    )
    page.evaluate("document.querySelectorAll('details.filter-group').forEach(d => { d.open = true; })")
    page.keyboard.press("Escape")
    expect(page.locator("#select-bar")).to_be_hidden()
    expect(page.locator("#select-toggle")).to_have_attribute("aria-pressed", "false")
    expect(page.locator("article.film.is-picked")).to_have_count(0)
    expect(page.locator(".pick-mark")).to_have_count(0)
    # Out of the mode a click opens the drawer again.
    page.locator("article.film").first.locator(".film-open").click()
    expect(page.locator("#film-details-modal")).to_be_visible()


def test_keyboard_ticks_cards(app_server, page):
    expect = playwright_api.expect
    open_watchlist(app_server, page)
    page.locator("#select-toggle").click()
    first = page.locator("article.film").first.locator(".film-open")
    first.focus()
    page.keyboard.press("Space")
    expect(first).to_have_attribute("aria-pressed", "true")
    page.keyboard.press("Enter")
    expect(first).to_have_attribute("aria-pressed", "false")
    # The arrow keys still move between the cards; Space ticks the one in focus.
    page.keyboard.press("ArrowRight")
    second = page.locator("article.film").nth(1).locator(".film-open")
    expect(second).to_be_focused()
    page.keyboard.press("Space")
    expect(second).to_have_attribute("aria-pressed", "true")
    expect(page.locator("#select-count")).to_have_text("1 selected")
    expect(page.locator("#film-details-modal")).to_be_hidden()
