"""Trends over months for the Stats page, from the daily service history (one row a day, kept a year).

Saved scans are no source here: only the newest 30 per country are kept. So each scan also writes one
extra history row, WATCHLIST_ROW, with the watchlist size and the films on the own services.
"""

import datetime

from .base import base_counts, service_group
from .costs import WATCH_KINDS
from .i18n import month_label

# shortcut: a sentinel "service" in service_history instead of a new table (no migration); a real
# provider never has this name, and readers of the history look services up by name.
WATCHLIST_ROW = "__watchlist__"


def coverage_counts(
    results: list[dict], unavailable: list[dict], subscriptions: list[str]
) -> tuple[int, int]:
    """(watchlist, films on own services): the numbers of the stats tile "films on your services"."""
    own = {service_group(name) for name in subscriptions}
    covered = sum(
        1
        for film in results
        if any(
            service_group(service) in own and WATCH_KINDS & set(kinds)
            for service, kinds in (film.get("providers") or {}).items()
        )
    )
    return base_counts({"results": results, "unavailable": unavailable})["watchlist"], covered


def _label(month: str, language: str = "en") -> str:
    return month_label(datetime.date(int(month[:4]), int(month[5:7]), 1), language)


def _by_month(rows: list[dict]) -> dict[str, dict]:
    """The last row of each month (rows come oldest first), months in order."""
    months: dict[str, dict] = {}
    for row in rows:
        months[row["day"][:7]] = row
    return months


def monthly_trends(
    history: dict[str, list[dict]], seen: list[dict], subscriptions: list[str], language: str = "en"
) -> dict:
    """history: store.service_history; seen: store.list_seen rows; subscriptions: the own services now.

    Each trend holds a list of months; fewer than two months means "not enough data yet".
    """
    watchlist = _by_month(history.get(WATCHLIST_ROW, []))
    coverage = [
        {
            "label": _label(month, language),
            "films": row["films"],
            "covered": row["only_here"],
            "percent": round(row["only_here"] / row["films"] * 100) if row["films"] else 0,
        }
        for month, row in watchlist.items()
    ]
    seen_by_month: dict[str, int] = {}
    for entry in seen:
        month = (entry.get("seen_on") or "")[:7]
        seen_by_month[month] = seen_by_month.get(month, 0) + 1
    months = list(watchlist)
    growth = [
        {
            "label": _label(month, language),
            "added": watchlist[month]["films"] - watchlist[before]["films"],
            "seen": seen_by_month.get(month, 0),
        }
        for before, month in zip(months, months[1:], strict=False)
    ]
    exclusives = []
    for name in subscriptions:  # only services you have now, so each link makes sense
        rows = _by_month(history.get(name, []))
        if len(rows) >= 2:
            exclusives.append(
                {
                    "service": name,
                    "months": [(_label(month, language), row["only_here"]) for month, row in rows.items()],
                    "now": list(rows.values())[-1]["only_here"],
                    "peak": max(row["only_here"] for row in rows.values()),
                }
            )
    exclusives.sort(key=lambda item: -item["now"])
    return {
        "coverage": coverage if len(coverage) >= 2 else [],
        "growth": growth,
        "busiest": max((max(abs(item["added"]), item["seen"]) for item in growth), default=0),
        "exclusives": exclusives,
        "months_recorded": len(coverage),
    }
