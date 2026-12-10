"""Browser tests: the stats page."""

import re

import pytest

playwright_api = pytest.importorskip("playwright.sync_api")

pytestmark = pytest.mark.browser


def test_stats_page_shows_the_numbers_of_the_last_scan(app_server, page):
    expect = playwright_api.expect
    page.goto(app_server["url"] + "/watchlist")
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    page.get_by_role("link", name="Stats").first.click()
    expect(page.locator("#stats-root")).to_have_attribute("aria-busy", "false")
    expect(page.locator(".stat-tile").first).to_contain_text("films on your services")
    expect(page.locator(".stat-tile", has_text="films on the watchlist")).to_be_visible()
    expect(page.locator(".avail-bar .avail-seg").first).to_be_visible()
    expect(page.locator(".stats-card", has_text="Genres").locator(".bars li").first).to_be_visible()
    expect(page.locator("#people-list")).to_be_visible()
    page.get_by_role("tab", name="Series").click()
    expect(page.locator("#people-tab-collections")).to_have_attribute("aria-selected", "true")
    page.locator("#people-tab-collections").press("ArrowRight")
    expect(page.locator("#people-tab-directors")).to_have_attribute("aria-selected", "true")
    expect(page.locator("#people-tab-directors")).to_be_focused()
    expect(page.locator(".avail-seg").first).to_have_attribute("aria-label", re.compile("films?"))
    expect(page.locator(".stats-table").last).to_contain_text("Netflix")
    expect(page.locator(".stats-card a[href^='/watchlist?genre=']").first).to_be_visible()


def test_stats_service_table_filters_sorts_and_keeps_its_state_in_the_address(app_server, page):
    expect = playwright_api.expect
    page.goto(app_server["url"] + "/watchlist")
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    page.goto(app_server["url"] + "/stats")
    expect(page.locator("#svc-table .svc-row").first).to_be_visible()
    expect(page.locator("#svc-count")).to_contain_text("services")
    page.locator("#svc-q").fill("netflix")
    expect(page.locator("#svc-table .svc-row")).to_have_count(1)
    page.locator("[data-sort=films]").click()
    assert "svcq=netflix" in page.url
    assert "sort=films%3Aasc" in page.url
    page.reload()
    expect(page.locator("#svc-q")).to_have_value("netflix")
    expect(page.locator("#svc-table .svc-row")).to_have_count(1)
    expect(page.locator("th[aria-sort=ascending]")).to_have_count(1)
    page.locator("#svc-table .svc-name").click()
    expect(page.locator("#svc-table .svc-detail")).to_be_visible()
    page.locator("#svc-q").fill("zzzz")
    expect(page.locator(".svc-empty")).to_contain_text("No service matches")
    page.get_by_role("button", name="Reset filters").last.click()
    expect(page.locator("#svc-table .svc-row").first).to_be_visible()


def test_links_from_the_stats_page_filter_the_watchlist_and_show_removable_chips(app_server, page):
    expect = playwright_api.expect
    page.goto(app_server["url"] + "/watchlist")
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    page.goto(app_server["url"] + "/watchlist?availability=rent_buy&min=60&sort=oldest")
    chip = page.locator("#filter-chips .filter-chip", has_text="Best way: Rent or buy only")
    expect(chip).to_be_visible()
    expect(page.locator("#filter-chips .filter-chip", has_text="Runtime from: 60 min")).to_be_visible()
    assert "availability=rent_buy" in page.url
    chip.locator(".chip-remove").click()
    expect(chip).to_have_count(0)
    assert "availability=" not in page.url
    page.get_by_role("button", name="Remove all").click()
    expect(page).not_to_have_url(re.compile(r"min=60"))


def test_old_runtime_min_links_become_the_runtime_filter(app_server, page):
    expect = playwright_api.expect
    page.goto(app_server["url"] + "/watchlist")
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    page.goto(app_server["url"] + "/watchlist?runtimeMin=60")
    expect(page.locator("#filter-chips .filter-chip", has_text="Runtime from: 60 min")).to_have_count(1)
    expect(page).to_have_url(re.compile(r"[?&]min=60"))
    assert "runtimeMin" not in page.url


def test_stats_trends_link_to_the_watchlist(app_server, page):
    from watchlist_app.trends import WATCHLIST_ROW

    expect = playwright_api.expect
    store = app_server["store"]
    store.record_service_counts("DE", "2026-10-30", {WATCHLIST_ROW: (10, 4), "Netflix": (5, 2)}, profile_id=1)
    store.record_service_counts("DE", "2026-11-15", {WATCHLIST_ROW: (12, 6), "Netflix": (6, 3)}, profile_id=1)
    page.goto(app_server["url"] + "/watchlist")
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    page.goto(app_server["url"] + "/stats")
    trends = page.locator("#trends")
    expect(trends.locator(".bars li").first).to_contain_text("Oct 2026")
    trends.get_by_role("link", name="Show uncovered films").click()
    expect(page.locator("#filter-chips .filter-chip", has_text="Best way:")).to_be_visible()
    expect(page.locator("#results article").first).to_be_visible()
    page.go_back()
    page.locator("#trends").get_by_role("link", name="Plan a Netflix month").click()
    # Netflix is the profile's own service: ticked, and left out of the address (short links).
    expect(page.locator("#services-button")).to_have_attribute("aria-label", "Services: 1 ticked")
    expect(page).to_have_url(re.compile(r"/watchlist"))


def test_language_and_country_names_open_the_watchlist_with_the_counted_films(app_server, page, monkeypatch):
    from urllib.parse import parse_qs, urlparse

    from tests.browser.conftest import BUNDLES

    expect = playwright_api.expect
    for tmdb_id, bundle in BUNDLES.items():
        monkeypatch.setitem(bundle["details"], "original_language", "fr" if tmdb_id % 2 else "en")
        monkeypatch.setitem(bundle["details"], "origin_countries", ["FR"] if tmdb_id % 2 else ["US"])
    page.goto(app_server["url"] + "/watchlist")
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    page.goto(app_server["url"] + "/stats")
    expect(page.locator("#stats-root")).to_have_attribute("aria-busy", "false")
    for param, field in (("lang", "original_language"), ("origin", "origin_countries")):
        link = (
            page.locator(".stats-card", has_text="Language and country").locator(f"a[href*='{param}=']").first
        )
        code = parse_qs(urlparse(link.get_attribute("href")).query)[param][0]
        counted = page.evaluate(
            """async ([field, code]) => {
              const scan = await (await fetch('/api/latest?country=' + window.STATS_PAGE.country)).json();
              return scan.results.filter(film => [].concat(film[field] || []).includes(code)).length;
            }""",
            [field, code],
        )
        assert counted
        link.click()
        expect(page.locator("#results article").first).to_be_visible()
        expect(page.locator("#results article")).to_have_count(counted)
        page.go_back()
        expect(page.locator("#stats-root")).to_have_attribute("aria-busy", "false")
