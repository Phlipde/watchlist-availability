"""Browser tests: the poster as a blurred surface (drawer head, Tonight, "Help me decide")
and the quiet secondary buttons."""

import pytest

from tests.browser import conftest
from tests.browser.helpers import open_watchlist

playwright_api = pytest.importorskip("playwright.sync_api")

pytestmark = pytest.mark.browser

POSTER = (
    '<svg xmlns="http://www.w3.org/2000/svg" width="342" height="513">'
    '<rect width="342" height="513" fill="#c23"/></svg>'
)

# Visible buttons that are not the one Primary nor a selected toggle must have no visible border.
OUTLINED = """sel => [...document.querySelectorAll(sel)]
  .filter(el => el.offsetParent && !el.classList.contains('btn-accent'))
  .filter(el => el.getAttribute('aria-pressed') !== 'true')
  .filter(el => {
    const style = getComputedStyle(el);
    const parts = style.borderTopColor.match(/[\\d.]+/g);
    const alpha = parts.length > 3 ? Number(parts[3]) : 1;
    return parseFloat(style.borderTopWidth) > 0 && alpha > 0;
  }).map(el => el.textContent.trim())"""

LAYER = "el => ['position', 'zIndex', 'pointerEvents'].map(name => getComputedStyle(el)[name])"

# The drawer's scroll height with and without the layer: it must not add height.
HEIGHTS = """el => {
  const before = el.scrollHeight;
  const glow = el.querySelector('.poster-glow');
  glow.remove();
  const after = el.scrollHeight;
  el.prepend(glow);
  return [before, after];
}"""


@pytest.fixture
def with_poster(page, monkeypatch):
    # Heat gets a poster; the image never leaves the computer.
    monkeypatch.setitem(conftest.BUNDLES[949], "poster_path", "/heat.svg")
    page.route("**/image.tmdb.org/**", lambda route: route.fulfill(body=POSTER, content_type="image/svg+xml"))
    return page


def _open(page, key):
    page.locator(f'article.film[data-key="{key}"] .film-open').click()
    page.wait_for_function("document.getElementById('film-details-modal').contains(document.activeElement)")


def test_drawer_head_has_the_poster_behind_it_and_no_outlined_buttons(app_server, with_poster):
    page = with_poster
    open_watchlist(page, app_server["url"] + "/watchlist")
    _open(page, 949)
    content = page.locator("#film-details-content")
    glow = content.locator(":scope > .poster-glow")
    playwright_api.expect(glow).to_have_count(1)
    playwright_api.expect(glow).to_have_attribute("aria-hidden", "true")
    # The same image as the small poster, behind the content, not in the flow.
    assert glow.locator("img").get_attribute("src") == page.locator(".film-hero-poster").get_attribute("src")
    assert glow.evaluate(LAYER) == ["absolute", "-1", "none"]
    assert content.evaluate("el => getComputedStyle(el).isolation") == "isolate"
    before, after = content.evaluate(HEIGHTS)
    assert before == after
    assert (
        page.evaluate(OUTLINED, "#film-details-content .btn, #film-details-content .hero-play-inline") == []
    )


def test_drawer_without_a_poster_has_no_layer(app_server, page):
    open_watchlist(page, app_server["url"] + "/watchlist")
    _open(page, 949)  # the fixture's films have no poster
    playwright_api.expect(page.locator("#film-details-content .film-hero-title")).to_have_text("Heat")
    playwright_api.expect(page.locator("#film-details-content .poster-glow")).to_have_count(0)


def test_tonight_and_decide_show_the_first_poster_behind_them(app_server, with_poster):
    page = with_poster
    expect = playwright_api.expect
    page.clock.set_fixed_time("2026-11-29T20:00:00")
    page.goto(app_server["url"])
    expect(page.locator(".film-row h2").first).to_have_text("Top picks for tonight 1", timeout=15000)
    glow = page.locator("#tonight-glow")
    expect(glow).to_have_attribute("aria-hidden", "true")
    assert glow.evaluate("el => !el.hidden && getComputedStyle(el).zIndex") == "-1"
    # The same src, srcset and sizes as the first card: the browser picks the same file.
    card = page.locator("#tonight-rows .film img").first
    for name in ("src", "srcset", "sizes"):
        assert glow.locator("img").get_attribute(name) == card.get_attribute(name)
    assert page.evaluate(OUTLINED, "#tonight-page > :not(dialog) .btn") == []
    page.get_by_role("button", name="Help me decide").click()
    assert page.evaluate(OUTLINED, "#decide-dialog .btn") == []
    page.locator("#decide-dialog").get_by_role("button", name="Show 3 films").click()
    expect(page.locator("#decide-films .decide-film")).to_have_count(1)
    decide = page.locator("#decide-glow")
    expect(decide).to_have_attribute("aria-hidden", "true")
    thumb = page.locator("#decide-films .search-thumb").get_attribute("src")
    assert decide.locator("img").get_attribute("src") == thumb
    assert page.evaluate(OUTLINED, "#decide-dialog .btn") == []


def test_tonight_without_a_poster_has_no_layer(app_server, page):
    page.clock.set_fixed_time("2026-11-29T20:00:00")
    page.goto(app_server["url"])
    expect = playwright_api.expect
    expect(page.locator(".film-row h2").first).to_have_text("Top picks for tonight 1", timeout=15000)
    expect(page.locator("#tonight-glow")).to_be_hidden()
    assert page.locator("#tonight-glow img").count() == 0
