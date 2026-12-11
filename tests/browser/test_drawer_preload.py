"""Browser tests: hovering a card preloads what the details drawer fetches, so opening needs no request."""

import pytest

from tests.browser.helpers import open_watchlist, wait_until

playwright_api = pytest.importorskip("playwright.sync_api")

pytestmark = pytest.mark.browser

CARD = 'article.film[data-key="949"]'


def _drawer_requests(page):
    urls = []
    page.on("request", lambda request: urls.append(request.url))
    return lambda: [url for url in urls if "/api/films/949/countries" in url or "/api/changes/949" in url]


def test_hover_preloads_so_opening_requests_nothing(app_server, page):
    seen = _drawer_requests(page)
    open_watchlist(page, app_server["url"] + "/watchlist")
    assert seen() == []
    page.locator(CARD).hover()
    assert wait_until(lambda: len(seen()) == 2), seen()
    page.wait_for_load_state("networkidle")
    page.locator(f"{CARD} .film-open").click()
    page.wait_for_function("document.getElementById('film-details-modal').contains(document.activeElement)")
    # Filled from the preloaded answer.
    page.wait_for_function("!document.getElementById('film-abroad').hidden")
    page.wait_for_timeout(300)
    assert len(seen()) == 2  # nothing new on open


def test_no_preload_with_save_data(app_server, page):
    page.add_init_script(
        "Object.defineProperty(Navigator.prototype, 'connection', {get: () => ({saveData: true})})"
    )
    seen = _drawer_requests(page)
    open_watchlist(page, app_server["url"] + "/watchlist")
    page.locator(CARD).hover()
    page.wait_for_timeout(500)
    assert seen() == []
    page.locator(f"{CARD} .film-open").click()
    page.wait_for_function("!document.getElementById('film-abroad').hidden")  # opening still loads it
    assert len(seen()) == 2
