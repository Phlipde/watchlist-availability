"""Helpers the route modules share: the sorts, the status overview, page responses and logos."""

import re
import time
from pathlib import Path

from flask import abort, g, make_response, render_template, request
from markupsafe import Markup, escape

from watchlist_app import base, costs, i18n, matches, providers, results, scheduler, tmdb, validation
from watchlist_app.scan_service import ScanService
from watchlist_app.settings import AppSettings
from watchlist_app.store import Store

# The sorts of the filter bar, default first; static/js/filtering.js sortFilms implements them.
SORTS = [
    (
        "priority",
        i18n.t("Priority"),
        i18n.t("Best rated"),
        i18n.t("Favorites first, then the Letterboxd rating."),
    ),
    (
        "letterboxd",
        i18n.t("Letterboxd rating"),
        i18n.t("Best rated"),
        i18n.t("Highest average rating on Letterboxd first."),
    ),
    ("rating", i18n.t("TMDB rating"), i18n.t("Best rated"), i18n.t("Highest TMDB score first.")),
    ("popularity", i18n.t("Popularity"), i18n.t("By film"), i18n.t("Most popular on TMDB first.")),
    ("runtime", i18n.t("Shortest first"), i18n.t("By film"), i18n.t("Shortest runtime first.")),
    ("year-desc", i18n.t("Newest first"), i18n.t("By film"), i18n.t("Latest release year first.")),
    ("title", i18n.t("A–Z"), i18n.t("By film"), i18n.t("Alphabetical by title.")),
    (
        "recent",
        i18n.t("Recently added"),
        i18n.t("By availability"),
        i18n.t("Last added to your Letterboxd watchlist first."),
    ),
    (
        "oldest",
        i18n.t("Longest on the list"),
        i18n.t("By availability"),
        i18n.t("First added to your Letterboxd watchlist first."),
    ),
    (
        "new",
        i18n.t("Newly added"),
        i18n.t("By availability"),
        i18n.t("Newest on one of your services first."),
    ),
    (
        "services",
        i18n.t("Most of your services"),
        i18n.t("By availability"),
        i18n.t("Films on more of your ticked services first."),
    ),
    ("random", i18n.t("Random"), i18n.t("Other"), i18n.t("Shuffled; the order stays while you browse.")),
]


def ago_text(seconds: float, lang: str = "en") -> str:
    """ "12 min ago", "3 h ago" or "4 days ago", the same words as ago() in static/js/ui.js."""
    minutes = int(seconds // 60)
    if minutes < 1:
        return i18n.t("just now", lang)
    if minutes < 60:
        return i18n.t("{n} min ago", lang, n=minutes)
    if minutes < 48 * 60:
        return i18n.t("{n} h ago", lang, n=minutes // 60)
    return i18n.t("{n} days ago", lang, n=minutes // 1440)


def sync_status(
    store: Store, country: str, profile_id: int, now: float, lang: str = "en"
) -> tuple[str, str, str]:
    """The header's sync dot, words and the phone's short word, the same as updateSyncLabel in
    static/js/scan-flow.js."""
    created = store.latest_scan_created(country, profile_id=profile_id)
    finished = [job for job in store.list_jobs(5, profile_id=profile_id) if job["status"] != "running"]
    last = next((job for job in finished if job["country"] == country), None)
    if last and last["status"] == "error":
        text = (
            i18n.t("Last scan failed · synced {ago}", lang, ago=ago_text(now - created, lang))
            if created
            else i18n.t("Last scan failed", lang)
        )
        return "error", text, i18n.t("Failed", lang)
    if created is None:
        text = i18n.t("Not synced yet", lang)
        return "stale", text, text
    ago = ago_text(now - created, lang)
    if now - created > 24 * 3600:
        return "stale", i18n.t("Out of date · {ago}", lang, ago=ago), i18n.t("Out of date", lang)
    return "ok", i18n.t("Synced {ago}", lang, ago=ago), i18n.t("Synced", lang)


def scan_problem(message: str, lang: str = "en") -> dict:
    """What a failed scan says in plain words, the same as scanProblem() in static/js/problems.js."""
    text = (message or "").lower()
    if (
        re.search(r"tmdb[^.]*(401|key|api)", text)
        or re.search(r"key[^.]*tmdb", text)
        or "tmdb_api_key" in text
    ):
        words = (
            "TMDB rejects the API key",
            "TMDB does not accept the API key.",
            "Check the key in Settings.",
        )
        link = "/settings#tmdb"
    elif "watchlist*.csv" in text or "add your letterboxd username" in text:
        words = (
            "No watchlist to read",
            "No Letterboxd name is set and no watchlist export was found.",
            "Add your Letterboxd name in Settings.",
        )
        link = "/settings#letterboxd-username"
    elif "letterboxd" in text or "watchlist" in text or "private" in text:
        words = (
            "Couldn't reach Letterboxd",
            "Letterboxd is not responding, or the watchlist is not public.",
            "Try again in a few minutes.",
        )
        link = ""
    elif "tmdb" in text or re.search(r"request failed|timed out|timeout|connection", text):
        words = ("Couldn't reach TMDB", "TMDB is not responding.", "Try again in a few minutes.")
        link = ""
    else:
        words = ("The scan failed", "The scan failed.", "The reason is on the data page.")
        link = "/settings/data"
    short, long, action = (i18n.t(word, lang) for word in words)
    return {"short": short, "text": long, "action": action, "link": link}


def scan_banner(message: str, created: float | None, now: float, lang: str = "en") -> dict:
    """The failed scan's line above the films, the same words as showStateBanner in static/js/scan-flow.js."""
    problem = scan_problem(message, lang)
    ago = ago_text(now - created, lang) if created else ""
    old = f" {i18n.t('Showing the data from the last sync {ago}.', lang, ago=ago)}" if ago else ""
    link = problem["link"]
    link_text = i18n.t("Open settings", lang) if "settings#" in link else i18n.t("Details", lang)
    return {
        "long": f"{problem['text']}{old} {problem['action']}",
        "short": i18n.t("{problem} · synced {ago}", lang, problem=problem["short"], ago=ago)
        if ago
        else problem["short"],
        "link": link,
        "link_text": link_text if link else "",
    }


ERROR_DAYS = 7


def error_groups(jobs: list[dict], now: float, lang: str = "en") -> list[dict]:
    """The last days' failed scans with the same message folded into one row (jobs newest first).

    The raw message can hold a server path: the page shows the plain words and keeps it under Details."""
    groups: dict[tuple, dict] = {}
    for job in jobs:
        failed_run = job["status"] in ("error", "interrupted")
        if job["started_at"] <= now - ERROR_DAYS * 86400 or not (failed_run or job["failed"]):
            continue
        key = (job["status"], job["message"] if failed_run else "")
        group = groups.get(key)
        if group is None:
            groups[key] = {
                "count": 1,
                "ago": ago_text(now - job["started_at"], lang),
                "first_ago": "",
                "status": job["status"],
                "status_text": status_word(job["status"], lang),
                "message": i18n.t(job["message"], lang) if failed_run else "",
                "problem": scan_problem(job["message"], lang) if failed_run else None,
                "failed": job["failed"],
            }
        else:
            group["count"] += 1
            group["first_ago"] = ago_text(now - job["started_at"], lang)
    return list(groups.values())


def _syncs(
    jobs: list[dict], watched_at: float | None, catalog_at: float | None, now: float, lang: str = "en"
) -> list[dict]:
    """Last sync per source with an ok/failed state; only the scan records failures."""
    finished = [job for job in jobs if job["status"] != "running"]
    last = finished[0] if finished else None
    rows = [
        (
            i18n.t("Letterboxd watchlist and TMDB offers (scan)", lang),
            last["started_at"] if last else None,
            last,
        ),
        (i18n.t("Letterboxd watched list", lang), watched_at, None),
        (i18n.t("TMDB service catalog", lang), catalog_at, None),
    ]
    out = []
    for name, at, job in rows:
        failed = bool(job and job["status"] in ("error", "interrupted"))
        tone = "danger" if failed else "ok" if at else "neutral"
        word = (job["status"] if job and failed else "ok") if at else "never"
        ago = ago_text(now - at, lang) if at else ""
        out.append({"name": name, "ago": ago, "tone": tone, "word": status_word(word, lang)})
    return out


def _uncertain_matches(store: Store, now: float) -> list[dict]:
    """The matches to check; reading every film's stored details is slow, so keep the last answer."""
    key = (store.matches_signature(), int(now // 86400))  # the day: the "seen in 60 days" window moves
    if store.matches_cache is None or store.matches_cache[0] != key:
        store.matches_cache = (key, matches.list_matches(store, now=now))
    return store.matches_cache[1]


def to_check_count(store: Store, scan: dict | None) -> int:
    """Matches to check of the films on this list (and those TMDB did not find); toCheckCount in JS.

    The matches cover every profile's watchlist: only the admin sees them (web/auth.py)."""
    if not is_admin():
        return 0
    keys = {film.get("key") for film in [*scan["results"], *scan["unavailable"]]} if scan else set()
    rows = _uncertain_matches(store, time.time())
    return sum(1 for row in rows if row.get("tmdb_id") is None or str(row["tmdb_id"]) in keys)


def status_overview(store: Store, settings: AppSettings, service: ScanService) -> dict:
    """What the status page shows: recent scan runs, the schedule and the size of the data.

    `settings` is bound to the profile shown (common.active_settings)."""
    pid = settings.profile_id
    now = time.time()
    lang = request_language()
    all_jobs = store.list_jobs(limit=200, profile_id=pid)
    # The matches cover every profile's watchlist: only the admin sees them (web/auth.py).
    uncertain = _uncertain_matches(store, now) if is_admin() else []
    jobs = []
    for job in all_jobs[:20]:
        end = job["finished_at"] or job["heartbeat_at"] or job["started_at"]
        jobs.append(
            {
                "id": job["id"],
                "status": job["status"],
                "status_text": status_word(job["status"], lang),
                "trigger": job["trigger"],
                "country": job["country"],
                "source_name": job["source_name"],
                "message": i18n.t(job["message"], lang),  # stored in English; fixed messages have entries
                "started_at": job["started_at"],
                "duration_seconds": round(end - job["started_at"], 1),
                "completed": job["completed"],
                "total": job["total"],
                "available": job["available"],
                "unavailable": job["unavailable"],
                "failed": job["failed"],
                "tmdb_requests": job["tmdb_requests"],
                "reused": job["reused"],
            }
        )
    latest = store.latest_scan(settings.country, profile_id=pid)
    database = Path(store.path) if store.path != ":memory:" else None
    catalog = store.provider_catalog(settings.country)
    return {
        "uncertain_matches": len(uncertain),
        "unmatched": [item for item in uncertain if item["reason"] == "not_found"],
        "syncs": _syncs(
            all_jobs,
            store.watched_fetched_at(profile_id=pid),
            max((item["fetched_at"] for item in catalog), default=None),
            now,
            lang,
        ),
        "errors": error_groups(all_jobs, now, lang),
        "base": base.base_counts(latest, to_check_count(store, latest)),
        "provider_catalog": {
            "count": len(catalog),
            "fetched_at": max((item["fetched_at"] for item in catalog), default=None),
        },
        "country": settings.country,
        "running": service.is_running(pid),
        "last_scan_at": latest["created"] if latest else None,
        "scan_interval_hours": settings.scan_interval_hours,
        "next_scan_at": scheduler.next_scan_at(store, settings),
        "jobs": jobs,
        "counts": store.counts(),  # shared by all profiles
        "profile_counts": store.profile_counts(profile_id=pid),
        "database_bytes": database.stat().st_size if database and database.exists() else None,
        "tmdb_api_key_set": bool(settings.tmdb_api_key),
        "tmdb_today": tmdb.requests_today(),
        "tmdb_limit": tmdb.daily_limit(),
        "reminders": costs.reminders(
            {country: settings.costs(country) for country in settings.countries_in_use()}
        ),
    }


PROFILE_COOKIE = "wl_profile"  # the profile chosen on this device


def json_body() -> dict:
    """The request's JSON object; no body is {}, a list, string or number is a 400 (not a 500 on `.get`)."""
    body = request.get_json(silent=True)
    if body is None:
        return {}
    if not isinstance(body, dict):
        abort(400)
    return body


def active_profile_id() -> int:
    """The profile of this request, set by routes.choose_profile; only valid inside a request."""
    return g.profile_id


def is_admin() -> bool:
    """False only for a friend in login mode (web/auth.py); without login everyone is the admin."""
    return g.get("admin", True)


def together_partners(store: Store) -> list[dict]:
    """The profiles the request's person may merge with in Together: for the admin (and without login)
    every other profile; for a friend only those that switched on "Show my watchlist in Together"."""
    others = [p for p in store.list_profiles() if p["id"] != active_profile_id()]
    if is_admin():
        return others
    return [p for p in others if store.get_profile_setting("together_visible", profile_id=p["id"]) == "1"]


def active_settings(settings: AppSettings) -> AppSettings:
    """The settings of this request's profile."""
    return settings.for_profile(active_profile_id())


def active_language(settings: AppSettings) -> str:
    """The request's language: the profile's choice, else the browser's Accept-Language, else English."""
    if "language" not in g:
        chosen = active_settings(settings).language if g.get("profile_id") is not None else ""
        g.language = chosen or i18n.pick_language(request.headers.get("Accept-Language"))
    return g.language


def titled(films: list[dict], settings: AppSettings) -> list[dict]:
    """The films under the titles the profile chose (Settings: "Film titles")."""
    if active_settings(settings).film_titles != "local":
        return films
    return results.with_language_titles(films, active_language(settings))


def request_language() -> str:
    """The language `active_language` chose for this request (Accept-Language before one was chosen)."""
    return g.get("language") or i18n.pick_language(request.headers.get("Accept-Language"))


def t(text: str, **values: object) -> str:
    """A text in the request's language (for API errors and notifications); `active_language` sets it."""
    return i18n.t(text, request_language(), **values)


def say(error: Exception) -> str:
    """The message of an exception made with `i18n.t()` in the request's language."""
    return i18n.localize(error, request_language())


def status_word(status: str, lang: str) -> str:
    """A scan job's or sync's state as a word for people; the raw state stays the CSS class and the key."""
    words = {
        "running": i18n.t("running", lang),
        "complete": i18n.t("complete", lang),
        "error": i18n.t("error", lang),
        "interrupted": i18n.t("interrupted", lang),
        "cancelled": i18n.t("cancelled", lang),
        "ok": i18n.t("ok", lang),
        "never": i18n.t("never", lang),
    }
    return words.get(status, status)


def template_t(language: str):
    """`t()` for Jinja: the escaped translation as Markup, so a value may be Markup (a `{% set %}` block)."""

    def translate(text: str, **values: object) -> Markup:
        found = i18n.catalog(language).get(text)
        chosen = found if isinstance(found, str) and found else text
        return Markup(i18n.fill(str(escape(chosen)), {key: escape(value) for key, value in values.items()}))

    return translate


def template_plural(language: str):
    """`plural(n, one=..., other=...)` for Jinja, escaped like template_t."""

    def choose(count: int, **forms: object) -> Markup:
        return Markup(escape(i18n.plural(count, language, **forms)))  # type: ignore[arg-type]

    return choose


def page(template: str, **context):
    response = make_response(render_template(template, **context))
    response.headers["Cache-Control"] = "no-store, max-age=0"
    return response


def provider_logos(store: Store) -> dict[str, str]:
    """Logos of the providers loaded from TMDB: {display name: checked image path}."""
    return {
        providers.display_name(item["name"]): path
        for item in store.provider_catalog()
        if (path := validation.image_path(item["logo_path"]))
    }
