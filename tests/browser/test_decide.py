"""Browser tests: Tonight's "Top picks" row and "Help me decide"."""

import pytest

playwright_api = pytest.importorskip("playwright.sync_api")

pytestmark = pytest.mark.browser


def _tonight_at_eight(app_server, page):
    page.clock.set_fixed_time("2026-11-29T20:00:00")  # local time; Heat (120 min, TMDB 8.0) ends at 22:00
    page.goto(app_server["url"])
    playwright_api.expect(page.locator(".film-row h2").first).to_have_text(
        "Top picks for tonight 1", timeout=15000
    )


def test_top_picks_come_first_and_no_film_shows_twice(app_server, page):
    _tonight_at_eight(app_server, page)
    # Heat is not repeated under "On Netflix".
    playwright_api.expect(page.locator(".film-row")).to_have_count(1)
    # One chip on the page; the other quick filters are answers in "Help me decide".
    playwright_api.expect(page.locator(".tonight-chips .quick-chip")).to_have_text(["Fits tonight"])


def test_help_me_decide_asks_four_questions_and_opens_a_film(app_server, page):
    expect = playwright_api.expect
    _tonight_at_eight(app_server, page)
    opener = page.get_by_role("button", name="Help me decide")
    opener.click()
    dialog = page.locator("#decide-dialog")
    expect(dialog).to_be_visible()
    expect(dialog.locator("fieldset legend")).to_have_text(
        ["How much time do you have?", "What mood?", "Where?", "Anything else?"]
    )
    for answer in ("Under 2 h", "Free only", "Highly rated", "New this week", "Feel-good"):
        expect(dialog.get_by_text(answer, exact=True)).to_be_visible()
    dialog.get_by_text("Ends before 23:30").click()
    dialog.get_by_role("button", name="Show 3 films").click()
    expect(page.locator("#decide-count")).to_have_text("The one film that fits your answers:")
    expect(page.locator("#decide-films .decide-film")).to_have_text(
        ["Heat (1995)Highly rated · 2h 0m · on Netflix"]
    )
    expect(page.locator("#decide-again")).to_be_hidden()  # nothing else to roll
    # A mood Heat lacks leaves nothing, and says how to get films back; so does "New this week".
    page.get_by_role("button", name="Change answers").click()
    dialog.get_by_text("Light", exact=True).click()
    dialog.get_by_role("button", name="Show 3 films").click()
    expect(page.locator("#decide-count")).to_contain_text("No film fits these answers")
    page.get_by_role("button", name="Change answers").click()
    dialog.get_by_text("Any", exact=True).click()
    dialog.get_by_text("New this week", exact=True).click()
    dialog.get_by_role("button", name="Show 3 films").click()
    expect(page.locator("#decide-count")).to_contain_text("No film fits these answers")
    page.get_by_role("button", name="Change answers").click()
    dialog.get_by_text("New this week", exact=True).click()  # ticked off again
    # Escape closes and the focus goes back to the button.
    page.keyboard.press("Escape")
    expect(dialog).to_be_hidden()
    expect(opener).to_be_focused()
    # Picking a film closes the dialog and opens its details.
    opener.click()
    dialog.get_by_text("Any", exact=True).click()
    dialog.get_by_role("button", name="Show 3 films").click()
    page.locator("#decide-films .decide-film").first.click()
    expect(dialog).to_be_hidden()
    expect(page.locator("#film-details-title")).to_have_text("Heat")


def test_on_a_phone_the_one_button_sits_above_the_tab_bar(app_server, page):
    page.set_viewport_size({"width": 375, "height": 812})
    _tonight_at_eight(app_server, page)
    bar = page.locator(".decide-actions").bounding_box()
    nav = page.locator(".page-nav").bounding_box()
    assert bar["y"] > 812 / 2  # in the thumb zone, not at the top
    assert 0 <= nav["y"] - (bar["y"] + bar["height"]) <= 20  # right above the tab bar, not under it
    assert bar["x"] > 375 / 2  # on the right, a round button, not a full-width bar
    assert page.locator("#pick-for-me").is_hidden()  # one button: "Just pick one" lives in the dialog
