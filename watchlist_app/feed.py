"""The RSS feed of newly available films and the pick for the home-page tile."""

from datetime import UTC, datetime
from email.utils import format_datetime
from xml.sax.saxutils import escape

from .costs import WATCH_KINDS
from .i18n import t


def build_rss(changes: list[dict], base_url: str, own: set[str], language: str = "en") -> str:
    """RSS 2.0: one item per film that became available, or free, on one of the own services (newest first).

    Losses (gone, no longer free) stay out: they are in the notifications and the Changes tab."""
    items = []
    for change in changes:
        if change["change"] not in ("added", "now_free") or change["provider"] not in own:
            continue
        film = f"{change['title']} ({change['year']})" if change.get("year") else change["title"]
        if change["change"] == "added":
            title = t("{film} is now on {provider}", language, film=film, provider=change["provider"])
        else:
            title = t("{film} is now free on {provider}", language, film=film, provider=change["provider"])
        when = format_datetime(datetime.fromtimestamp(change["created"], UTC))
        guid = f"{change['film_key']}|{change['provider']}|{int(change['created'])}"
        if change["change"] != "added":  # the old guids stay as they were, or readers repeat items
            guid += f"|{change['change']}"
        items.append(
            f"<item><title>{escape(title)}</title><link>{escape(base_url)}/watchlist</link>"
            f'<guid isPermaLink="false">{escape(guid)}</guid><pubDate>{when}</pubDate></item>'
        )
    name = escape(t("Watchlist Availability: new on your services", language))
    about = escape(t("Films from your watchlist that just became watchable on your services.", language))
    return (
        '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel>'
        f"<title>{name}</title><link>{escape(base_url)}/</link><description>{about}</description>"
        + "".join(items)
        + "</channel></rss>"
    )


def pick_of_the_day(films: list[dict], own: list[str], hidden: set[str], today: str) -> dict | None:
    """One film to watch: among the films on the own services that are not watched or snoozed, the same
    one all day (chosen by the date) from the better rated half, so the tip changes daily."""
    candidates = [
        film
        for film in films
        if film.get("key") not in hidden
        and any(WATCH_KINDS & set(film.get("providers", {}).get(name, [])) for name in own)
    ]
    if not candidates:
        return None
    candidates.sort(key=lambda film: (-(film.get("rating") or 0), film.get("title") or ""))
    top = candidates[: max(1, (len(candidates) + 1) // 2)]
    return top[sum(map(ord, today)) % len(top)]
