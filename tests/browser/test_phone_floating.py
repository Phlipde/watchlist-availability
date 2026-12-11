"""Browser tests: phone floating buttons form one column, cover nothing (F7, F11); genre rows stay (F12)."""

import pytest

from tests.browser.helpers import open_watchlist

playwright_api = pytest.importorskip("playwright.sync_api")

pytestmark = pytest.mark.browser

PHONE = {"width": 390, "height": 844}
FLOATING = ".to-top:visible, .decide-actions:visible, .phone-filters:visible"
# The bottom of the page's last content, leaving out fixed layers (tab bar, floating buttons, toasts).
LAST_CONTENT_BOTTOM = """() => {
  let bottom = 0;
  const walk = el => {
    if (getComputedStyle(el).position === 'fixed') return;
    const box = el.getBoundingClientRect();
    if (box.height > 0 && box.width > 0 && !el.children.length) bottom = Math.max(bottom, box.bottom);
    [...el.children].forEach(walk);
  };
  walk(document.querySelector('main'));
  return bottom;
}"""
SPACER = (
    "document.querySelector('main')"
    ".prepend(Object.assign(document.createElement('div'), {style: 'height: 3000px'}))"
)


def open_page(app_server, page, path):
    page.set_viewport_size(PHONE)
    if path == "/":
        page.clock.set_fixed_time("2026-11-29T20:00:00")  # Heat fits tonight, so Tonight has a row
        page.goto(app_server["url"])
        playwright_api.expect(page.locator(".film-row h2").first).to_be_visible(timeout=15000)
    elif path == "/watchlist":
        open_watchlist(page, app_server["url"] + path)
    else:
        page.goto(app_server["url"] + path)


@pytest.mark.parametrize(
    ("path", "fab", "name"),
    [("/watchlist", "#tools-toggle", "Filters"), ("/", "#decide-open", "Help me decide")],
)
def test_back_to_top_sits_above_the_folded_floating_button(app_server, page, path, fab, name):
    expect = playwright_api.expect
    page.emulate_media(reduced_motion="reduce")  # no transition: the boxes are final at once
    open_page(app_server, page, path)
    button = page.locator(fab)
    label = button.locator(".fab-label")
    assert label.bounding_box()["width"] > 20  # near the top the label shows
    page.evaluate(SPACER)
    page.evaluate("scrollTo(0, 1500)")
    top = page.get_by_role("button", name="Back to top")
    expect(top).to_be_visible()
    page.wait_for_function(f"document.querySelector('{fab} .fab-label').getBoundingClientRect().width < 1")
    expect(button).to_have_accessible_name(name)  # folded to its icon, the name stays
    top_box, fab_box = top.bounding_box(), button.bounding_box()
    assert 44 <= fab_box["width"] <= 46
    assert top_box["y"] + top_box["height"] <= fab_box["y"]  # above it, no overlap
    assert abs((top_box["x"] + top_box["width"]) - (fab_box["x"] + fab_box["width"])) <= 1  # one right edge
    assert fab_box["x"] + fab_box["width"] > PHONE["width"] - 20  # the column sits bottom right
    page.evaluate("scrollTo(0, 0)")
    page.wait_for_function(f"document.querySelector('{fab} .fab-label').getBoundingClientRect().width > 20")


def test_back_to_top_sits_alone_bottom_right_on_other_pages(app_server, page):
    expect = playwright_api.expect
    open_page(app_server, page, "/seen")
    page.evaluate(SPACER)
    page.evaluate("scrollTo(0, 1500)")
    box = page.get_by_role("button", name="Back to top").bounding_box()
    expect(page.get_by_role("button", name="Back to top")).to_be_visible()
    assert abs(PHONE["width"] - 14 - (box["x"] + box["width"])) <= 1


def test_folding_animates_unless_motion_is_reduced(app_server, page):
    open_page(app_server, page, "/watchlist")
    duration = "getComputedStyle(document.querySelector('#tools-toggle .fab-label')).transitionDuration"
    assert page.evaluate(duration).startswith("0.2s")
    page.emulate_media(reduced_motion="reduce")
    assert set(page.evaluate(duration).split(", ")) == {"0s"}


@pytest.mark.parametrize("path", ["/subscriptions", "/watchlist", "/"])
def test_floating_buttons_leave_the_last_content_clear(app_server, page, path):
    expect = playwright_api.expect
    page.emulate_media(reduced_motion="reduce")
    open_page(app_server, page, path)
    page.evaluate(SPACER)  # in front, so the page's own content stays last
    page.evaluate("scrollTo(0, document.documentElement.scrollHeight)")
    expect(page.get_by_role("button", name="Back to top")).to_be_visible()
    bottom = page.evaluate(LAST_CONTENT_BOTTOM)
    boxes = [page.locator(FLOATING).nth(i).bounding_box() for i in range(page.locator(FLOATING).count())]
    assert len(boxes) == (1 if path == "/subscriptions" else 2)
    for box in boxes:
        assert bottom <= box["y"], (path, bottom, box)
        # and the floating buttons do not cover each other
    for a in boxes:
        for b in boxes:
            if a is not b:
                assert a["y"] + a["height"] <= b["y"] or b["y"] + b["height"] <= a["y"]


def test_ticking_genres_in_the_phone_sheet_moves_no_row(app_server, page):
    expect = playwright_api.expect
    page.emulate_media(reduced_motion="reduce")
    open_page(app_server, page, "/watchlist")
    page.locator("#tools-toggle").click()
    page.locator("#genre-pop > summary").click()
    rows = page.locator("#genre-list .genre-option")
    expect(rows.nth(1)).to_be_visible()
    # The first tick shows the chips and "Reset genres", the second "Any of / All of": no row may jump.
    for index in (0, 1):
        before = rows.nth(index).bounding_box()
        rows.nth(index).locator("input").check()
        expect(page.locator("#genre-reset")).to_be_visible()
        after = rows.nth(index).bounding_box()
        assert abs(after["y"] - before["y"]) <= 1, (index, before, after)
    expect(page.locator("#genre-match")).to_be_visible()
    expect(page.locator("#genre-chosen .chip")).to_have_count(2)


# Each target in view, at every scroll step, is what a tap at its centre hits: no floating button on top (F7).
COVERED = """selector => {
  const hits = [];
  for (const el of document.querySelectorAll(selector)) {
    const box = el.getBoundingClientRect();
    const x = box.left + box.width / 2, y = box.top + box.height / 2;
    if (!box.width || y < 0 || y > innerHeight || x < 0 || x > innerWidth) continue;
    const top = document.elementFromPoint(x, y);
    if (top && top !== el && !el.contains(top) && top.closest('.to-top, .decide-actions, .phone-filters'))
      hits.push([Math.round(x), Math.round(y), top.className]);
  }
  return hits;
}"""
# The fake watchlist has one film on the subscribed service: twelve copies fill both grid columns.
MORE_CARDS = """() => {
  const card = document.querySelector('#results .films article.film');
  for (let n = 0; n < 11; n += 1) card.after(card.cloneNode(true));
}"""


@pytest.mark.parametrize(
    ("path", "target"),
    [
        ("/", "#tonight-rows .film-row-head .film-link"),
        ("/watchlist", "#results .films .poster .favorite"),
        ("/watchlist#compact", "#results .films .poster .favorite"),
        ("/stats", ".bars li .bar-value"),
    ],
)
def test_floating_buttons_cover_no_control_while_scrolling(app_server, browser, path, target):
    expect = playwright_api.expect
    app_server["settings"].update({"subscriptions": ["Netflix", "Arte"]})  # Tonight gets linked rows
    context = browser.new_context(service_workers="block", has_touch=True, is_mobile=True, viewport=PHONE)
    page = context.new_page()
    try:
        page.emulate_media(reduced_motion="reduce")
        if path.endswith("#compact"):
            page.add_init_script("localStorage.setItem('p1:viewMode', 'compact')")
        open_watchlist(page, app_server["url"] + "/watchlist")  # the first scan, which Tonight and Stats need
        if path != "/watchlist#compact":
            page.goto(app_server["url"] + path)
        expect(page.locator(target).first).to_be_attached(timeout=15000)
        if path.startswith("/watchlist"):
            page.evaluate(MORE_CARDS)
        # Room above, so every target passes the floating buttons, with back-to-top shown and without.
        page.evaluate(SPACER.replace("3000px", "1800px"))
        height = page.evaluate("document.documentElement.scrollHeight - innerHeight")
        covered = []
        for y in range(0, height + 20, 20):
            page.evaluate(f"scrollTo(0, {y})")
            covered += page.evaluate(COVERED, target)
        assert covered == [], covered
    finally:
        context.close()
