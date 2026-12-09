"""Browser tests: "Vote with someone" from Tonight, two browsers on the link, then the match."""

import re

import pytest

playwright_api = pytest.importorskip("playwright.sync_api")

pytestmark = pytest.mark.browser


def _answer(page, liked: set[str], keyboard: bool = False) -> None:
    """Answer both cards: yes for the titles in `liked`, no for the rest."""
    expect = playwright_api.expect
    for number in (1, 2):
        expect(page.locator("#vote-progress")).to_have_text(f"{number} / 2")
        title = page.locator(".vote-film-title").inner_text()
        if keyboard:
            page.keyboard.press("ArrowRight" if title in liked else "ArrowLeft")
        else:
            page.locator("#vote-yes" if title in liked else "#vote-no").click()


def test_two_people_vote_on_a_link_and_see_the_film_they_both_liked(app_server, page, browser):
    expect = playwright_api.expect
    app_server["settings"].update({"subscriptions": ["Netflix", "Arte"]})  # Heat and Alien both run
    page.goto(app_server["url"])
    expect(page.locator(".film-row .film-title")).to_have_count(2, timeout=15000)  # the scan has finished
    page.locator("#decide-open").click()
    page.get_by_role("button", name="Vote with someone").click()
    expect(page.locator("#vote-made")).to_be_visible()
    expect(page.locator("#vote-made-text")).to_contain_text("Your vote with 2 films is ready")
    link = page.locator("#vote-link").input_value()
    assert re.search(r"/vote/[A-Za-z0-9_-]{20,}$", link)
    # The maker votes in the same browser (the cookie makes them voter "a").
    page.get_by_role("link", name="Start voting").click()
    expect(page.locator("#vote-share")).to_be_visible()  # the maker is offered the link to send
    _answer(page, {"Heat", "Alien"})
    expect(page.locator("#vote-wait")).to_be_visible()
    expect(page.locator("#vote-wait-text")).to_contain_text("Nobody has answered on your link yet")
    # The other person, in their own browser: no profile, no app, just the two cards.
    other = browser.new_context(service_workers="block", viewport={"width": 390, "height": 800})
    guest = other.new_page()
    errors: list[str] = []
    guest.on("pageerror", lambda error: errors.append(str(error)))
    guest.goto(link)
    expect(guest.locator(".app-header")).to_have_count(0)
    expect(guest.locator("#vote-share")).to_be_hidden()
    _answer(guest, {"Heat"}, keyboard=True)
    expect(guest.locator("#vote-result-title")).to_have_text("You both liked 1 film")
    # Without the app, the guest's main button opens TMDB's "where to watch" page.
    main = guest.get_by_role("link", name=re.compile("Where to watch Heat"))
    expect(main).to_have_attribute("href", re.compile(r"themoviedb\.org/movie/949/watch\?locale=DE"))
    assert not [c for c in other.cookies() if c["name"] == "wl_profile"]
    # The maker's page notices on its own (it asks every few seconds) and opens the film in the app.
    expect(page.locator("#vote-result-title")).to_have_text("You both liked 1 film", timeout=10000)
    expect(page.get_by_role("link", name="Open Heat")).to_have_attribute("href", "/?film=949")
    # A third browser only sees the result.
    third = browser.new_context(service_workers="block").new_page()
    third.goto(link)
    expect(third.locator("#vote-result-title")).to_have_text("You both liked 1 film")
    expect(third.locator("#vote-deck")).to_be_hidden()
    third.context.close()
    other.close()
    assert errors == [], f"JavaScript errors: {errors}"


def test_nobody_matched_and_an_unknown_link(app_server, page, browser):
    expect = playwright_api.expect
    app_server["settings"].update({"subscriptions": ["Netflix", "Arte"]})
    page.goto(app_server["url"])
    expect(page.locator(".film-row .film-title")).to_have_count(2, timeout=15000)  # the scan has finished
    page.locator("#decide-open").click()
    page.get_by_role("button", name="Vote with someone").click()
    expect(page.locator("#vote-link")).to_have_value(re.compile("/vote/"))
    link = page.locator("#vote-link").input_value()
    page.goto(link)
    _answer(page, set())  # the maker says no to both
    guest = browser.new_context(service_workers="block").new_page()
    guest.goto(link)
    _answer(guest, {"Heat", "Alien"})
    expect(guest.locator("#vote-result-title")).to_have_text("Nobody matched")
    expect(guest.locator("#vote-result-hint")).to_contain_text("Ask for a new vote link")
    expect(page.locator("#vote-result-title")).to_have_text("Nobody matched", timeout=10000)
    expect(page.get_by_role("link", name="Start a new vote")).to_have_attribute("href", "/?vote=new")
    guest.context.close()
    # "Start a new vote" makes one at once on Tonight.
    page.get_by_role("link", name="Start a new vote").click()
    expect(page.locator("#vote-made")).to_be_visible(timeout=15000)
    assert "vote=" not in page.url
    page.goto(app_server["url"] + "/vote/" + "x" * 24)
    expect(page.get_by_role("heading", name="This vote has expired")).to_be_visible()
