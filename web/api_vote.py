"""'Vote with someone': a link to ten films for two people, who like or skip each one (store_votes.py).

Rules:
- Tonight picks the films (the same weighted pick as "Pick for me", static/js/pick.js) and sends their TMDB
  ids; the server keeps only films of the latest scan that run on the services (Together: any member's)
  and stores a snapshot of each, so the link shows nothing else of the profile.
- The maker is voter "a" (a cookie set by POST /api/vote). The first other browser that votes becomes "b"
  (its own cookie); any further browser only sees the result once both have finished.
- No account on the link: the token is the key. Unknown or expired: 404 "This vote has expired".
"""

import re
import time

from flask import Flask, jsonify, render_template, request
from flask.typing import ResponseReturnValue

from watchlist_app import validation
from watchlist_app.scan_service import ScanService
from watchlist_app.settings import AppSettings
from watchlist_app.store import Store
from watchlist_app.store_votes import VOTE_SECONDS
from watchlist_app.tmdb import _TMDB_IMAGE_BASE_URL, _TMDB_LOGO_BASE_URL
from web.common import (
    active_profile_id,
    active_settings,
    is_admin,
    json_body,
    provider_logos,
    t,
    together_partners,
)

MAX_FILMS = 10
MIN_FILMS = 2
MAX_OPEN_VOTES = 20  # per profile at once: enough for any evening, not for a script in a loop
MAX_BODY_BYTES = 4096
TOKEN_PATTERN = re.compile(r"[A-Za-z0-9_-]{16,64}")
WATCH_KINDS = ("free", "flatrate", "ads")  # the order of static/js/bestway.js: no payment per film


def cookie_name(token: str) -> str:
    return f"wl_vote_{token}"


def _service_of(film: dict, services: set[str]) -> str | None:
    """The service the film runs on without paying per film, by bestway.js's order; None if there is none."""
    offers = film.get("providers") or {}
    for kind in WATCH_KINDS:
        names = sorted(
            (name for name, kinds in offers.items() if name in services and kind in kinds), key=str.lower
        )
        if names:
            return names[0]
    return None


def _snapshot(film: dict, service: str, logos: dict[str, str], country: str) -> dict:
    """What the vote page shows of a film, and nothing more."""
    tmdb_id = film["tmdb_id"]
    page = validation.text(film.get("tmdb_url"), 300) or f"https://www.themoviedb.org/movie/{tmdb_id}"
    return {
        "tmdb_id": tmdb_id,
        "key": str(film.get("key") or tmdb_id),
        "title": validation.text(film.get("title"), 300) or "",
        "year": film.get("year") if isinstance(film.get("year"), int) else None,
        "runtime": film.get("runtime") if isinstance(film.get("runtime"), int) else None,
        "poster_path": validation.image_path(film.get("poster_path")),
        "service": service,
        "logo_path": logos.get(service),
        "watch_url": f"{page}/watch?locale={country}" if page.startswith("https://") else None,
    }


def _done(vote: dict, voter: str) -> bool:
    mine = vote["choices"].get(voter) or {}
    return all(str(film["tmdb_id"]) in mine for film in vote["films"])


def vote_state(vote: dict, role: str) -> dict:
    """The answer of GET /api/vote/<token> for a voter ("a", "b"), a "guest" who may still join, or a
    "viewer" (two people already vote). Never the keys or the profile."""
    done = {voter: _done(vote, voter) for voter in ("a", "b")}
    finished = done["a"] and done["b"]
    choices = vote["choices"]
    matches = [
        film["tmdb_id"]
        for film in vote["films"]
        if choices.get("a", {}).get(str(film["tmdb_id"])) and choices.get("b", {}).get(str(film["tmdb_id"]))
    ]
    mine = choices.get(role, {}) if role in ("a", "b") else {}
    other = "b" if role == "a" else "a"
    return {
        "role": role,
        "films": vote["films"],
        "mine": mine,
        "done": done[role] if role in done else False,
        "other_done": done[other] if role in done else False,
        "other_joined": vote["b_key"] is not None,
        "finished": finished,
        "matches": matches if finished else None,
        "expires_at": vote["expires_at"],
        "image_base": _TMDB_IMAGE_BASE_URL,
        "logo_base": _TMDB_LOGO_BASE_URL,
    }


def register(app: Flask, store: Store, settings: AppSettings, service: ScanService) -> None:
    def find(token: str):
        """The vote of the link, or None for a malformed, unknown or expired token."""
        return store.get_vote(token, time.time()) if TOKEN_PATTERN.fullmatch(token) else None

    def role_of(vote: dict) -> str:
        voter = store.voter_of(vote, request.cookies.get(cookie_name(vote["token"])))
        return voter or ("guest" if vote["b_key"] is None else "viewer")

    def with_key(response, token: str, key: str):
        response.set_cookie(
            cookie_name(token),
            key,
            max_age=VOTE_SECONDS,
            httponly=True,
            samesite="Lax",
            secure=request.is_secure,
        )
        return response

    @app.post("/api/vote")
    def create_vote() -> ResponseReturnValue:
        """{tmdb_ids: [up to 10], with: [profile ids of Together]} -> {token, url, expires_at}."""
        if (request.content_length or 0) > MAX_BODY_BYTES:
            return jsonify({"error": t("The request is too large.")}), 413
        body = json_body()
        s, pid, now = active_settings(settings), active_profile_id(), time.time()
        ids, partners = body.get("tmdb_ids"), body.get("with") or []
        if (
            not isinstance(ids, list)
            or not isinstance(partners, list)
            or not all(isinstance(i, int) and not isinstance(i, bool) for i in [*ids, *partners])
        ):
            return jsonify({"error": t("Send tmdb_ids (and with) as lists of numbers.")}), 400
        ids = list(dict.fromkeys(ids))
        if not MIN_FILMS <= len(ids) <= MAX_FILMS:
            return jsonify(
                {"error": t("A vote needs {min} to {max} films.", min=MIN_FILMS, max=MAX_FILMS)}
            ), 400
        # As /api/together: the admin may add any profile, a friend only those that agreed to Together.
        others = store.list_profiles() if is_admin() else together_partners(store)
        allowed = {pid} | {profile["id"] for profile in others}
        members = [pid, *(member for member in dict.fromkeys(partners) if member != pid)]
        if any(member not in allowed for member in members):
            return jsonify({"error": t("Choose profiles that show their watchlist in Together.")}), 403
        if store.count_votes(now, profile_id=pid) >= MAX_OPEN_VOTES:
            return jsonify({"error": t("Too many open votes. Try again tomorrow.")}), 429
        # The films of everyone's latest scan (yours first) and the services of everyone, as in Together.
        pool: dict[int, dict] = {}
        services: set[str] = set()
        for member in members:
            scan = store.latest_scan(s.country, profile_id=member)
            for film in scan["results"] if scan else []:
                if isinstance(film.get("tmdb_id"), int):
                    pool.setdefault(film["tmdb_id"], film)
            services.update(settings.for_profile(member).subscriptions(s.country))
        logos = provider_logos(store)
        films = []
        for tmdb_id in ids:
            film = pool.get(tmdb_id)
            way = _service_of(film, services) if film else None
            if film is None or way is None:
                return jsonify({"error": t("Every film must be on a list and run on your services.")}), 400
            films.append(_snapshot(film, way, logos, s.country))
        made = store.create_vote(films, now, profile_id=pid)
        url = f"{request.host_url}vote/{made['token']}"
        response = jsonify({"token": made["token"], "url": url, "expires_at": made["expires_at"]})
        return with_key(response, made["token"], made["a_key"]), 201

    @app.get("/api/vote/<token>")
    def vote_status(token: str) -> ResponseReturnValue:
        vote = find(token)
        if vote is None:
            return jsonify({"error": t("This vote has expired.")}), 404
        response = jsonify(vote_state(vote, role_of(vote)))
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.put("/api/vote/<token>")
    def cast_vote(token: str) -> ResponseReturnValue:
        """{tmdb_id, like: true/false, voter (optional, must be yours)}: one answer, changeable."""
        if (request.content_length or 0) > MAX_BODY_BYTES:
            return jsonify({"error": t("The request is too large.")}), 413
        vote = find(token)
        if vote is None:
            return jsonify({"error": t("This vote has expired.")}), 404
        body = json_body()
        tmdb_id, like = body.get("tmdb_id"), body.get("like")
        ids = [film["tmdb_id"] for film in vote["films"]]
        if (
            not isinstance(like, bool)
            or isinstance(tmdb_id, bool)
            or not isinstance(tmdb_id, int)
            or tmdb_id not in ids
        ):
            return jsonify(
                {"error": t("Send the tmdb_id of a film of this vote and like: true or false.")}
            ), 400
        role, key = role_of(vote), None
        if role == "guest":
            key = store.claim_guest(token, time.time())
            if key is None:  # someone else joined a moment ago
                return jsonify({"error": t("Two people are already voting on this link.")}), 403
            role = "b"
            vote["b_key"] = key
        if role == "viewer":
            return jsonify({"error": t("Two people are already voting on this link.")}), 403
        if body.get("voter") not in (None, role):
            return jsonify({"error": t("You can only change your own answers.")}), 403
        choices = store.set_choice(token, role, tmdb_id, like, time.time())
        if choices is None:
            return jsonify({"error": t("This vote has expired.")}), 404
        response = jsonify(vote_state({**vote, "choices": choices}, role))
        return with_key(response, token, key) if key else response

    @app.get("/vote/<token>")
    def vote_page(token: str) -> ResponseReturnValue:
        """The page for both people; standalone (no header, no profile, no app data)."""
        vote = find(token)
        html = render_template("vote.html", token=token if vote else "", expired=vote is None)
        headers = {"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"}
        return html, 200 if vote else 404, headers
