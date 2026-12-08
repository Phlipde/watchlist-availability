"""The search dialog's TMDB part: other films by title, and one film's offers when it is opened."""

import time

from flask import Flask, jsonify, request

from watchlist_app import tmdb, validation
from watchlist_app.models import WatchlistEntry
from watchlist_app.results import make_film
from watchlist_app.scan_service import ScanService
from watchlist_app.settings import AppSettings
from watchlist_app.store import Store
from web.common import active_profile_id, active_settings, provider_logos

MAX_QUERY = 100
MAX_RESULTS = 8
CACHE_SECONDS = 6 * 3600
CACHE_SIZE = 300
NO_KEY = "Other films need a TMDB key."

# In memory only: films outside the watchlist stay out of the database (and the backups).
_searches: dict[str, tuple[float, list[dict]]] = {}
_bundles: dict[int, tuple[float, dict | None]] = {}


def _cached(cache: dict, key, fetch):
    now = time.time()
    hit = cache.get(key)
    if hit and now - hit[0] < CACHE_SECONDS:
        return hit[1]
    value = fetch()
    if len(cache) >= CACHE_SIZE:
        cache.clear()  # shortcut: drops everything when full; fine for one household's searches
    cache[key] = (now, value)
    return value


def film_from_bundle(bundle: dict, tmdb_id: int, country: str) -> dict | None:
    """A film outside the watchlist, shaped like a scan result (see lookup_film and make_film)."""
    details = bundle.get("details") or {}
    found = {
        "tmdb_id": tmdb_id,
        "poster_path": bundle.get("poster_path"),
        "details": details,
        "release": (details.get("release_dates") or {}).get(country) or {},
        "local_title": (details.get("titles") or {}).get(country),
        "providers": {
            name: set(kinds) for name, kinds in ((bundle.get("providers") or {}).get(country) or {}).items()
        },
    }
    year = tmdb.clean_year((details.get("release_date") or "")[:4] or None)
    film = make_film(WatchlistEntry(details.get("tmdb_title") or "", year), found, None)
    return validation.clean_film(film.to_dict())


def register(app: Flask, store: Store, settings: AppSettings, service: ScanService) -> None:
    def watchlist_ids(s: AppSettings) -> set[int]:
        scan = store.latest_scan(s.country, profile_id=s.profile_id)
        films = (scan["results"] + scan["unavailable"]) if scan else []
        return {film["tmdb_id"] for film in films if film.get("tmdb_id")}

    @app.get("/api/search")
    def search_other_films():
        query = (request.args.get("q") or "").strip()
        if len(query) < 2 or len(query) > MAX_QUERY:
            return jsonify({"error": f"Search for 2 to {MAX_QUERY} characters."}), 400
        s = active_settings(settings)
        if not s.tmdb_api_key:
            return jsonify({"error": NO_KEY, "needs_key": True}), 400
        try:
            found = _cached(
                _searches, query.casefold(), lambda: tmdb.search_movies(query, None, s.tmdb_api_key, limit=20)
            )
        except tmdb.TmdbError as exc:
            return jsonify({"error": str(exc)}), 502
        known = watchlist_ids(s)
        films = [
            {key: film[key] for key in ("tmdb_id", "title", "original_title", "year", "poster_path")}
            for film in found
            if film["tmdb_id"] not in known
        ]
        return jsonify({"films": films[:MAX_RESULTS]})

    @app.get("/api/film/<raw_id>")
    def other_film(raw_id: str):
        tmdb_id = validation.integer(raw_id, 1, 10**9)
        if tmdb_id is None:
            return jsonify({"error": "A TMDB id is a positive whole number."}), 400
        s = active_settings(settings)
        if not s.tmdb_api_key:
            return jsonify({"error": NO_KEY, "needs_key": True}), 400
        try:
            bundle = _cached(_bundles, tmdb_id, lambda: tmdb.get_movie_bundle(tmdb_id, s.tmdb_api_key))
        except tmdb.TmdbError as exc:
            return jsonify({"error": str(exc)}), 502
        film = film_from_bundle(bundle, tmdb_id, s.country) if bundle else None
        if film is None:
            return jsonify({"error": "TMDB does not know this film."}), 404
        logos = provider_logos(store)
        film["in_watchlist"] = tmdb_id in watchlist_ids(s)
        film["logos"] = {name: logos[name] for name in film["providers"] if name in logos}
        return jsonify(film)

    @app.get("/api/watchlist")
    def own_watchlist():
        """The films this profile added in the app (next to its Letterboxd watchlist)."""
        return jsonify(store.list_watchlist_items(profile_id=active_profile_id()))

    @app.post("/api/watchlist")
    def add_to_watchlist():
        """Put a TMDB film on the own watchlist and into the latest scan, so it shows without a rescan."""
        tmdb_id = validation.integer((request.get_json(silent=True) or {}).get("tmdb_id"), 1, 10**9)
        if tmdb_id is None:
            return jsonify({"error": "A TMDB id is a positive whole number."}), 400
        s = active_settings(settings)
        if not s.tmdb_api_key:
            return jsonify({"error": NO_KEY, "needs_key": True}), 400
        try:
            bundle = _cached(_bundles, tmdb_id, lambda: tmdb.get_movie_bundle(tmdb_id, s.tmdb_api_key))
        except tmdb.TmdbError as exc:
            return jsonify({"error": str(exc)}), 502
        film = film_from_bundle(bundle, tmdb_id, s.country) if bundle else None
        if film is None or bundle is None:
            return jsonify({"error": "TMDB does not know this film."}), 404
        store.save_bundle(tmdb_id, bundle)  # now on a watchlist: cached like the scanned films
        store.add_watchlist_item(tmdb_id, film["title"], film["year"], profile_id=s.profile_id)
        shown = store.put_into_latest_scan(s.country, film, profile_id=s.profile_id)
        return jsonify({"film": film, "shown": shown}), 201

    @app.delete("/api/watchlist/<int:tmdb_id>")
    def remove_from_watchlist(tmdb_id: int):
        """Take a film off the own watchlist and out of the latest scan (Letterboxd brings its own back)."""
        s = active_settings(settings)
        if not store.remove_watchlist_item(tmdb_id, profile_id=s.profile_id):
            return jsonify({"error": "This film is not on the watchlist kept here."}), 404
        store.take_out_of_latest_scan(s.country, str(tmdb_id), profile_id=s.profile_id)
        return jsonify({"ok": True})
