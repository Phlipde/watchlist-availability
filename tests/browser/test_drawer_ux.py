"""Browser tests: the film drawer of the UX plan (D1-D4 in docs/PLAN-ux-konzepte.md)."""

import time

import pytest

from tests.browser.conftest import BUNDLES
from tests.browser.helpers import open_watchlist

playwright_api = pytest.importorskip("playwright.sync_api")

pytestmark = pytest.mark.browser

HEAT, ALIEN = "949", "348"


def _open_drawer(app_server, page, key=HEAT):
    open_watchlist(page, app_server["url"] + "/watchlist")
    page.locator(f'article.film[data-key="{key}"] .film-open').click()
    page.wait_for_function("document.getElementById('film-details-modal').contains(document.activeElement)")


def _no_series(monkeypatch):
    """Heat and Alien share a series in the fake data; the series row would take them out of D3's rows."""
    for tmdb_id in (949, 348):
        monkeypatch.delitem(BUNDLES[tmdb_id]["details"], "collection")


def test_gone_badge_is_warm_and_says_noticed(app_server, page):
    expect = playwright_api.expect
    app_server["settings"].update({"subscriptions": ["Netflix", "Arte"]})
    change = {"film_key": HEAT, "title": "Heat", "year": 1995, "provider": "Arte", "change": "removed"}
    app_server["store"].add_changes("DE", [change], time.time() - 3 * 86400, profile_id=1)
    _open_drawer(app_server, page)
    badge = page.locator("#film-details-content .status-badge.is-gone")
    expect(badge).to_have_text("Gone from Arte · noticed " + _short_day(time.time() - 3 * 86400))
    color = badge.evaluate("node => getComputedStyle(node).color")
    grey = page.evaluate(
        "() => { const probe = document.createElement('span');"
        " probe.style.color = 'oklch(85.5% 0.012 255)'; document.body.append(probe);"
        " const value = getComputedStyle(probe).color; probe.remove(); return value; }"
    )
    assert color != grey  # no longer the grey of before
    # One event is enough for the folded history.
    history = page.locator("#film-history")
    expect(history.locator("summary")).to_have_text("Availability history (1)")
    expect(history.locator("li")).to_be_hidden()
    history.locator("summary").click()
    expect(history.locator("li")).to_contain_text("Gone from Arte · noticed")


def _short_day(seconds):
    return time.strftime("%d %b", time.localtime(seconds)).lstrip("0")


def test_free_abroad_on_other_services_and_the_summary(app_server, page):
    expect = playwright_api.expect
    _open_drawer(app_server, page)
    more = page.locator("#film-more")
    # Heat is on Netflix (yours) at home; BBC iPlayer has it free in the UK.
    expect(more).to_be_visible()
    expect(more.locator("summary")).to_have_text("Other services · 1 abroad")
    more.locator("summary").click()
    free = more.locator(".abroad-free")
    expect(free.locator(".offer-heading")).to_have_text("Free abroad on other services · 1 country")
    expect(free.locator(".abroad-row.is-free")).to_have_count(1)
    expect(free.locator(".abroad-service")).to_have_attribute("aria-label", "BBC iPlayer")
    expect(free.locator(".abroad-hint")).to_have_text("Free")
    expect(more.locator(".abroad-note")).to_have_count(1)
    # Only the groups with services: Subscription (Netflix, yours); no empty Free/Rent/Buy.
    expect(more.locator(".offer-group")).to_have_count(1)
    expect(more.locator(".offer-group .offer-heading")).to_have_text("Subscription")


def test_same_director_row_from_the_watchlist(app_server, page, monkeypatch):
    expect = playwright_api.expect
    _no_series(monkeypatch)
    monkeypatch.setitem(BUNDLES[949]["details"], "director", "Michael Mann")
    monkeypatch.setitem(BUNDLES[348]["details"], "director", "Michael Mann")
    _open_drawer(app_server, page)
    row = page.locator('.film-modal-same[data-row="director"]')
    expect(row.locator("p")).to_have_text("Same director")
    expect(row.locator(".series-pick")).to_have_count(1)
    expect(row.locator(".series-pick")).to_have_attribute("data-key", ALIEN)
    expect(page.locator('.film-modal-same[data-row="cast"]')).to_have_count(0)  # hidden when empty
    row.locator(".series-pick").click()
    expect(page.locator("#film-hero-title")).to_have_text("Alien")
    expect(page.locator('.film-modal-same[data-row="director"] .series-pick')).to_have_attribute(
        "data-key", HEAT
    )


def test_same_cast_row_and_no_rows_without_shared_people(app_server, page, monkeypatch):
    expect = playwright_api.expect
    _no_series(monkeypatch)
    monkeypatch.setitem(BUNDLES[949]["details"], "cast", ["Al Pacino", "Robert De Niro"])
    monkeypatch.setitem(BUNDLES[348]["details"], "cast", ["Sigourney Weaver", "Robert De Niro"])
    _open_drawer(app_server, page)
    expect(page.locator('.film-modal-same[data-row="director"]')).to_have_count(0)
    row = page.locator('.film-modal-same[data-row="cast"]')
    expect(row.locator("p")).to_have_text("Same cast")
    expect(row.locator(".series-pick")).to_have_attribute("data-key", ALIEN)


def test_rows_leave_out_the_series(app_server, page, monkeypatch):
    expect = playwright_api.expect
    monkeypatch.setitem(BUNDLES[949]["details"], "director", "Michael Mann")
    monkeypatch.setitem(BUNDLES[348]["details"], "director", "Michael Mann")
    _open_drawer(app_server, page)
    expect(page.locator(".film-modal-series .series-pick")).to_have_count(2)
    expect(page.locator(".film-modal-same")).to_have_count(0)  # Alien is already in the series row


def test_on_a_touch_phone_keywords_fold_and_small_links_have_44px_hit_areas(app_server, browser, monkeypatch):
    expect = playwright_api.expect
    details = BUNDLES[949]["details"]
    monkeypatch.setitem(details, "director", "Michael Mann")
    monkeypatch.setitem(details, "cast", ["Al Pacino", "Robert De Niro"])
    monkeypatch.setitem(details, "keywords", ["heist", "robbery", "cop", "obsession", "shootout"])
    monkeypatch.setitem(details, "overview", "A thief and a detective. " * 20)
    context = browser.new_context(
        service_workers="block", viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True
    )
    page = context.new_page()
    page.emulate_media(reduced_motion="reduce")  # no sliding sheet or smooth scroll while boxes are measured
    page.goto(app_server["url"] + "/watchlist?film=949")
    chips = page.locator("#film-details-content .film-modal-chips")
    expect(chips).to_be_visible(timeout=15000)
    # F17: three keywords on a phone, the rest behind "+2".
    expect(chips.locator(".chip-link:visible")).to_have_count(4)
    more = chips.locator(".chip-more")
    expect(more).to_have_text("+2")
    assert chips.locator(".chip-link").first.bounding_box()["height"] >= 43.5
    # F21: a tap 20px above the middle of each small link still hits it (an invisible 44px band).
    for selector in (".person-link", ".overview-more", ".film-modal-ratings button.rating"):
        link = page.locator(f"#film-details-content {selector}").first
        link.evaluate("el => el.scrollIntoView({block: 'center', behavior: 'instant'})")  # clear of the toast
        assert link.evaluate(
            "el => { const box = el.getBoundingClientRect(); const x = box.left + box.width / 2;"
            " const y = box.top + box.height / 2;"
            " return [y - 20, y + 20].every(at => el.contains(document.elementFromPoint(x, at))); }"
        ), selector
    more.click()
    expect(chips.locator(".chip-link:visible")).to_have_count(5)
    context.close()
