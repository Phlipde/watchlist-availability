"""Browser tests: the answer card on /subscriptions, the rent-only link and the free-service x."""

import pytest

from tests.browser import conftest

playwright_api = pytest.importorskip("playwright.sync_api")

pytestmark = pytest.mark.browser


def wait_complete(page, url):
    page.goto(f"{url}/watchlist")
    playwright_api.expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)


def test_rent_only_link_shows_the_rent_only_films(app_server, page, monkeypatch):
    # Alien can only be rented: with no rental shop ticked, the old /watchlist?cost=rent showed 0 films.
    monkeypatch.setitem(conftest.BUNDLES[348]["providers"], "DE", {"Rakuten TV": ["rent"]})
    wait_complete(page, app_server["url"])
    page.goto(f"{app_server['url']}/subscriptions")
    page.locator(".rent-head").get_by_role("link", name="See all").click()
    playwright_api.expect(page.locator("article.film .film-title")).to_have_text(["Alien"])


def test_answer_card_comes_first_and_its_action_works(app_server, page):
    wait_complete(page, app_server["url"])
    page.goto(f"{app_server['url']}/subscriptions")
    card = page.locator(".answer")
    playwright_api.expect(card.get_by_role("heading", name="Keep, cancel or try?")).to_be_visible()
    # Netflix has a film only there and no price: nothing can be judged, the card says what is missing.
    playwright_api.expect(card).to_contain_text("Keep or cancel: prices missing")
    card.get_by_role("button", name="Enter the prices").click()
    playwright_api.expect(page.locator('tr[data-service="Netflix"] [name=price]')).to_be_focused()


def test_removing_a_free_service_reloads_the_counts_after_the_undo_window(app_server, page):
    settings = app_server["settings"]
    wait_complete(page, app_server["url"])
    settings.update({"subscriptions": ["Netflix", "Arte"]})
    page.goto(f"{app_server['url']}/subscriptions")
    playwright_api.expect(page.locator(".free-block")).to_be_visible()
    page.evaluate("window.notReloaded = true")
    page.locator('.free-block .chip-x[data-remove="Arte"]').click()
    playwright_api.expect(page.locator("#toast-text")).to_contain_text("Arte removed")
    # After the undo window the page loads again and the free block (Arte's films) is gone.
    playwright_api.expect(page.locator(".free-block")).to_have_count(0, timeout=10000)
    assert page.evaluate("window.notReloaded") is None
    assert settings.subscriptions("DE") == ["Netflix"]
