"""Browser tests: the filter bar, its menus, chips and the address."""

import re

import pytest

from tests.browser.helpers import tick_all_services, visible_titles

playwright_api = pytest.importorskip("playwright.sync_api")

pytestmark = pytest.mark.browser


def test_filters_from_a_link_survive_the_scan(app_server, page):
    expect = playwright_api.expect
    # The genre list is filled only when films arrive; the genre from the link must wait for it.
    page.goto(app_server["url"] + "/watchlist?genre=Action&rating=tmdb:7&providers=Netflix,Arte")
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    expect(page.locator('#genre-list input[value="Action"]')).to_be_checked()
    expect(page.locator("#visible-count")).to_have_text("1")
    assert visible_titles(page) == ["Heat"]
    # The same link again, now from the saved scan.
    page.reload()
    expect(page.locator('#genre-list input[value="Action"]')).to_be_checked()
    # The rating from the link shows as a chip; the chip clears it.
    expect(page.locator("#tmdb-filter")).to_have_value("7")  # the old ?rating=tmdb:7 link still works
    page.locator('.filter-chip[data-filter-id="tmdb-filter"] .chip-remove').click()
    expect(page.locator("#tmdb-filter")).to_have_value("")
    # The genre chip clears the genre.
    page.locator('.filter-chip[data-genre-include="Action"] .chip-remove').click()
    expect(page.locator('#genre-list input[value="Action"]')).not_to_be_checked()
    # The favorite status only belongs to the favorites view.
    expect(page.locator("#favorite-status-filter")).to_be_hidden()
    page.locator("#favorites-view").click()
    expect(page.locator("#favorite-status-filter")).to_be_visible()


def test_runtime_and_rating_filters_show_unit_and_source(app_server, page):
    expect = playwright_api.expect
    page.goto(app_server["url"] + "/watchlist")
    # The finished scan redraws the cards and closes menus and toasts; wait for it first.
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    page.locator("#runtime-pop summary").click()
    # Presets in minutes; a second tap on the chosen one clears it.
    page.locator('[data-runtime="120-150"]').click()
    expect(page.locator("#runtime-summary")).to_have_text("120–150 min")
    expect(page.locator('.filter-chip[data-filter-id="runtime-min"]')).to_have_text("Runtime from: 120 min")
    max_chip = page.locator('.filter-chip[data-filter-id="runtime-filter"]')
    expect(max_chip).to_have_text("Runtime: Up to 2h 30m")
    expect(page).to_have_url(re.compile(r"[?&]min=120&max=150"))
    page.locator('[data-runtime="120-150"]').click()
    expect(page.locator("#runtime-summary")).to_have_text("")
    # Typed values: the maximum alone, applied on Enter; min and max that contradict each other are swapped.
    page.locator("#runtime-high-field").fill("150")
    page.keyboard.press("Enter")
    expect(page.locator("#runtime-summary")).to_have_text("≤ 2h 30m")
    page.locator("#runtime-low-field").fill("200")
    page.keyboard.press("Enter")
    expect(page.locator("#runtime-min")).to_have_value("150")
    expect(page.locator("#runtime-filter")).to_have_value("200")
    page.locator("#runtime-reset").click()
    expect(page.locator("#runtime-filter")).to_have_value("0")
    page.keyboard.press("Escape")
    page.locator("#rating-pop summary").click()
    page.locator('[data-rating="tmdb:7"]').click()
    expect(page.locator("#rating-summary")).to_have_text("TMDB 7+")
    expect(page.locator('.filter-chip[data-filter-id="tmdb-filter"]')).to_have_text("TMDB: 7+")
    expect(page.locator("#tmdb-note")).to_be_visible()
    # No film has a Letterboxd rating yet, so only TMDB is offered.
    expect(page.locator("#rating-lb")).to_be_hidden()
    # The two minimums are independent: setting Letterboxd keeps TMDB.
    page.evaluate("document.getElementById('rating-lb').hidden = false")
    page.locator('[data-rating="lb:3.5"]').click()
    expect(page.locator("#rating-summary")).to_have_text("LB 3.5+ · TMDB 7+")
    assert "lb=3.5" in page.url and "tmdb=7" in page.url
    page.locator("#tmdb-reset").click()
    expect(page.locator("#rating-summary")).to_have_text("LB 3.5+")


def test_filter_bar_cost_genres_runtime_and_the_address(app_server, page):
    expect = playwright_api.expect
    page.goto(app_server["url"] + "/watchlist")
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    tick_all_services(page)
    expect(page.locator("#visible-count")).to_have_text("2")
    # Cost: Free leaves Heat (Netflix subscription) out; each segment shows its count.
    expect(page.locator('[data-cost-count="free"]')).to_have_text("1")
    page.locator('#cost-options label:has(input[value="free"])').click()
    assert visible_titles(page) == ["Alien"]
    expect(page.locator('#filter-chips [data-filter-id="cost-filter"]')).to_contain_text("Cost: Free")
    expect(page.locator('#filter-chips [data-filter-id="cost-filter"]')).not_to_contain_text(
        "Free1"
    )  # no count
    expect(page).to_have_url(re.compile(r"[?&]cost=free"))
    page.locator('#cost-options label:has(input[value="all"])').click()
    # Genres: "No" excludes Action; the menu counts per genre.
    page.locator("#genre-pop summary").click()
    expect(page.locator('[data-genre-count="Action"]')).to_have_text("1")
    page.locator('#genre-list .genre-exclude[data-genre="Action"]').click()
    page.keyboard.press("Escape")
    assert visible_titles(page) == ["Alien"]
    expect(page.locator('.filter-chip[data-genre-exclude="Action"]')).to_have_text("No Action")
    expect(page).to_have_url(re.compile(r"[?&]nogenre=Action"))
    # The whole state survives a reload through the address.
    page.reload()
    expect(page.locator("#progress-count")).to_have_text(re.compile("Complete|Saved"), timeout=15000)
    assert visible_titles(page) == ["Alien"]
    page.locator('.filter-chip[data-genre-exclude="Action"] .chip-remove').click()
    # Runtime: Heat runs 120 min, Alien has no runtime, so a limit keeps only Heat.
    page.locator("#runtime-pop summary").click()
    page.locator("#runtime-high-field").fill("120")
    page.keyboard.press("Enter")
    page.keyboard.press("Escape")
    assert visible_titles(page) == ["Heat"]
    runtime_chip = page.locator('.filter-chip[data-filter-id="runtime-filter"]')
    expect(runtime_chip).to_have_text("Runtime: Up to 2h")


def test_filter_menus_stay_inside_the_window(app_server, page):
    expect = playwright_api.expect
    page.set_viewport_size({"width": 820, "height": 800})
    page.goto(app_server["url"] + "/watchlist")
    expect(page.locator("article.film").first).to_be_visible(timeout=15000)
    for name in ("services-pop", "genre-pop", "runtime-pop", "more-filters", "sort-pop"):
        if page.locator(f"#{name}.is-moved").count():
            continue  # it moved into the "More filters" panel (see the test below)
        page.locator(f"#{name} > summary").click()
        # The menu is moved into view on its toggle event, which can come a moment after the click.
        inside = "s => { const r = document.querySelector(s).getBoundingClientRect();"
        inside += " return r.left >= 0 && r.right <= 820; }"
        page.wait_for_function(inside, arg=f"#{name} > .filter-menu", timeout=3000)
        page.locator(f"#{name} > summary").click()  # close it again: an open panel may cover the next button


def test_year_and_runtime_move_into_more_filters_when_the_bar_wraps(app_server, page):
    expect = playwright_api.expect
    page.set_viewport_size({"width": 2400, "height": 900})
    page.goto(app_server["url"] + "/watchlist")
    expect(page.locator("article.film").first).to_be_visible(timeout=15000)
    page.set_viewport_size({"width": 830, "height": 900})
    expect(page.locator("#moved-slot > #year-pop.is-moved")).to_have_count(1)
    page.locator("#more-filters > summary").click()
    expect(page.locator("#moved-slot #year-pop .dual-range")).to_be_visible()  # shown inline in the panel
    page.locator("#moved-slot #year-max").evaluate(
        "e => { e.value = 1999; e.dispatchEvent(new Event('input', {bubbles: true})); }"
    )
    assert page.locator("#year-to").input_value() == "1999"
    expect(page.locator("#more-filters-count")).to_have_text("· 1")  # a moved filter is counted on the button
    expect(page.locator("#moved-slot > #rating-pop.is-moved")).to_have_count(1)  # Rating gives way last
    page.locator("#moved-slot #rating-chips-tmdb .chip", has_text="7+").first.click()
    expect(page.locator("#tmdb-filter")).to_have_value("7")
    expect(page.locator("#more-filters-count")).to_have_text("· 2")
    expect(page.locator("#more-filters")).to_have_attribute("open", "")  # still open
    page.keyboard.press("Escape")
    page.set_viewport_size({"width": 2400, "height": 900})
    expect(page.locator("#moved-slot > .filter-pop")).not_to_have_count(2)  # with room, one moves back
    expect(page.locator("#year-to")).to_have_value("1999")  # the value stays


def test_year_and_rating_panels_and_service_search(app_server, page):
    expect = playwright_api.expect
    page.goto(app_server["url"] + "/watchlist")
    # The redraw after the first scan would reset typed years; start once it is done.
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    expect(page.locator("article.film").first).to_be_visible(timeout=15000)
    page.wait_for_load_state("networkidle")
    page.locator("#year-pop > summary").click()
    # Decades set both ends; Heat (1995) is the one film of the 1990s.
    page.locator('[data-decade="1990-1999"]').click()
    expect(page.locator("#year-from")).to_have_value("1990")
    expect(page.locator("#year-to")).to_have_value("1999")
    expect(page.locator('[data-decade="1990-1999"]')).to_have_attribute("aria-pressed", "true")
    expect(page.locator('[data-decade-count="1990-1999"]')).to_have_text("1")
    page.locator('[data-decade="1990-1999"]').click()
    expect(page.locator("#year-from")).to_have_value("")
    # Typed years: "to" before "from" is put in order, never a contradiction.
    page.locator("#year-from-field").fill("2000")
    page.keyboard.press("Enter")
    page.locator("#year-to-field").fill("1980")
    page.keyboard.press("Enter")
    expect(page.locator("#year-from")).to_have_value("1980")
    expect(page.locator("#year-to")).to_have_value("2000")
    page.locator("#year-reset").click()
    page.locator("#year-max").evaluate(
        "e => { e.value = 1999; e.dispatchEvent(new Event('input', {bubbles: true})); }"
    )
    assert page.locator("#year-to").input_value() == "1999"
    expect(page.locator("#filter-chips")).to_contain_text("To: 1999")
    expect(page.locator("#year-reset")).to_be_visible()
    # A chip's text opens its panel, its x removes only that filter.
    page.keyboard.press("Escape")
    page.locator("#filter-chips .chip-open", has_text="To: 1999").click()
    expect(page.locator("#year-pop")).to_have_attribute("open", "")
    page.locator("#filter-chips .filter-chip[data-filter-id='year-to'] .chip-remove").click()
    expect(page.locator("#year-to")).to_have_value("")
    page.locator("#rating-pop > summary").click()
    page.locator("#rating-chips-tmdb .chip", has_text="7+").first.click()
    expect(page.locator("#tmdb-filter")).to_have_value("7")
    assert "tmdb=7" in page.url and "rating=" not in page.url
    page.locator("#tmdb-reset").click()
    expect(page.locator("#tmdb-filter")).to_have_value("")
    # The services menu finds a service that is not one of the own ones.
    page.locator("#services-button").click()
    page.locator("#services-search").fill("zzzz")
    expect(page.locator("#services-list .services-group:visible")).to_have_count(0)


def test_many_filter_chips_collapse_behind_a_more_button(app_server, page):
    expect = playwright_api.expect
    page.goto(app_server["url"] + "/watchlist?votes=1000&ages=16&max=120&rating=tmdb:7&cost=free")
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    chips = page.locator("#filter-chips .filter-chip:not(.chips-more):not(.filter-reset)")
    expect(page.locator("#filter-chips .chips-more")).to_have_text(re.compile(r"^\+\d+ more$"), timeout=15000)
    assert chips.count() == 3
    page.locator("#filter-chips .chips-more").click()
    assert chips.count() >= 5
    expect(page.locator("#filter-chips .chips-more")).to_have_text("Fewer")


def test_a_chip_removes_only_its_own_filter(app_server, page):
    expect = playwright_api.expect
    page.goto(app_server["url"] + "/watchlist?genre=Action&tmdb=7&min=90&max=150&cost=subscription")
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    expect(page.locator("#tools-count")).to_have_text(" · 5")
    page.locator('.filter-chip[data-filter-id="runtime-min"] .chip-remove').click()
    expect(page.locator("#runtime-min")).to_have_value("0")
    expect(page.locator("#runtime-filter")).to_have_value("150")  # the other end of the range stays
    expect(page.locator("#tmdb-filter")).to_have_value("7")
    expect(page.locator("#cost-filter")).to_have_value("subscription")
    expect(page.locator('#genre-list input[value="Action"]')).to_be_checked()
    expect(page.locator("#tools-count")).to_have_text(" · 4")
    assert "min=" not in page.url and "max=150" in page.url
    # "Remove all" in the chip row clears everything.
    page.locator("#filter-chips [data-reset-filters]").click()
    expect(page.locator("#filter-chips")).to_be_hidden()
    expect(page.locator("#tools-count")).to_have_text("")


def test_service_picker_applies_only_on_apply(app_server, page):
    expect = playwright_api.expect
    page.goto(app_server["url"] + "/watchlist")
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    expect(page.locator("#visible-count")).to_have_text("1")
    # The count beside a service is what ticking it would bring, under the other filters.
    page.locator("#services-button").click()
    expect(page.locator('[data-service-count="Arte"]')).to_have_text("1")
    page.locator('#services-menu input[value="Arte"]').check()
    expect(page.locator("#services-ticked")).to_have_text("2 services ticked")
    expect(page.locator("#visible-count")).to_have_text("1")  # nothing changes before Apply
    page.locator("#services-cancel").click()
    expect(page.locator("#services-pop")).not_to_have_attribute("open", "")
    page.locator("#services-button").click()
    expect(page.locator('#services-menu input[value="Arte"]')).not_to_be_checked()  # Cancel dropped the tick
    page.locator('#services-menu input[value="Arte"]').check()
    page.keyboard.press("Escape")  # closing any other way drops it too
    expect(page.locator("#visible-count")).to_have_text("1")
    page.locator("#services-button").click()
    page.locator('#services-menu input[value="Arte"]').check()
    page.locator("#services-apply").click()
    expect(page.locator("#visible-count")).to_have_text("2")
    expect(page.locator(".filter-chip[data-services]")).to_contain_text("Arte, Netflix")
    expect(page).to_have_url(re.compile(r"[?&]providers=Arte%2CNetflix"))


def test_own_services_stay_out_of_the_address_and_old_links_still_work(app_server, page):
    expect = playwright_api.expect
    page.goto(app_server["url"] + "/watchlist?cost=free")
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    expect(page).to_have_url(re.compile(r"cost=free"))
    assert "providers" not in page.url  # Netflix, the own service, is the default
    # An old link that spells out the services still ticks them.
    page.goto(app_server["url"] + "/watchlist?providers=Netflix,Arte")
    expect(page.locator("#visible-count")).to_have_text("2", timeout=15000)
    expect(page.locator("#services-button")).to_have_attribute("aria-label", "Services: 2 ticked")
    # A link with the own services only drops them from the address.
    page.goto(app_server["url"] + "/watchlist?providers=Netflix")
    expect(page.locator("#visible-count")).to_have_text("1", timeout=15000)
    assert "providers" not in page.url
    # No service ticked is written as an empty providers= and reads back as none, not as the own ones.
    page.locator("#services-button").click()
    page.locator("#clear-providers").click()
    page.locator("#services-apply").click()
    expect(page).to_have_url(re.compile(r"[?&]providers=(&|$)"))
    page.reload()
    button = page.locator("#services-button")
    expect(button).to_have_attribute("aria-label", "Services: 0 ticked", timeout=15000)


def test_genres_all_of_and_only_rated(app_server, page):
    expect = playwright_api.expect
    page.goto(app_server["url"] + "/watchlist?providers=Netflix,Arte")
    expect(page.locator("#visible-count")).to_have_text("2", timeout=15000)
    page.locator("#genre-pop > summary").click()
    expect(page.locator("#genre-match")).to_be_hidden()  # one genre or none: nothing to combine
    page.locator("#genre-search").fill("sci")
    expect(page.locator("#genre-list .genre-option:visible")).to_have_count(1)
    page.locator("#genre-search").fill("")
    page.locator('#genre-list input[value="Action"]').check()
    page.locator('#genre-list input[value="Thriller"]').check()
    expect(page.locator("#genre-chosen .chip")).to_have_count(2)
    expect(page.locator("#visible-count")).to_have_text("2")  # Heat or Alien (Thriller)
    page.locator('#genre-match label:has(input[value="all"])').click()
    expect(page.locator("#visible-count")).to_have_text("1")  # only Heat has both
    expect(page).to_have_url(re.compile(r"genremode=all"))
    page.locator('#genre-chosen [data-genre-clear="Action"]').click()
    expect(page.locator('#genre-list input[value="Action"]')).not_to_be_checked()
    page.keyboard.press("Escape")
    page.locator("#rating-pop > summary").click()
    page.locator("#only-rated").check()
    expect(page.locator('.filter-chip[data-filter-id="only-rated"]')).to_have_text("Only rated films")
    assert "rated=1" in page.url


def test_no_results_explain_and_offer_edit_on_a_phone(app_server, page):
    expect = playwright_api.expect
    page.set_viewport_size({"width": 390, "height": 844})
    page.goto(app_server["url"] + "/watchlist?q=nothing-like-this&max=150")
    expect(page.locator("#filters-empty")).to_be_visible(timeout=15000)
    # Each filter that keeps films away is named with what its removal brings back.
    expect(page.locator("#empty-ways")).to_have_text("Remove Search: nothing-like-this to see 1 film")
    page.locator("#empty-edit").click()
    expect(page.locator("body")).to_have_class(re.compile("tools-open"))
    # The chips move into the sheet; the foot says how many films the filters leave.
    expect(page.locator("#sheet-chips")).to_be_visible()
    expect(page.locator("#sheet-chips #filter-chips .filter-chip[data-filter-id]")).to_have_count(2)
    expect(page.locator("#filter-sheet-done")).to_have_text("Show 0 films")
    page.locator('#sheet-chips .filter-chip[data-filter-id="film-search"] .chip-remove').click()
    expect(page.locator("#sheet-chip-count")).to_have_text("1")
    # A row opens its own view; its head leads back, the rest of the sheet steps aside.
    page.locator("#genre-pop > summary").click()
    expect(page.locator("#cost-options")).to_be_hidden()
    expect(page.locator("#genre-search")).to_be_visible()
    page.locator("#genre-pop > summary").click()
    expect(page.locator("#cost-options")).to_be_visible()
    page.locator("#filter-sheet-close").click()
    expect(page.locator(".active-filters #filter-chips")).to_have_count(1)  # back under the tabs


def test_touch_rows_are_48px_and_the_cost_tiles_do_not_overlap(app_server, browser):
    expect = playwright_api.expect
    context = browser.new_context(
        service_workers="block", has_touch=True, is_mobile=True, viewport={"width": 390, "height": 844}
    )
    page = context.new_page()
    try:
        page.goto(app_server["url"] + "/watchlist")
        expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
        page.locator("#tools-toggle").tap()
        expect(page.locator("#filter-sheet-close")).to_be_focused()  # no keyboard popping up on a phone
        page.wait_for_timeout(450)  # it slides up first
        heights = page.locator("#film-filters > details.filter-pop:not([hidden]) > summary").evaluate_all(
            "items => items.map(item => item.getBoundingClientRect().height)"
        )
        assert heights and min(heights) >= 48
        tiles = page.locator("#cost-options label").evaluate_all(
            "items => items.map(item => item.getBoundingClientRect()).map(r => [r.top, r.bottom])"
        )
        assert tiles[2][0] >= tiles[0][1] and tiles[3][0] >= tiles[1][1]  # second row under the first
        page.locator("#services-button").tap()
        row = page.locator(".service-option").first.bounding_box()
        toggle = page.locator("[data-group-toggle]").first.bounding_box()
        assert row["height"] >= 48 and toggle["width"] >= 48 and toggle["height"] >= 48
        page.locator("#services-button").tap()
        page.locator("#more-filters > summary").tap()
        assert page.locator(".filter-group > summary").first.bounding_box()["height"] >= 48
    finally:
        context.close()
