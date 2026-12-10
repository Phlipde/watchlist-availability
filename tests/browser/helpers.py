"""Helpers for the browser tests."""

import time


def wait_until(condition, timeout=10.0):
    end = time.time() + timeout
    while time.time() < end:
        if condition():
            return True
        time.sleep(0.05)
    return False


def open_watchlist(page, url: str) -> None:
    """Open a watchlist page and wait until the first scan is done and its redraw has settled.

    Typing or clicking during that redraw is lost (flaky tests), so every test starts from here.
    """
    from playwright.sync_api import expect

    page.goto(url)
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    page.wait_for_load_state("networkidle")


def tick_all_services(page) -> None:
    """Tick every service in the services menu, group by group, as a person would."""
    from playwright.sync_api import expect

    # A scan that ends later puts the saved services back; wait for it ("Complete" also for a saved result).
    expect(page.locator("#progress-count")).to_have_text("Complete", timeout=15000)
    page.locator("#services-button").click()
    # "Tick all" ticks the rows in view (the own groups, not "All others"); "Apply" makes it the selection.
    expect(page.locator("#tick-providers")).to_be_visible()
    page.locator("#tick-providers").click()
    page.locator("#services-apply").click()


def clear_services(page) -> None:
    page.locator("#services-button").click()
    page.locator("#clear-providers").click()
    page.locator("#services-apply").click()


def visible_titles(page) -> list[str]:
    # text_content: cards outside the window skip rendering (content-visibility), so innerText can be empty.
    titles = page.locator("article.film:visible .film-title").all_text_contents()
    return sorted(title.strip() for title in titles)


def free_tagged(page) -> list[str]:
    return sorted(
        page.locator("label:has(.free-tag)").evaluate_all(
            "labels => labels.map(l => l.dataset.providerLabel)"
        )
    )


def switch_by_hint(page, code: str) -> None:
    """Act as a visitor Cloudflare places in `code`: reload, then press "Switch" in the location hint."""
    from playwright.sync_api import expect

    page.set_extra_http_headers({"Cf-Ipcountry": code})
    page.reload()
    page.get_by_role("button", name=f"Switch to {code}").click()
    expect(page.locator("#country-hint")).to_be_hidden()


def pick_country(page, search: str, picker: str = "settings") -> None:
    """Choose a country with the keyboard: open the picker, type, arrow down to the first hit, Enter."""
    from playwright.sync_api import expect

    page.locator(f"#{picker}-country-pop > summary").click()
    # Opening clears the search field and focuses it; typing before that would be wiped.
    expect(page.locator(f"#{picker}-country-search")).to_be_focused()
    page.locator(f"#{picker}-country-search").fill(search)
    page.keyboard.press("ArrowDown")
    page.keyboard.press("Enter")
