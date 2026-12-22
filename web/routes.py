"""Flask route registration for the web application."""

import gzip
import hashlib
import os
import time  # noqa: F401  (tests patch time, tmdb, matches, requests and notifications through here)
from urllib.parse import urlsplit

import requests  # noqa: F401
from flask import Flask, g, jsonify, request

from watchlist_app import config, costs, i18n, matches, notifications, tmdb  # noqa: F401
from watchlist_app.scan_service import ScanService
from watchlist_app.settings import AppSettings
from watchlist_app.store import Store
from watchlist_app.store_schema import LAST_SEEN_SETTING
from web import api_data, api_scan, api_search, api_vote, auth, feeds, pages
from web.common import (  # noqa: F401
    PROFILE_COOKIE,
    SORTS,
    active_language,
    active_settings,
    ago_text,
    page,
    say,
    status_overview,
    sync_status,
    t,
    template_plural,
    template_t,
    together_partners,
)

MAX_UPLOAD_BYTES = 50 * 1024 * 1024

WRITE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


def _trusted_hosts() -> set[str]:
    """Extra host names the app is reached under, e.g. behind a reverse proxy (comma-separated)."""
    return {
        host.strip().lower() for host in os.getenv("WATCHLIST_TRUSTED_HOSTS", "").split(",") if host.strip()
    }


def is_cross_site_write(method: str, headers, host: str) -> bool:
    """True for a changing request that another web site made the browser send.

    Without this, any page the user visits could post to the app in the home
    network (for example a prepared backup). Browsers mark the origin of a
    request; requests without these headers (command line, curl, Home Assistant)
    are allowed.
    """
    if method not in WRITE_METHODS:
        return False
    fetch_site = headers.get("Sec-Fetch-Site")
    if fetch_site is not None:
        return fetch_site not in {"same-origin", "none"}
    origin = headers.get("Origin")
    if not origin:
        return False
    origin_host = urlsplit(origin).netloc.lower()
    allowed = {host.lower(), *_trusted_hosts()}
    forwarded = headers.get("X-Forwarded-Host")
    if forwarded:
        allowed.update(part.strip().lower() for part in forwarded.split(","))
    return origin_host not in allowed


EMAIL_HEADER = "Cf-Access-Authenticated-User-Email"


def profile_for_request(profiles: list[dict], email: str | None = None) -> int:
    """The profile this request is for: ?profile=<id> (GET only), the wl_profile cookie, the e-mail
    (the verified one in login mode, else the Cloudflare Access header), else profile 1 (the lowest id
    when 1 is gone). Unknown values fall to the next step."""
    ids = {profile["id"] for profile in profiles}
    query = request.args.get("profile") if request.method == "GET" else None
    for raw in (query, request.cookies.get(PROFILE_COOKIE)):
        try:
            if int(raw or "") in ids:
                return int(raw or "")
        except ValueError:
            pass
    if email is None:
        email = request.headers.get(EMAIL_HEADER, "").strip().lower()
    for profile in profiles:  # ordered by id: the lowest wins when two share an address
        if email and (profile["email"] or "").lower() == email:
            return profile["id"]
    return 1 if 1 in ids else min(ids)


# Scripts and styles from /static: packed like JSON and HTML, cached a year when the address has a version.
_STATIC_TYPES = {"text/javascript", "application/javascript", "text/css"}
_packed: dict[tuple[str, str], bytes] = {}  # (path, ETag) -> gzip body: the files only change with a deploy
_versions: dict[tuple[str, int], str] = {}  # (file, mtime) -> short content hash


def static_version(folder: str, filename: str) -> str:
    """A short hash of the file content: a new address whenever the file changes, so it can be cached long."""
    path = os.path.join(folder, filename)
    try:
        key = (path, os.stat(path).st_mtime_ns)
    except OSError:
        return ""
    if key not in _versions:
        with open(path, "rb") as file:
            _versions[key] = hashlib.sha256(file.read()).hexdigest()[:10]
    return _versions[key]


def register_routes(app: Flask, *, store: Store, settings: AppSettings, service: ScanService) -> None:
    app.config["MAX_CONTENT_LENGTH"] = MAX_UPLOAD_BYTES

    @app.url_defaults
    def version_static(endpoint, values):
        # Every url_for("static", ...) gets ?v=<content hash> instead of a hand-written v=: nothing to bump.
        # Our own modules stay without it: they import each other by bare name, and a preload or script tag
        # with ?v= would be a second address for the same module (fetched twice).
        filename = values.get("filename") or ""
        own_module = filename.endswith(".js") and not filename.endswith(".min.js")
        if endpoint == "static" and filename and app.static_folder and not own_module:
            values["v"] = static_version(app.static_folder, filename) or values.get("v")

    @app.after_request
    def keep_static(response):
        # A versioned address never changes its content; modules imported without ?v= keep asking (no-cache).
        if (
            request.path.startswith("/static/")
            and request.args.get("v")
            and response.status_code in {200, 304}
        ):
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        elif request.path.startswith("/static/flags/"):  # flags never change: a month
            response.headers["Cache-Control"] = "public, max-age=2592000"
        return response

    @app.after_request
    def compress(response):
        # The film list is close to 1 MB of JSON and is fetched on every page; gzip makes it about a tenth.
        # Scripts and styles too (tabler.min.css alone is 1 MB); those are packed once per file version.
        static = response.mimetype in _STATIC_TYPES and request.path.startswith("/static/")
        if (
            response.status_code != 200
            or (response.is_streamed and not static)  # a sent file counts as streamed
            or (response.direct_passthrough and not static)
            or "Content-Encoding" in response.headers
            or (response.mimetype not in {"application/json", "text/html"} and not static)
            or "gzip" not in request.headers.get("Accept-Encoding", "")
            or request.range is not None
        ):
            return response
        response.direct_passthrough = False  # read the file so it can be packed
        key = (request.path, response.get_etag()[0] or "")
        if static and key in _packed:
            packed = _packed[key]
        else:
            data = response.get_data()
            if len(data) < 2048:
                return response
            packed = gzip.compress(data, compresslevel=5)
            if static:
                _packed[key] = packed
        response.set_data(packed)
        response.headers["Content-Encoding"] = "gzip"
        response.vary.add("Accept-Encoding")
        return response

    @app.errorhandler(413)
    def upload_too_large(error):
        return jsonify({"error": t("The file is too large.")}), 413

    @app.errorhandler(400)
    def bad_request(error):
        if request.path.startswith("/api/"):
            return jsonify({"error": t("Send the data as a JSON object.")}), 400
        return error

    @app.errorhandler(404)
    def not_found(error):
        """A page in the app's own look with the header; the API keeps answering in JSON."""
        if request.path.startswith("/api/"):
            return jsonify({"error": t("Not found.")}), 404
        return page("not-found.html", path=request.path), 404

    @app.before_request
    def reject_cross_site_writes():
        if is_cross_site_write(request.method, request.headers, request.host):
            return jsonify({"error": t("Requests from other web sites are not allowed.")}), 403
        return None

    def deny(status: int, message: str):
        # Not page(): its header needs a profile, which a refused request does not have.
        if request.path.startswith("/api/"):
            return jsonify({"error": message}), status
        return message, status, {"Content-Type": "text/plain; charset=utf-8"}

    seen_written: dict[int, float] = {}  # profile id -> when its last visit was saved (at most hourly)

    @app.after_request
    def remember_visit(response):
        # A visit by the person (not a feed reader) keeps the profile in the schedule (scheduler.active_days).
        pid = g.get("profile_id")
        if (
            pid is not None
            and request.endpoint not in auth.FEEDS | auth.VOTE  # a vote's guest is nobody's visit
            and response.status_code < 400
        ):
            now = time.time()
            # Not for a profile this request deleted: the row would point at nothing (a foreign key error).
            if now - seen_written.get(pid, 0) > 3600 and any(p["id"] == pid for p in store.list_profiles()):
                seen_written[pid] = now
                store.set_profile_setting(LAST_SEEN_SETTING, str(now), profile_id=pid)
        return response

    @app.before_request
    def choose_profile():
        g.profiles = store.list_profiles()
        g.admin = not auth.enabled()  # in login mode nobody is admin until the token says so
        owner = (
            auth.feed_owner(store, g.profiles, request.args.get("token") or auth.bearer_token())
            if request.endpoint in auth.FEEDS
            else None
        )
        if owner is not None:  # a feed address: the secret names the profile, no sign-in
            g.profiles, g.profile_id, g.admin = [owner], owner["id"], False
            return None
        if not auth.enabled():
            g.profile_id = profile_for_request(g.profiles)
            return None
        if request.endpoint in auth.PUBLIC:
            return None
        # Login mode: only the signed token counts; ?profile=, the cookie and the plain e-mail header do not.
        email = auth.verified_email(request.headers.get(auth.TOKEN_HEADER))
        if email is None:
            return deny(401, t("Please sign in through Cloudflare Access."))
        if request.endpoint in auth.VOTE:  # the token is the key; the guest may have no profile here
            return None
        g.admin = auth.is_admin(email)
        if g.admin:
            g.profile_id = profile_for_request(g.profiles, email)
            return None
        own = next((p for p in g.profiles if (p["email"] or "").lower() == email), None)
        if own is None:
            return deny(403, t("There is no profile for this e-mail address yet. Ask the admin to add you."))
        g.profiles, g.profile_id = [own], own["id"]
        if request.endpoint in auth.ADMIN:
            return deny(403, t("Only the admin can do this."))
        return None

    @app.before_request
    def choose_language():
        active_language(
            settings
        )  # sets g.language for common.t(); after choose_profile, which sets the profile

    @app.context_processor
    def header_context():
        """The header is the same on every page: profile, country and the state of the data."""
        if request.endpoint in auth.VOTE:  # a guest: no profile, the browser's language only
            guest = i18n.pick_language(request.headers.get("Accept-Language"))
            return {
                "lang": guest,
                "i18n_catalog": i18n.catalog(guest),
                "t": template_t(guest),
                "plural": template_plural(guest),
            }
        s = active_settings(settings)
        lang = active_language(settings)
        sync = sync_status(store, s.country, s.profile_id, lang)
        # Cloudflare names the visitor's country; a different one than the chosen gets a hint to switch.
        seen_in = request.headers.get("Cf-Ipcountry", "").strip().upper()
        return {
            "lang": lang,
            "languages": i18n.LANGUAGES,
            "i18n_catalog": i18n.catalog(lang),  # embedded in the page for static/js/i18n.js
            "t": template_t(lang),
            "plural": template_plural(lang),
            "header_country": s.country,
            "currency": costs.currency(s.country),  # "" outside the eurozone
            "small_image_base": tmdb._TMDB_LOGO_BASE_URL,  # thumbnails and logos in the search dialog
            "header_countries": s.country_choices(),
            "scan_running": sync["running"],  # a job id: the header shows its progress
            "sync_failure": sync["failure"],  # the last scan failed: Settings -> Data says why
            "profiles": g.profiles,
            "is_admin": g.get("admin", True),  # a friend in login mode does not see the admin's links
            "visitor_country": seen_in if config.valid_country(seen_in) and seen_in != s.country else "",
            # Sign out also when Cloudflare Access signed the visitor in without the app's login variables.
            "login_mode": auth.enabled() or bool(request.headers.get(EMAIL_HEADER, "").strip()),
            "feed_token": lambda: auth.feed_token(store, g.profile_id),  # only made when a page shows it
            "together_partners": lambda: together_partners(store),  # the Together picker on Tonight
            "active_profile": next(p for p in g.profiles if p["id"] == g.profile_id),
        }

    for module in (pages, api_scan, api_data, api_search, api_vote, feeds):
        module.register(app, store, settings, service)
