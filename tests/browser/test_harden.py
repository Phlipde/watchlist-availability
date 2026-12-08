"""Browser tests: hardening (undo, wording, headings, long content at 375 px)."""

import pytest

playwright_api = pytest.importorskip("playwright.sync_api")

pytestmark = pytest.mark.browser

LONG = "Supercalifragilisticexpialidocious" * 3


def wait_complete(page, url):
    page.goto(f"{url}/watchlist")
    playwright_api.expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)


def test_brand_has_no_dangling_dot_and_watchlist_has_an_h2_before_its_cards(app_server, page):
    page.goto(f"{app_server['url']}/settings/about")
    brand = page.locator(".brand-name")
    assert brand.text_content().strip() == "Watchlist Availability"
    wait_complete(page, app_server["url"])
    assert page.locator("h1").count() == 1
    assert page.locator("#films-panel h2").text_content() == "Films"


def test_about_text_is_capped_and_disabled_cost_option_is_marked(app_server, page):
    page.goto(f"{app_server['url']}/settings/about")
    width = page.locator(".about-page p").last.evaluate("el => getComputedStyle(el).maxWidth")
    assert width not in ("none", "")
    wait_complete(page, app_server["url"])
    page.wait_for_function("() => document.querySelector('[data-cost-count]').textContent !== ''")
    for label in page.locator("#cost-options label").all():
        disabled = label.locator("input").is_disabled()
        assert (label.get_attribute("aria-disabled") == "true") == disabled


def test_subscriptions_wording_and_estimate_marker(app_server, page):
    wait_complete(page, app_server["url"])
    page.goto(f"{app_server['url']}/subscriptions")
    row = page.locator('tr[data-service="Netflix"]')
    playwright_api.expect(row.get_by_role("button", name="Plan to cancel…")).to_be_visible()
    assert page.locator(".est").first.evaluate("el => getComputedStyle(el, '::after').content") != "none"


def test_free_service_removal_can_be_undone(app_server, page):
    settings = app_server["settings"]
    wait_complete(page, app_server["url"])
    settings.update({"subscriptions": ["Netflix", "Arte"]})
    page.goto(f"{app_server['url']}/subscriptions")
    chip = page.locator('.free-block .chip-x[data-remove="Arte"]')
    name = "Arte"
    chip.click()
    playwright_api.expect(page.locator("#toast-text")).to_contain_text(name)
    assert name not in settings.subscriptions("DE")
    with page.expect_response(lambda r: "/api/settings" in r.url and r.request.method == "PUT"):
        page.locator("#toast-undo").click()
    assert name in settings.subscriptions("DE")


@pytest.mark.parametrize("path", ["/watchlist", "/subscriptions", "/stats", "/settings/about"])
def test_long_names_do_not_overflow_at_375px(app_server, page, path):
    wait_complete(page, app_server["url"])
    page.set_viewport_size({"width": 375, "height": 800})
    page.goto(f"{app_server['url']}{path}")
    page.wait_for_timeout(500)
    page.evaluate(
        """long => document.querySelectorAll('.film-title, .service-open, .film-row-title, td a')
        .forEach(el => { if (!el.children.length) el.textContent = long; })""",
        LONG,
    )
    assert page.evaluate("document.documentElement.scrollWidth") <= 375
