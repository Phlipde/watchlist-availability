"""Browser tests: the Seen archive (/seen) - rows per film, figures, sort, filters, groups, remove."""

import datetime
import json
import time

import pytest

from watchlist_app.validation import clean_seen

playwright_api = pytest.importorskip("playwright.sync_api")

pytestmark = pytest.mark.browser


def _seed(store) -> None:
    viewings = [
        {
            "tmdb_id": 949,
            "title": "Heat",
            "year": 1995,
            "seen_on": "2026-11-02",
            "rating": 4,
            "note": "Cinema",
            "source": "letterboxd",
        },
        {"tmdb_id": 949, "title": "Heat", "year": 1995, "seen_on": "2025-03-01", "rating": 3},
        {"tmdb_id": 348, "title": "Alien", "year": 1979, "seen_on": "2025-10-01"},
        {"tmdb_id": 11, "title": "Amélie", "year": 2001},
    ]
    for added, viewing in enumerate(viewings):
        entry = clean_seen({**viewing, "added_at": time.time() - 100 + added}, time.time())
        assert entry is not None
        store.add_seen(entry, profile_id=1)
    details = {
        949: {
            "genres": ["Crime", "Thriller"],
            "director": "Michael Mann",
            "cast": ["Al Pacino"],
            "runtime": 170,
        },
        348: {"genres": ["Horror"], "director": "Ridley Scott", "runtime": 117},
    }
    for tmdb_id, known in details.items():
        store._write("INSERT INTO films (tmdb_id, details) VALUES (?, ?)", (tmdb_id, json.dumps(known)))
    # Heat is on the watchlist: its row links to the details drawer there.
    store.save_scan(
        "DE",
        "tester",
        "tester",
        [{"key": "949", "tmdb_id": 949, "title": "Heat", "providers": {}}],
        [],
        {},
        profile_id=1,
    )


def _row(page, title):
    return page.locator(".seen-row", has_text=title)


def _titles(page):
    return page.locator(".seen-row-title").all_inner_texts()


def test_one_row_per_film_with_figures_and_its_viewings_behind_it(app_server, page):
    expect = playwright_api.expect
    _seed(app_server["store"])
    page.goto(app_server["url"] + "/seen")
    expect(page.locator(".seen-row")).to_have_count(3)
    figures = page.locator("#seen-figures")
    expect(figures).to_contain_text("Films")
    expect(figures.locator(".seen-figure").first).to_contain_text("3")
    expect(figures).to_contain_text("4 viewings")
    expect(figures).to_contain_text("Your stars")  # 4 and 3 given
    heat = _row(page, "Heat")
    expect(heat).to_contain_text("1995 · Crime · 2h 50m")
    expect(heat).to_contain_text("Watched 2× · last 2 Nov 2026")
    expect(_row(page, "Amélie")).to_contain_text("Day unknown")
    # Groups: months newest first, "Day unknown" last, each with films and hours.
    expect(page.locator(".seen-group-title")).to_have_text(["November 2026", "October 2025", "Day unknown"])
    expect(page.locator(".seen-group").first.locator(".seen-group-meta")).to_have_text("1 film · 3 h")
    heat.locator("[data-open]").click()
    more = heat.locator(".seen-row-more")
    expect(more).to_be_visible()
    expect(more.locator(".seen-visits li")).to_have_count(2)
    expect(more).to_contain_text("Directed by Michael Mann")
    expect(more.get_by_role("link", name="Open details on the watchlist")).to_have_attribute(
        "href", "/watchlist?film=949"
    )
    expect(_row(page, "Alien").get_by_role("link", name="Open details on the watchlist")).to_have_count(0)
    # A group folds.
    page.locator(".seen-group-head", has_text="Day unknown").click()
    expect(_row(page, "Amélie")).to_be_hidden()


def test_sort_is_kept_per_device_filters_combine_and_clear(app_server, page):
    expect = playwright_api.expect
    _seed(app_server["store"])
    page.goto(app_server["url"] + "/seen")
    expect(page.locator(".seen-row")).to_have_count(3)
    page.locator("#seen-sort-button").click()
    page.locator("#seen-sort-menu label", has_text="Title A–Z").click()
    expect(page.locator("#seen-sort-pop")).not_to_have_attribute("open", "")  # a pick closes the menu
    expect(page.locator("#seen-sort-button")).to_be_focused()
    page.locator("#seen-group-button").click()
    page.locator("#seen-group-menu label", has_text="None").click()
    expect(page.locator("#seen-group-pop")).not_to_have_attribute("open", "")
    expect(page.locator(".seen-group")).to_have_count(0)
    assert _titles(page) == ["Alien", "Amélie", "Heat"]
    page.reload()
    expect(page.locator("#seen-sort-summary")).to_have_text("Title A–Z")
    expect(page.locator(".seen-row")).to_have_count(3)
    assert _titles(page) == ["Alien", "Amélie", "Heat"]
    # Filters: a genre chip, then the search through director and cast.
    page.locator("#seen-filter-button").click()
    page.locator('#seen-filter-menu [data-filter="genres"]', has_text="Crime").click()
    expect(page.locator(".seen-row")).to_have_count(1)
    page.locator(
        '#seen-filter-menu [data-filter="decades"]', has_text="1970s"
    ).click()  # genre and decade: both must match
    expect(page.locator("#seen-none")).to_be_visible()
    page.keyboard.press("Escape")
    page.locator('#seen-chips [aria-label="Remove filter 1970s"]').click()
    expect(page.locator(".seen-row")).to_have_count(1)
    expect(page.locator("#seen-filter-count")).to_have_text(" (1)")
    page.locator("#seen-search").fill("pacino")
    expect(page.locator(".seen-row")).to_have_count(1)
    page.locator("#seen-search").fill("ridley")
    expect(page.locator("#seen-none")).to_be_visible()
    page.locator("#seen-none-clear").click()
    expect(page.locator(".seen-row")).to_have_count(3)
    expect(page.locator("#seen-active")).to_be_hidden()


def test_remove_a_film_with_undo_and_watched_again(app_server, page):
    expect = playwright_api.expect
    store = app_server["store"]
    _seed(store)
    page.goto(app_server["url"] + "/seen")
    heat = _row(page, "Heat")
    heat.get_by_label("Actions for Heat").click()
    heat.get_by_role("button", name="Remove all 2 viewings").click()
    expect(page.locator(".seen-row")).to_have_count(2)
    expect(page.locator("#seen-toast")).to_contain_text("Removed Heat from Seen")
    assert [entry["tmdb_id"] for entry in store.list_seen(profile_id=1)] == [348, 11]
    page.locator("#seen-toast-undo").click()
    expect(page.locator(".seen-row")).to_have_count(3)
    back = sorted(
        (e["seen_on"], e["rating"], e["note"], e["source"])
        for e in store.list_seen(profile_id=1)
        if e["tmdb_id"] == 949
    )  # put back as they were, a Letterboxd viewing stays one
    assert back == [("2025-03-01", 3.0, "", "app"), ("2026-11-02", 4.0, "Cinema", "letterboxd")]
    # Watched again today: one more viewing, the row says so; Undo takes it back.
    alien = _row(page, "Alien")
    alien.get_by_label("Actions for Alien").click()
    alien.get_by_role("button", name="Watched again today").click()
    expect(_row(page, "Alien")).to_contain_text("Watched 2×")
    assert len([e for e in store.list_seen(profile_id=1) if e["tmdb_id"] == 348]) == 2
    page.locator("#seen-toast-undo").click()
    expect(_row(page, "Alien")).not_to_contain_text("Watched 2×")
    assert len([e for e in store.list_seen(profile_id=1) if e["tmdb_id"] == 348]) == 1
    # One viewing out of two, from the expanded row.
    heat = _row(page, "Heat")
    heat.locator("[data-open]").click()
    heat.get_by_role("button", name="Remove the viewing of 1 Mar 2025").click()
    expect(_row(page, "Heat")).not_to_contain_text("Watched 2×")
    assert len([e for e in store.list_seen(profile_id=1) if e["tmdb_id"] == 949]) == 1


def test_select_several_and_remove_them_with_confirm_and_undo_then_empty_state(app_server, page):
    expect = playwright_api.expect
    store = app_server["store"]
    _seed(store)
    page.goto(app_server["url"] + "/seen")
    page.get_by_role("button", name="Select", exact=True).click()
    expect(page.locator("#seen-selectbar")).to_be_visible()
    _row(page, "Heat").get_by_label("Select Heat").check()
    _row(page, "Alien").locator("[data-open]").click()  # a tap on the row ticks it in Select mode
    expect(page.locator("#seen-selected")).to_have_text("2 selected")
    page.once("dialog", lambda dialog: dialog.accept())
    page.get_by_role("button", name="Remove 2").click()
    expect(page.locator(".seen-row")).to_have_count(1)
    expect(page.locator("#seen-selectbar")).to_be_hidden()  # the remove ends Select mode
    assert [entry["tmdb_id"] for entry in store.list_seen(profile_id=1)] == [11]
    page.locator("#seen-toast-undo").click()
    expect(page.locator(".seen-row")).to_have_count(3)
    expect(page.locator(".seen-check")).to_have_count(0)
    assert len(store.list_seen(profile_id=1)) == 4
    # Everything gone: the empty state says how to log a viewing.
    page.get_by_role("button", name="Select", exact=True).click()
    page.locator("#seen-select-all").click()
    page.once("dialog", lambda dialog: dialog.accept())
    page.get_by_role("button", name="Remove 3").click()
    expect(page.locator("#seen-empty")).to_be_visible()
    expect(page.locator("#seen-empty")).to_contain_text("tap Watched in its details")
    expect(page.locator("#seen-tools")).to_be_hidden()


def test_a_month_link_from_stats_opens_that_month(app_server, page):
    expect = playwright_api.expect
    _seed(app_server["store"])
    page.goto(app_server["url"] + "/seen")
    page.locator("#seen-group-button").click()
    page.locator("#seen-group-menu label", has_text="Year").click()
    expect(page.locator(".seen-group-title").first).to_have_text("2026")
    page.goto(app_server["url"] + "/stats")
    page.goto(app_server["url"] + "/seen#seen-2025-10")
    expect(page.locator("#seen-2025-10")).to_have_attribute("open", "")
    expect(page.locator("#seen-group-summary")).to_have_text("Month")


def test_a_stats_month_with_only_an_older_viewing_of_a_film_opens_that_film(app_server, page):
    # Heat seen this month and three months ago: the Stats bar of the older month links to a group that the
    # Seen page used to lack (it grouped films by their newest day only).
    expect = playwright_api.expect
    store = app_server["store"]
    today = datetime.date.today()
    year, month = divmod(today.year * 12 + today.month - 1 - 3, 12)
    older = datetime.date(year, month + 1, 1)
    for day in (today, older):
        entry = clean_seen({"tmdb_id": 949, "title": "Heat", "seen_on": day.isoformat()}, time.time())
        assert entry is not None
        store.add_seen(entry, profile_id=1)
    page.goto(app_server["url"] + "/stats")
    month = f"{older:%Y-%m}"
    page.locator(f'a[href="/seen#seen-{month}"]').click()
    group = page.locator(f"#seen-{month}")
    expect(group).to_have_attribute("open", "")
    expect(group.locator(".seen-row", has_text="Heat")).to_be_visible()
    expect(page.locator(".seen-row")).to_have_count(1)  # the film is shown once, in that month


def test_the_filter_menu_follows_a_removed_film_and_its_undo(app_server, page):
    # The menu was drawn once: after Heat (the one Crime film) was removed it still offered "Crime 1".
    expect = playwright_api.expect
    _seed(app_server["store"])
    page.goto(app_server["url"] + "/seen")
    crime = page.locator('#seen-filter-menu [data-filter="genres"][data-value="Crime"]')
    expect(crime).to_have_count(1)
    heat = _row(page, "Heat")
    heat.get_by_label("Actions for Heat").click()
    heat.get_by_role("button", name="Remove all 2 viewings").click()
    expect(page.locator(".seen-row")).to_have_count(2)
    expect(crime).to_have_count(0)
    page.locator("#seen-toast-undo").click()
    expect(page.locator(".seen-row")).to_have_count(3)
    expect(crime).to_have_count(1)


def test_phone_layout_fits_and_figures_sit_two_by_two(app_server, browser):
    expect = playwright_api.expect
    _seed(app_server["store"])
    context = browser.new_context(
        service_workers="block", viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True
    )
    page = context.new_page()
    page.goto(app_server["url"] + "/seen")
    expect(page.locator(".seen-row")).to_have_count(3)
    boxes = [item.bounding_box() for item in page.locator(".seen-figure").all()]
    assert boxes[0]["y"] == boxes[1]["y"] and boxes[2]["y"] > boxes[0]["y"]
    assert page.evaluate("document.documentElement.scrollWidth") <= 390
    more = page.get_by_label("Actions for Heat")
    assert more.bounding_box()["height"] >= 44
    more.click()
    menu = _row(page, "Heat").locator(".seen-row-actions")
    expect(menu).to_be_visible()
    box = menu.bounding_box()
    assert box["x"] >= 0 and box["x"] + box["width"] <= 390
    context.close()
