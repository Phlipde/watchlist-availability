"""The advice half of the cost pages: coverage of the watchlist, cancel ranking, recommendations."""

from typing import Any

from .base import service_group
from .i18n import plural, t

WATCH_KINDS = frozenset({"free", "ads", "flatrate"})  # watchable without paying per film
CANCEL_FROM = 0.50  # € a month per film you would lose: from here on cancelling is worth a tip
WEEKS_PER_MONTH = 4.345


def _coverage(films: list[dict], subscriptions: list[str], free: frozenset[str], unavailable: int) -> dict:
    """How much of the watchlist the own services cover: free, subscription, rent only, the rest."""
    # Ownership is by service group: a Netflix subscription covers every Netflix plan (as on the stats page).
    free_own = {service_group(name) for name in subscriptions if name in free}
    paid_own = {service_group(name) for name in subscriptions if name not in free}

    def has(film: dict, groups: set[str]) -> bool:
        return any(
            service_group(name) in groups and WATCH_KINDS & set(kinds)
            for name, kinds in film.get("providers", {}).items()
        )

    counts = {"free": 0, "subscription": 0, "rent": 0, "other": unavailable}
    # "Not on your services" in parts; "subscription" is the stats page's "In a subscription you do not have".
    other = {"subscription": 0, "free": 0, "buy": 0, "none": unavailable}
    for film in films:
        if has(film, free_own):
            counts["free"] += 1
        elif has(film, paid_own):
            counts["subscription"] += 1
        elif not any(WATCH_KINDS & set(kinds) for kinds in film.get("providers", {}).values()):
            counts[
                "rent" if any("rent" in kinds for kinds in film.get("providers", {}).values()) else "other"
            ] += 1
        else:
            counts["other"] += 1  # on services the user does not have
        if not has(film, free_own | paid_own):
            kinds = {kind for kinds in film.get("providers", {}).values() for kind in kinds}
            if kinds & {"free", "ads"}:
                other["free"] += 1
            elif "flatrate" in kinds:
                other["subscription"] += 1
            elif "buy" in kinds and "rent" not in kinds:
                other["buy"] += 1
    total = sum(counts.values())
    covered = counts["free"] + counts["subscription"]
    keys = ("subscription", "free", "rent", "other")
    # The headline is rounded first and the covered segments share exactly it, so bar and headline agree.
    percent, rent, rest = whole_percents([covered, counts["rent"], counts["other"]])
    shares = [*whole_percents([counts["subscription"], counts["free"]], percent), rent, rest]
    return {
        "total": total,
        "covered": covered,
        "percent": percent,
        "other": other,
        "segments": [
            {
                "id": key,
                "films": counts[key],
                "percent": round(100 * counts[key] / total, 1) if total else 0,
                "share": share,
            }
            for key, share in zip(keys, shares, strict=True)
        ],
    }


def whole_percents(counts: list[int], whole: int = 100) -> list[int]:
    """Whole percents that add up to `whole` (largest remainder), so a bar never says 101 %."""
    total = sum(counts)
    if not total:
        return [0] * len(counts)
    exact = [whole * count / total for count in counts]
    shares = [int(value) for value in exact]
    by_remainder = sorted(range(len(counts)), key=lambda index: exact[index] - shares[index], reverse=True)
    for index in by_remainder[: whole - sum(shares)]:
        shares[index] += 1
    return shares


def cancel_ranking(
    services: list[dict], weekly_hours: float | None = None, cancel_from: float = CANCEL_FROM
) -> list[str]:
    """Own paid services worth cancelling, the highest price per film you would lose first (ties by name).

    Worth cancelling: you lose no film, or each film only there costs more than `cancel_from` a month, or at
    your pace (`weekly_hours`) you would watch the films only there within a month. A service without a price
    counts only when it loses nothing; one saved with price 0 is free and never cancelled.
    """

    def worth(item: dict) -> bool:
        if item["price"] == 0:
            return False
        if not item["only_here"]:
            return True
        if item["per_film"] is None:
            return False
        quick = bool(weekly_hours) and item["hours"] / weekly_hours < WEEKS_PER_MONTH
        return item["per_film"] > cancel_from or quick

    def per_film(item: dict) -> float:
        return float("inf") if not item["only_here"] else item["per_film"]

    found = sorted(
        (item for item in services if worth(item)), key=lambda i: (-per_film(i), i["name"].casefold())
    )
    return [item["name"] for item in found]


def cancel_hint(recommendations: list[dict], symbol: str = "€", language: str = "en") -> str | None:
    """Tonight's line for a cancel tip ("54 films only on X · cancelling saves €8.99/month"), else None."""
    card = next((card for card in recommendations if card["type"] == "cancel"), None)
    if card is None:
        return None
    service = card["name"]
    if not card["loses_nothing"]:
        first = plural(
            card["films"],
            language,
            one="{n} film only on {service}",
            other="{n} films only on {service}",
            service=service,
        )
    elif not card.get("elsewhere"):
        first = t("None of your films is on {service}", language, service=service)
    else:
        first = t("All your films on {service} are also on other services", language, service=service)
    price = card.get("own_share", card.get("price"))  # your share, as on the Subscriptions page
    if not price:
        return first
    return f"{first} · {t('cancelling saves {price}/month', language, price=f'{symbol}{price:.2f}')}"


def _recommendations(
    services: list[dict],
    cancel: list[str],
    book: list,
    weekly_hours: float | None = None,
    cancel_from: float = CANCEL_FROM,
) -> list[dict]:
    """At most two cards, each with the numbers behind it: what to cancel and what to book for a month.

    The cancel card names the cheapest other priced service as the comparison ("vs"). When no service is worth
    cancelling but prices are set, a "keep" card says so.
    """
    cards: list[dict[str, Any]] = []
    by_name = {item["name"]: item for item in services}
    priced = sorted(
        (item for item in services if item["per_film"] is not None),
        key=lambda item: (item["per_film"], item["name"].casefold()),
    )
    if cancel and cancel[0] in by_name:
        item = by_name[cancel[0]]
        other = next((o for o in priced if o["name"] != item["name"]), None)
        weeks = item["hours"] / weekly_hours if weekly_hours and item["only_here"] else None
        cards.append(
            {
                "type": "cancel",
                "name": item["name"],
                "films": len(item["only_here"]),
                "hours": item["hours"],
                "price": item["price"],
                "own_share": item["own_share"],  # what cancelling saves: a shared price split
                "per_film": item["per_film"],
                "loses_nothing": not item["only_here"],
                "elsewhere": len(item.get("elsewhere") or []),  # its watchlist films that run elsewhere too
                "based_on": "price" if item["price"] else "count",
                "weeks": round(weeks, 1) if weeks is not None and weeks < WEEKS_PER_MONTH else None,
                "vs": {"name": other["name"], "films": len(other["only_here"]), "per_film": other["per_film"]}
                if other
                else None,
            }
        )
    elif priced:
        cards.append({"type": "keep", "name": "", "cancel_from": cancel_from})
    if book:
        name, gain = book[0]
        cards.append(
            {
                "type": "subscribe",
                "name": name,
                "films": gain[0],
                "hours": round(gain[1] / 60),
                "based_on": "count",
            }
        )
    return cards
