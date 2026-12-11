"""Browser tests: the answer card on /subscriptions, the rent-only link and the free-service x."""

import datetime
import re

import pytest

from tests.browser import conftest
from tests.browser.helpers import open_watchlist

playwright_api = pytest.importorskip("playwright.sync_api")

pytestmark = pytest.mark.browser


def wait_complete(page, url):
    open_watchlist(page, f"{url}/watchlist")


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
    playwright_api.expect(page.locator("#toast-text")).to_have_text("Removed Arte")
    # After the undo window the page loads again and the free block (Arte's films) is gone.
    playwright_api.expect(page.locator(".free-block")).to_have_count(0, timeout=10000)
    assert page.evaluate("window.notReloaded") is None
    assert settings.subscriptions("DE") == ["Netflix"]


def test_plan_to_cancel_from_the_answer_card_sets_the_end_date(app_server, page):
    settings = app_server["settings"]
    wait_complete(page, app_server["url"])
    # MUBI has a price and no watchlist film: the card says to cancel it.
    settings.update({"subscriptions": ["Netflix", "MUBI"], "costs": {"MUBI": {"price": 5}}})
    page.goto(f"{app_server['url']}/subscriptions")
    card = page.locator(".answer")
    card.get_by_role("button", name="Plan to cancel MUBI…").click()
    dialog = page.locator("#cancel-dialog")
    playwright_api.expect(dialog).to_be_visible()
    day = (datetime.date.today() + datetime.timedelta(days=10)).isoformat()
    dialog.locator("#cancel-date").fill(day)
    dialog.get_by_role("button", name="Cancel subscription").click()
    playwright_api.expect(card).to_contain_text("Cancellation planned")
    playwright_api.expect(page.locator("#save-state")).to_have_text("Saved")
    assert settings.costs("DE")["MUBI"]["ends_on"] == day


def test_the_page_asks_for_prices_once_even_when_the_answer_is_cancel(app_server, page, monkeypatch):
    # Heat is on Netflix and MUBI: a service loses nothing on cancel, a "To cancel" row judged by count.
    monkeypatch.setitem(
        conftest.BUNDLES[949], "providers", {"DE": {"Netflix": ["flatrate"], "MUBI": ["flatrate"]}}
    )
    wait_complete(page, app_server["url"])
    app_server["settings"].update({"subscriptions": ["Netflix", "MUBI"]})
    page.goto(f"{app_server['url']}/subscriptions")
    expect = playwright_api.expect
    expect(page.locator(".answer")).to_contain_text("To cancel")
    expect(page.locator(".answer")).not_to_contain_text("Keep or cancel: prices missing")
    prompts = page.locator("#subscriptions-page").get_by_role(
        "button", name=re.compile(r"(add|enter)\b.*price", re.I)
    )
    expect(prompts).to_have_count(1)
    prompt = page.locator(".answer").get_by_role("button", name="Enter the prices")
    prompt.click()
    expect(page.locator("#subscriptions-table [name=price]").first).to_be_focused()


def test_phone_worth_actions_sit_under_each_row_and_the_plan_starts_closed(app_server, page, monkeypatch):
    monkeypatch.setitem(
        conftest.BUNDLES[348], "providers", {"DE": {"MUBI": ["flatrate"], "Paramount Plus": ["flatrate"]}}
    )
    page.set_viewport_size({"width": 390, "height": 844})
    wait_complete(page, app_server["url"])
    page.goto(f"{app_server['url']}/subscriptions")
    expect = playwright_api.expect
    # "Worth a month?" starts closed: the answer's "Try" rows come from the same list.
    expect(page.locator("#worth-box")).not_to_have_attribute("open", "")
    page.locator("#worth-box > summary").click()
    scroll = page.locator(".worth .table-scroll")
    assert scroll.evaluate("el => el.scrollWidth <= el.clientWidth")
    try_it = page.locator('tr[data-worth="MUBI"] .try-it')
    box = try_it.bounding_box()
    assert box and box["x"] + box["width"] <= 390
    # Budget, next months and what if wait behind one closed box; "Add to What if" opens it at that service.
    expect(page.locator("#planner-box")).not_to_have_attribute("open", "")
    expect(page.locator("#whatif")).to_be_hidden()
    try_it.click()
    expect(page.locator('#whatif input[value="MUBI"]')).to_be_focused()
    expect(page.locator('#whatif input[value="MUBI"]')).to_be_checked()


def test_the_calendar_link_is_masked_and_copied_on_click(app_server, page):
    wait_complete(page, app_server["url"])
    page.goto(f"{app_server['url']}/subscriptions")
    page.evaluate(
        "window.copied = null; navigator.clipboard.writeText = async text => { window.copied = text; }"
    )
    page.get_by_text("Calendar with the subscription dates").click()
    assert "token=••••••" in page.locator("#subscriptions-page").inner_text()
    page.get_by_role("button", name="Copy calendar link").click()
    playwright_api.expect(page.locator(".copy-state").first).to_have_text("Copied")
    assert page.evaluate("window.copied").startswith(f"{app_server['url']}/calendar.ics?token=")


def test_a_blocked_clipboard_shows_the_link_in_a_field(app_server, page):
    wait_complete(page, app_server["url"])
    page.goto(f"{app_server['url']}/subscriptions")
    page.evaluate("navigator.clipboard.writeText = async () => { throw new Error('blocked'); }; 0")
    page.get_by_text("Calendar with the subscription dates").click()
    page.get_by_role("button", name="Copy calendar link").click()
    playwright_api.expect(page.locator(".copy-field")).to_have_value(
        __import__("re").compile(r"/calendar\.ics\?token=")
    )


def test_phone_shows_the_answer_first_and_opens_the_rest_on_demand(app_server, page, monkeypatch):
    expect = playwright_api.expect
    monkeypatch.setitem(
        conftest.BUNDLES[348], "providers", {"DE": {"MUBI": ["flatrate"], "Paramount Plus": ["flatrate"]}}
    )
    page.set_viewport_size({"width": 390, "height": 844})
    wait_complete(page, app_server["url"])
    page.goto(f"{app_server['url']}/subscriptions")
    # Right under the title comes the answer, in the first screen; no lead sentence or buttons above it.
    first = page.locator("main > :is(section, p, div, details):visible").first
    expect(first).to_have_class(re.compile(r"\banswer\b"))
    box = page.locator(".answer").bounding_box()
    assert box and box["y"] < 844 / 3
    # The per-service shares, the calendar link, "Worth a month?" and the plan start closed and open on a tap.
    for summary, inside in (
        ("Share per service", page.locator(".insights")),
        ("Calendar with the subscription dates", page.get_by_role("button", name="Copy calendar link")),
        ("Worth a month?", page.locator('tr[data-worth="MUBI"] .worth-open')),
        ("Plan", page.locator("#budget")),
    ):
        expect(inside).to_be_hidden()
        page.locator("summary", has_text=summary).click()
        expect(inside).to_be_visible()
    # The month and year totals are said once, in the table.
    expect(page.locator("#subscriptions-page")).not_to_contain_text("Which subscriptions are worth it")
    assert page.locator(".cost-line").count() == 0


def test_plan_lists_only_services_you_do_not_have_and_follows_the_table_prices(app_server, page, monkeypatch):
    # F11: Netflix is yours, its price lives on its row; MUBI is not yours and gets a field in the plan.
    monkeypatch.setitem(conftest.BUNDLES[348], "providers", {"DE": {"MUBI": ["flatrate"]}})
    wait_complete(page, app_server["url"])
    page.goto(f"{app_server['url']}/subscriptions")
    expect = playwright_api.expect
    page.locator("#planner-box > summary").click()
    page.locator(".candidate-details > summary").click()
    expect(page.locator("#candidate-prices [data-price]")).to_have_count(1)
    expect(page.locator('#candidate-prices [data-price="MUBI"]')).to_have_count(1)
    expect(page.locator("#budget-result")).to_contain_text("Nothing fits this budget")
    # A price typed on Netflix's row reaches the budget without a reload.
    page.get_by_role("button", name="Enter the prices").first.click()
    price = page.locator('tr[data-service="Netflix"] [name=price]')
    price.fill("9")
    price.press("Tab")
    expect(page.locator("#budget-result")).to_contain_text("Netflix")
    expect(page.locator("#budget-result")).to_contain_text("€9.00")


def test_one_chevron_summary_style_and_the_months_under_their_own_heading(app_server, page, monkeypatch):
    monkeypatch.setitem(conftest.BUNDLES[348], "providers", {"DE": {"MUBI": ["flatrate"]}})
    wait_complete(page, app_server["url"])
    page.goto(f"{app_server['url']}/subscriptions")
    # F12: one summary style with a chevron for every box of the page (not the film counts in the table).
    looks = page.locator("#subscriptions-page details:not(.only-here) > summary").evaluate_all(
        "els => els.map(el => [getComputedStyle(el, '::after').content, getComputedStyle(el).color])"
    )
    assert len(looks) >= 5
    assert all(content not in ("none", "normal") for content, _ in looks)
    assert len({color for _, color in looks}) == 1
    # F14: the month list sits under its own heading, apart from the budget's answer.
    page.locator("#planner-box > summary").click()
    playwright_api.expect(page.locator("#rotation-heading")).to_have_text(
        "Without prices: which service adds the most"
    )
    playwright_api.expect(page.locator("#rotation")).to_contain_text("Month 1: MUBI")
    # F24: the button says what it does.
    playwright_api.expect(page.locator('tr[data-worth="MUBI"] .try-it')).to_have_text("Add to What if")


def test_empty_price_fields_wait_for_the_one_prompt_and_numbers_follow_the_language(app_server, page):
    wait_complete(page, app_server["url"])
    page.goto(f"{app_server['url']}/subscriptions")
    expect = playwright_api.expect
    # F13: no total and no empty field until "Enter the prices" is tapped.
    price = page.locator('tr[data-service="Netflix"] [name=price]')
    expect(price).to_be_hidden()
    expect(page.locator("#totals")).to_be_hidden()
    page.get_by_role("button", name="Enter the prices").first.click()
    expect(price).to_be_focused()
    price.fill("7.5")
    price.press("Tab")
    expect(page.locator("#totals")).to_contain_text("€7.50 / month")
    # English writes percents without a space.
    assert " %" not in page.locator(".coverage").inner_text()


def test_coverage_segments_are_44px_targets_on_touch(app_server, browser):
    context = browser.new_context(
        service_workers="block", viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True
    )
    page = context.new_page()
    wait_complete(page, app_server["url"])
    page.goto(f"{app_server['url']}/subscriptions")
    seg = page.locator(".coverage-bar .seg").first
    box = seg.bounding_box()
    assert box and box["height"] >= 44
    hit = page.evaluate(
        "([x, y]) => document.elementFromPoint(x, y)?.closest('.seg') !== null",
        [box["x"] + box["width"] / 2, box["y"] + 4],
    )
    assert hit
    context.close()
