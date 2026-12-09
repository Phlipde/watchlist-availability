"""Browser tests: Tonight's service logos as filter links and the reason line on the Top picks."""

import re

import pytest

from tests.helpers import know_services

playwright_api = pytest.importorskip("playwright.sync_api")

pytestmark = pytest.mark.browser

EVENING = "2026-11-29T19:00:00"  # Heat (2h) ends at 21:00, before the 23:30 cutoff: a Top pick


def wait_for_size(page, selector: str, check: str) -> None:
    """Wait until the first element for `selector` is laid out and its box passes `check` (JS on r)."""
    page.wait_for_function(
        "([selector, check]) => { const el = document.querySelector(selector); if (!el) return false;"
        " const r = el.getBoundingClientRect();"
        " return r.width > 0 && new Function('r', `return ${check}`)(r); }",
        arg=[selector, check],
    )


def test_service_logo_opens_the_grid_filtered_to_that_service(app_server, page):
    expect = playwright_api.expect
    app_server["settings"].update({"subscriptions": ["Netflix", "Arte"]})
    page.goto(app_server["url"])
    links = page.locator("#context-text .service-link")
    expect(links).to_have_count(2, timeout=15000)
    # Desktop: 28px logos, no enlarged touch target.
    wait_for_size(page, "#context-text .service-link", "r.width === 28 && r.height === 28")
    arte = page.get_by_role("link", name=re.compile(r"^Arte · 1 film"))
    expect(arte).to_have_attribute("data-tip", "Arte · 1 film")
    expect(arte).to_have_attribute("href", "/watchlist?providers=Arte")
    arte.click()
    page.wait_for_url(re.compile(r"/watchlist\?providers=Arte$"))
    expect(page.locator("#results article.film").first).to_be_visible(timeout=15000)
    expect(page.locator("#results article.film .film-title")).to_have_text(["Alien"])
    page.go_back()
    page.get_by_role("link", name=re.compile(r"^Netflix · 1 film")).click()
    expect(page.locator("#results article.film .film-title")).to_have_text(["Heat"], timeout=15000)


def test_no_ticked_services_no_logo_row(app_server, page):
    expect = playwright_api.expect
    app_server["settings"].update({"subscriptions": []})
    page.goto(app_server["url"])
    expect(page.locator("#context-text")).to_contain_text("0 films available", timeout=15000)
    expect(page.locator("#context-text .service-links")).to_have_count(0)


def test_top_pick_says_why_it_is_there(app_server, page):
    expect = playwright_api.expect
    page.clock.set_fixed_time(EVENING)
    page.goto(app_server["url"])
    top = page.locator('section.film-row[aria-labelledby="row-top"]')
    expect(top.locator(".film-title")).to_have_text(["Heat"], timeout=15000)
    # Runtime and service from pickReason; the rating stays in the year line only.
    note = top.locator(".film-note")
    expect(note).to_have_text("2h · on Netflix")
    expect(top.locator(".year")).to_contain_text("8.0")
    assert page.locator('.film-row:not([aria-labelledby="row-top"]) .film-note').count() == 0
    # A favorite says so first.
    top.locator(".favorite").click()
    expect(note).to_have_text("Favorite · 2h · on Netflix")
    style = note.evaluate("el => { const s = getComputedStyle(el); return [s.whiteSpace, s.textOverflow]; }")
    assert style == ["nowrap", "ellipsis"]


def test_phone_360_no_overflow_and_touch_targets(app_server, browser):
    expect = playwright_api.expect
    names = ["Netflix", "Arte", "MUBI", *(f"Long Service Name {n}" for n in range(7))]
    know_services(app_server["store"], names)
    app_server["settings"].update({"subscriptions": names})
    context = browser.new_context(
        service_workers="block", viewport={"width": 360, "height": 740}, is_mobile=True, has_touch=True
    )
    page = context.new_page()
    errors: list[str] = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.clock.set_fixed_time(EVENING)
    page.goto(app_server["url"])
    expect(page.locator(".film-row .film-note").first).to_be_visible(timeout=15000)
    # More services than fit: six logos, then "+N" to the whole watchlist.
    links = page.locator("#context-text .service-link:not(.service-link-more)")
    expect(links).to_have_count(6)
    more = page.locator("#context-text .service-link-more")
    expect(more).to_have_text("+4")
    expect(more).to_have_attribute("href", "/watchlist")
    # 44px touch targets on touch screens only, around the same 28px logo.
    wait_for_size(page, "#context-text .service-link", "r.width >= 44 && r.height >= 44")
    wait_for_size(page, "#context-text .service-link-logo", "r.width === 28 && r.height === 28")
    page.wait_for_timeout(200)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
    # The reason line stays inside its card.
    assert page.evaluate(
        "[...document.querySelectorAll('.film-note')].every(el => {"
        " const card = el.closest('article').getBoundingClientRect(); const r = el.getBoundingClientRect();"
        " return r.right <= card.right + 1 && el.getClientRects().length === 1; })"
    )
    context.close()
    assert errors == [], f"JavaScript errors: {errors}"


EXTRA_SERVICES = [f"Service {n:02d}" for n in range(12)]
ALL_ROWS = 2 + len(EXTRA_SERVICES)  # On Netflix, Free (Alien on Arte) and one row per extra service


def open_tonight_with_many_rows(app_server, page) -> None:
    """Tonight on a short window, with one extra film (and so one extra row) per extra service."""
    expect = playwright_api.expect
    know_services(app_server["store"], ["Netflix", "Arte", "MUBI", *EXTRA_SERVICES])
    app_server["settings"].update({"subscriptions": ["Netflix", "Arte", *EXTRA_SERVICES]})
    page.goto(app_server["url"] + "/watchlist")
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)

    def more_films(route):
        snapshot = route.fetch().json()
        snapshot["results"] += [
            {"key": f"t:{900 + n}", "title": f"Extra {n}", "year": 2000, "providers": {name: ["flatrate"]}}
            for n, name in enumerate(EXTRA_SERVICES)
        ]
        route.fulfill(json=snapshot)

    page.route("**/api/latest*", more_films)
    page.set_viewport_size({"width": 1000, "height": 500})
    page.goto(app_server["url"])
    expect(page.locator("#tonight-rows .film-row").first).to_be_visible(timeout=15000)


def test_without_intersection_observer_every_row_is_drawn(app_server, page):
    expect = playwright_api.expect
    page.add_init_script("delete window.IntersectionObserver")
    open_tonight_with_many_rows(app_server, page)
    expect(page.locator("#tonight-rows .film-row")).to_have_count(ALL_ROWS)
    expect(page.locator("#rows-sentinel")).to_have_count(0)


def test_more_rows_load_while_scrolling(app_server, page):
    expect = playwright_api.expect
    open_tonight_with_many_rows(app_server, page)
    rows = page.locator("#tonight-rows .film-row")
    total = ALL_ROWS
    assert rows.count() < total  # the rest waits until you scroll near the end
    expect(page.locator("#more-rows")).to_have_count(0)  # no button any more
    expect(page.locator("#rows-sentinel")).to_have_count(1)
    for _ in range(20):
        if rows.count() == total:
            break
        page.mouse.wheel(0, 4000)
        page.wait_for_timeout(100)
    expect(rows).to_have_count(total)
    expect(page.locator("#rows-sentinel")).to_have_count(0)
    # Appended cards join the roving tabindex: the arrow keys reach the last row.
    rows.first.locator(".film-open").first.focus()
    for _ in range(total - 1):
        page.keyboard.press("ArrowDown")
    expect(rows.last.locator(".film-open").first).to_be_focused()
    # A redraw (a heart) keeps the loaded rows: the page does not jump back up.
    rows.last.locator(".favorite").first.click()
    expect(rows).to_have_count(total)
    expect(page.locator("#tonight-gone")).to_be_attached()  # still after the rows
