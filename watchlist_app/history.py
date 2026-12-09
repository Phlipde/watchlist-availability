"""Availability changes between scans: "new on ...", "no longer on ...", "no longer free on ..."."""

# "Recently gone" looks back 30 days; "new on" badges use the last 14 (static/js/events.js).
CHANGE_WINDOW_SECONDS = 30 * 24 * 60 * 60
FREE_KINDS = frozenset({"free", "ads"})


def _provider_index(scan: dict) -> dict[str, set[str]]:
    """Providers per film of a stored scan, by film key."""
    return {
        film["key"]: set(film.get("providers") or {})
        for film in [*scan.get("results", []), *scan.get("unavailable", [])]
    }


def _kinds(film: dict) -> dict[str, set[str]]:
    """Offer types per provider; providers without types (old scans store a plain list) are left out."""
    providers = film.get("providers")
    if not isinstance(providers, dict):
        return {}
    return {name: set(kinds) for name, kinds in providers.items() if isinstance(kinds, list) and kinds}


def _kinds_index(scan: dict) -> dict[str, dict[str, set[str]]]:
    return {film["key"]: _kinds(film) for film in [*scan.get("results", []), *scan.get("unavailable", [])]}


def diff_scans(
    previous: dict | None,
    results: list[dict],
    unavailable: list[dict],
    older: dict | None = None,
) -> list[dict]:
    """Compare a new scan with the previous one of the same watchlist.

    Only films present in both scans count, so a film that was just added to or
    removed from the watchlist does not show up as a change.

    Two-scan rule against TMDB hiccups: "removed" needs two scans in a row without the
    provider (it was in `older`, the scan before `previous`), and a provider that only
    dropped out of `previous` and is back now is not "added". Without `older` (only one
    earlier scan) nothing is reported as removed yet.

    "now_paid" / "now_free": a provider in all scans whose offer turned from free/ads to only
    paid ones (flatrate, rent, buy) or back, by the same two-scan rule. Scans without offer
    types never give these.
    """
    if not previous:
        return []
    before = _provider_index(previous)
    earlier = _provider_index(older) if older else {}
    kinds_before = _kinds_index(previous)
    kinds_earlier = _kinds_index(older) if older else {}
    changes = []
    for film in [*results, *unavailable]:
        key = film["key"]
        old = before.get(key)
        if old is None:
            continue
        new = set(film.get("providers") or {})
        oldest = earlier.get(key, old)
        added = new - old - oldest if older else new - old
        removed = (oldest - old) - new if older else set()
        now_paid, now_free = set(), set()
        if older:
            kinds, kinds_old = _kinds(film), kinds_before.get(key, {})
            kinds_oldest = kinds_earlier.get(key, {})
            for provider in kinds.keys() & kinds_old.keys():
                free_now, free_old = (
                    bool(FREE_KINDS & kinds[provider]),
                    bool(FREE_KINDS & kinds_old[provider]),
                )
                free_oldest = bool(FREE_KINDS & kinds_oldest.get(provider, set()))
                if free_oldest and not free_old and not free_now:
                    now_paid.add(provider)
                elif free_now and not free_old and not free_oldest:
                    now_free.add(provider)
        for change, providers in (
            ("added", added),
            ("removed", removed),
            ("now_paid", now_paid),
            ("now_free", now_free),
        ):
            for provider in sorted(providers):
                changes.append(
                    {
                        "film_key": key,
                        "title": film.get("title"),
                        "year": film.get("year"),
                        "provider": provider,
                        "change": change,
                    }
                )
    return changes


def apply_changes(films: list[dict], changes: list[dict]) -> list[dict]:
    """Return copies of the films with `provider_changes` = {"added": [...], "removed": [...]}.

    `changes` must be ordered newest first; per film and provider the newest change
    wins, and a change that no longer matches the current offers is dropped.
    """
    latest: dict[str, dict[str, dict]] = {}
    for change in changes:
        if change["change"] not in ("added", "removed"):  # offer type changes are no badge
            continue
        latest.setdefault(change["film_key"], {}).setdefault(change["provider"], change)
    annotated = []
    for film in films:
        film_changes = latest.get(film["key"], {})
        current = set(film.get("providers") or {})
        added = sorted(
            provider
            for provider, change in film_changes.items()
            if change["change"] == "added" and provider in current
        )
        removed = sorted(
            provider
            for provider, change in film_changes.items()
            if change["change"] == "removed" and provider not in current
        )
        copy = {key: value for key, value in film.items() if key != "provider_changes"}
        if added or removed:
            copy["provider_changes"] = {
                "added": added,
                "removed": removed,
                "since": max(film_changes[provider]["created"] for provider in [*added, *removed]),
            }
        annotated.append(copy)
    return annotated
