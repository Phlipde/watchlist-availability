"""The films seen: numbers for the Stats page (totals, the last twelve months, most seen directors) and the
data of the Seen page (seen_archive)."""

import datetime
from collections import Counter

from .i18n import month_label


def seen_stats(
    entries: list[dict], details: dict[int, dict], today: datetime.date, language: str = "en"
) -> dict:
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
        months.append((month_label(first, language), by_month[f"{first:%Y-%m}"], f"{first:%Y-%m}"))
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


# What a viewing carries to the Seen page; the source lets an undo store it back unchanged.
_VIEWING_FIELDS = (
    "id",
    "tmdb_id",
    "title",
    "year",
    "poster_path",
    "runtime",
    "seen_on",
    "rating",
    "note",
    "added_at",
    "source",
)
_CAST_SHOWN = 10  # the search on /seen looks through these


def _release_year(details: dict) -> int | None:
    day = details.get("release_date") or ""
    return int(day[:4]) if len(day) >= 4 and day[:4].isdigit() else None


def seen_archive(entries: list[dict], details: dict[int, dict], on_watchlist: set[int]) -> dict:
    """The Seen page's data: every viewing, plus per film what the stored TMDB details know (genres, director,
    cast, runtime, release year) and whether it is on the watchlist (its details drawer opens there).
    Films a cleanup removed from `films` get empty details; nothing is made up."""
    films = {}
    for tmdb_id in sorted({entry["tmdb_id"] for entry in entries}):
        known = details.get(tmdb_id, {})
        films[str(tmdb_id)] = {
            "genres": [genre for genre in known.get("genres") or [] if isinstance(genre, str)],
            "director": known.get("director") or "",
            "cast": [name for name in known.get("cast") or [] if isinstance(name, str)][:_CAST_SHOWN],
            "runtime": known.get("runtime") or None,
            "release_year": _release_year(known),
            "on_watchlist": tmdb_id in on_watchlist,
        }
    return {
        "viewings": [{field: entry.get(field) for field in _VIEWING_FIELDS} for entry in entries],
        "films": films,
    }
