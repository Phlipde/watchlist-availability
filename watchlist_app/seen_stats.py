"""Numbers for the films seen, for the Stats page: totals, the last twelve months, most seen directors."""

import datetime
from collections import Counter


def seen_stats(entries: list[dict], details: dict[int, dict], today: datetime.date) -> dict:
    """entries: store.list_seen rows; details: stored TMDB details by id (runtime and director fill gaps)."""
    rated = [entry["rating"] for entry in entries if entry["rating"]]
    minutes = sum(
        entry["runtime"] or details.get(entry["tmdb_id"], {}).get("runtime") or 0 for entry in entries
    )
    by_month = Counter((entry["seen_on"] or "")[:7] for entry in entries)
    months = []
    for back in range(11, -1, -1):
        year, month = divmod(today.year * 12 + today.month - 1 - back, 12)
        first = datetime.date(year, month + 1, 1)
        months.append((f"{first:%b %Y}", by_month[f"{first:%Y-%m}"], f"{first:%Y-%m}"))
    directors = Counter(
        details[film]["director"]
        for film in {entry["tmdb_id"] for entry in entries}
        if details.get(film, {}).get("director")
    )
    return {
        "viewings": len(entries),
        "films": len({entry["tmdb_id"] for entry in entries}),
        "hours": round(minutes / 60),
        "stars": round(sum(rated) / len(rated), 1) if rated else None,
        "months": months,
        "busiest": max((count for _, count, _ in months), default=0),
        "directors": [(name, count) for name, count in directors.most_common(8) if count > 1],
    }
