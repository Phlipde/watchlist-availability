"""Browser tests: availability history and "Mark watched" in the film drawer."""

import re
import time

import pytest

from watchlist_app.validation import clean_seen

playwright_api = pytest.importorskip("playwright.sync_api")

pytestmark = pytest.mark.browser

KEY = "949"


def _change(provider, kind):
    return {"film_key": KEY, "title": "Heat", "year": 1995, "provider": provider, "change": kind}


def _open_drawer(app_server, page, key=KEY):
    expect = playwright_api.expect
    page.goto(app_server["url"] + "/watchlist")
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    page.locator(f'article.film[data-key="{key}"] .film-open').click()
    page.wait_for_function("document.getElementById('film-details-modal').contains(document.activeElement)")


def test_history_shows_from_one_past_event(app_server, page):
    expect = playwright_api.expect
    store, now = app_server["store"], time.time()
    _open_drawer(app_server, page)
    expect(page.locator("#film-history")).to_be_hidden()  # no event, no history
    page.keyboard.press("Escape")
    store.add_changes("DE", [_change("Netflix", "added")], now - 20 * 86400, profile_id=1)
    _open_drawer(app_server, page)
    expect(page.locator("#film-history summary")).to_have_text("Availability history (1)")
    page.keyboard.press("Escape")
    store.add_changes("DE", [_change("Sky Go", "removed")], now - 2 * 86400, profile_id=1)
    store.add_changes("DE", [_change("MUBI", "added")], now + 5 * 86400, profile_id=1)  # future: never shown
    _open_drawer(app_server, page)
    page.locator("#film-history summary").click()
    rows = page.locator("#film-history li")
    expect(rows).to_have_count(2)
    expect(rows.first).to_contain_text("Gone from Sky Go")
    expect(rows.nth(1)).to_contain_text("New on Netflix")


def test_mark_watched_saves_a_viewing_hides_the_film_with_undo(app_server, page):
    expect = playwright_api.expect
    store = app_server["store"]
    _open_drawer(app_server, page)
    expect(page.locator("#log-letterboxd")).to_be_hidden()
    page.locator(".modal-seen").click()
    form = page.locator("#seen-form")
    expect(form).to_be_visible()
    form.locator('input[name="seen_on"]').fill("2026-11-02")
    form.locator('select[name="rating"]').select_option("4.5")
    form.locator('input[name="note"]').fill("Cinema")
    form.locator("button", has_text="Save viewing").click()
    expect(page.locator(".toast")).to_contain_text("marked as watched")
    expect(page.locator(".seen-viewings li")).to_contain_text("Watched 2 Nov 2026")
    expect(page.locator("#log-letterboxd a")).to_have_attribute("href", re.compile("letterboxd.com"))
    seen = store.list_seen(profile_id=1)
    assert [(s["tmdb_id"], s["seen_on"], s["rating"], s["note"]) for s in seen] == [
        (949, "2026-11-02", 4.5, "Cinema")
    ]
    page.keyboard.press("Escape")
    expect(page.locator(f'article.film[data-key="{KEY}"]')).to_have_count(0)
    page.locator(".toast button", has_text="Undo").click()
    expect(page.locator(f'article.film[data-key="{KEY}"]')).to_have_count(1)
    assert store.list_seen(profile_id=1) == []


def test_the_seen_page_searches_and_removes_viewings(app_server, page):
    expect = playwright_api.expect
    store = app_server["store"]
    for title, day in (("Heat", "2026-11-02"), ("Alien", "2026-10-01")):
        store.add_seen(
            clean_seen({"tmdb_id": 949, "title": title, "seen_on": day}, time.time()), profile_id=1
        )
    page.goto(app_server["url"] + "/seen")
    # One row per film (both viewings share the TMDB id), with all its viewings behind the row.
    expect(page.locator(".seen-row")).to_have_count(1)
    expect(page.locator(".seen-row")).to_contain_text("Watched 2×")
    page.locator("#seen-search").fill("zzz")
    expect(page.locator("#seen-none")).to_be_visible()
    page.locator("#seen-search").fill("")
    page.locator(".seen-row [data-open]").click()
    page.get_by_role("button", name="Remove the viewing of 2 Nov 2026").click()
    expect(page.locator(".seen-row")).not_to_contain_text("Watched 2×")
    expect(page.locator(".seen-group-title")).to_have_text("October 2026")
    assert [entry["title"] for entry in store.list_seen(profile_id=1)] == ["Alien"]


def test_key_w_marks_the_film_in_focus_as_watched_today(app_server, page):
    expect = playwright_api.expect
    _open_drawer(app_server, page)
    page.keyboard.press("w")
    expect(page.locator(".toast")).to_contain_text("marked as watched")
    expect(page.locator(".seen-viewings li")).to_have_count(1)
    assert len(app_server["store"].list_seen(profile_id=1)) == 1


def test_seen_films_come_back_with_their_own_filter_and_a_badge(app_server, page):
    expect = playwright_api.expect
    entry = clean_seen({"tmdb_id": 949, "title": "Heat", "seen_on": "2026-11-02"}, time.time())
    app_server["store"].add_seen(entry, profile_id=1)
    page.goto(app_server["url"] + "/watchlist")
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    expect(page.locator(f'article.film[data-key="{KEY}"]')).to_have_count(0)
    page.locator("#more-filters > summary").click()
    page.locator(".filter-group", has_text="Personal").locator("summary").click()
    page.locator("#show-hidden").check()
    expect(page.locator(f'article.film[data-key="{KEY}"]')).to_have_count(0)  # set aside is not seen
    page.locator("#show-seen").check()
    card = page.locator(f'article.film[data-key="{KEY}"]')
    expect(card.locator(".poster-badge")).to_have_text("Seen")
    assert "seen=1" in page.url
