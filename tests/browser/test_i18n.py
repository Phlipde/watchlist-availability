"""Browser smoke test for the language setting: German header after a change on /settings, then back."""

import pytest

playwright_api = pytest.importorskip("playwright.sync_api")

pytestmark = pytest.mark.browser


def test_language_switch_translates_the_header(app_server, page):
    expect = playwright_api.expect
    page.goto(f"{app_server['url']}/settings")
    expect(page.locator("html")).to_have_attribute("lang", "en")
    nav = page.locator(".page-nav")
    expect(nav.locator('a[href="/"]')).to_have_text("Tonight")

    with page.expect_navigation():  # the page reloads in the new language
        page.locator("#language-select").select_option("de")
    expect(page.locator("html")).to_have_attribute("lang", "de")
    assert app_server["settings"].language == "de"
    expect(nav.locator('a[href="/"]')).to_have_text("Heute Abend")
    expect(nav.locator('a[href="/stats"]')).to_have_text("Statistik")
    expect(page.locator("#search-open")).to_have_attribute("aria-label", "Suchen")
    expect(page.locator("#language-select")).to_have_value("de")
    assert (
        page.evaluate("JSON.parse(document.getElementById('i18n').textContent).Settings") == "Einstellungen"
    )

    page.reload()  # the choice is saved, not only shown once
    expect(page.locator("html")).to_have_attribute("lang", "de")

    with page.expect_navigation():
        page.locator("#language-select").select_option("en")
    expect(page.locator("html")).to_have_attribute("lang", "en")
    expect(nav.locator('a[href="/"]')).to_have_text("Tonight")
    assert page.evaluate("document.getElementById('i18n').textContent") == "{}"
