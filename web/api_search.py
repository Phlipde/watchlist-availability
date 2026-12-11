"""The search dialog's TMDB part: other films by title, and one film's offers when it is opened."""

import time

from flask import Flask, jsonify, request

from watchlist_app import list_import, tmdb, validation
from watchlist_app.models import WatchlistEntry
from watchlist_app.results import make_film
from watchlist_app.scan_service import ScanService
from watchlist_app.settings import AppSettings
from watchlist_app.store import Store
from web.common import active_profile_id, active_settings, json_body, provider_logos, say, t, titled

MAX_QUERY = 100
MAX_RESULTS = 8
CACHE_SECONDS = 6 * 3600
CACHE_SIZE = 300
MAX_CSV = 2_000_000
# An other film in the list: its second line is "Year · Genre · ★ 7.2 TMDB" (genres are added as a list).
SEARCH_FIELDS = ("tmdb_id", "title", "original_title", "year", "poster_path", "rating")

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
            return jsonify({"error": t("Search for 2 to {max} characters.", max=MAX_QUERY)}), 400
        s = active_settings(settings)
        if not s.tmdb_api_key:
            return jsonify({"error": t("Other films need a TMDB key."), "needs_key": True}), 400
        try:
            found = _cached(
                _searches, query.casefold(), lambda: tmdb.search_movies(query, None, s.tmdb_api_key, limit=20)
            )
        except tmdb.TmdbError as exc:
            return jsonify({"error": say(exc)}), 502
        known = watchlist_ids(s)
        films = [
            {key: film.get(key) for key in SEARCH_FIELDS} | {"genres": film.get("genres") or []}
            for film in found
            if film["tmdb_id"] not in known
        ]
        return jsonify({"films": films[:MAX_RESULTS]})

    @app.get("/api/film/<raw_id>")
    def other_film(raw_id: str):
        tmdb_id = validation.integer(raw_id, 1, 10**9)
        if tmdb_id is None:
            return jsonify({"error": t("A TMDB id is a positive whole number.")}), 400
        s = active_settings(settings)
        if not s.tmdb_api_key:
            return jsonify({"error": t("Other films need a TMDB key."), "needs_key": True}), 400
        try:
            bundle = _cached(_bundles, tmdb_id, lambda: tmdb.get_movie_bundle(tmdb_id, s.tmdb_api_key))
        except tmdb.TmdbError as exc:
            return jsonify({"error": say(exc)}), 502
        film = film_from_bundle(bundle, tmdb_id, s.country) if bundle else None
        if film is None:
            return jsonify({"error": t("TMDB does not know this film.")}), 404
        film = titled([film], settings)[0]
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
        tmdb_id = validation.integer(json_body().get("tmdb_id"), 1, 10**9)
        if tmdb_id is None:
            return jsonify({"error": t("A TMDB id is a positive whole number.")}), 400
        s = active_settings(settings)
        if not s.tmdb_api_key:
            return jsonify({"error": t("Other films need a TMDB key."), "needs_key": True}), 400
        try:
            bundle = _cached(_bundles, tmdb_id, lambda: tmdb.get_movie_bundle(tmdb_id, s.tmdb_api_key))
        except tmdb.TmdbError as exc:
            return jsonify({"error": say(exc)}), 502
        film = film_from_bundle(bundle, tmdb_id, s.country) if bundle else None
        if film is None or bundle is None:
            return jsonify({"error": t("TMDB does not know this film.")}), 404
        store.save_bundle(tmdb_id, bundle)  # now on a watchlist: cached like the scanned films
        store.add_watchlist_item(tmdb_id, film["title"], film["year"], profile_id=s.profile_id)
        shown = store.put_into_latest_scan(s.country, film, profile_id=s.profile_id)
        return jsonify({"film": titled([film], settings)[0], "shown": shown}), 201

    @app.post("/api/watchlist/import/preview")
    def preview_watchlist_import():
        """Read an exported CSV and say what an import would add; nothing is saved yet."""
        text = json_body().get("csv")
        if not isinstance(text, str) or len(text) > MAX_CSV:
            return jsonify({"error": t("Choose a CSV file of at most 2 MB.")}), 400
        s = active_settings(settings)
        if not s.tmdb_api_key:
            return jsonify({"error": t("Other films need a TMDB key."), "needs_key": True}), 400
        try:
            films = list_import.find_ids(list_import.parse_list_csv(text), store, s.tmdb_api_key)
        except ValueError as exc:
            return jsonify({"error": say(exc)}), 400
        except tmdb.TmdbError as exc:
            return jsonify({"error": say(exc)}), 502
        have = {item["tmdb_id"] for item in store.list_watchlist_items(profile_id=s.profile_id)}
        found = list({film["tmdb_id"]: film for film in reversed(films) if film["tmdb_id"]}.values())[::-1]
        new = [
            {key: film[key] for key in ("tmdb_id", "title", "year")}
            for film in found
            if film["tmdb_id"] not in have
        ]
        missing = [film["title"] for film in films if not film["tmdb_id"]]
        return jsonify(
            {"found": len(found), "already": len(found) - len(new), "new": new, "missing": missing}
        )

    @app.post("/api/watchlist/import")
    def import_watchlist():
        """Add the films a preview found; the first one counts as added last, like the export's order."""
        films = json_body().get("films")
        if not isinstance(films, list) or len(films) > list_import.MAX_ROWS:
            return jsonify({"error": t("Send the films of the preview.")}), 400
        s, now = active_settings(settings), time.time()
        added = 0
        for index, film in enumerate(films):
            item = validation.clean_watchlist_item(
                {**film, "added_at": now - index} if isinstance(film, dict) else None
            )
            if item:
                store.add_watchlist_item(
                    item["tmdb_id"], item["title"], item["year"], item["added_at"], profile_id=s.profile_id
                )
                added += 1
        return jsonify({"added": added})

    @app.post("/api/seen/import/preview")
    def preview_seen_import():
        """Read a diary, watched or ratings export and say what an import would add; nothing is saved yet."""
        text = json_body().get("csv")
        if not isinstance(text, str) or len(text) > MAX_CSV:
            return jsonify({"error": t("Choose a CSV file of at most 2 MB.")}), 400
        s, now = active_settings(settings), time.time()
        if not s.tmdb_api_key:
            return jsonify({"error": t("Other films need a TMDB key."), "needs_key": True}), 400
        try:
            films = list_import.find_ids(list_import.parse_seen_csv(text), store, s.tmdb_api_key)
        except ValueError as exc:
            return jsonify({"error": say(exc)}), 400
        except tmdb.TmdbError as exc:
            return jsonify({"error": say(exc)}), 502
        have = {(entry["tmdb_id"], entry["seen_on"]) for entry in store.list_seen(profile_id=s.profile_id)}
        seen = {film for film, _ in have}
        new, already = [], 0
        for film in films:
            entry = validation.clean_seen({**film, "source": "import"}, now) if film["tmdb_id"] else None
            if not entry:
                continue
            key = (entry["tmdb_id"], entry["seen_on"])
            if key in have or (entry["seen_on"] is None and entry["tmdb_id"] in seen):
                already += 1
                continue
            have.add(key)
            seen.add(entry["tmdb_id"])
            new.append({name: entry[name] for name in ("tmdb_id", "title", "year", "seen_on", "rating")})
        missing = [film["title"] for film in films if not film["tmdb_id"]]
        return jsonify(
            {"found": len(films) - len(missing), "already": already, "new": new, "missing": missing}
        )

    @app.post("/api/seen/import")
    def import_seen():
        """Save the viewings a preview found; a day fills in a viewing that had none."""
        films = json_body().get("films")
        if not isinstance(films, list) or len(films) > list_import.MAX_ROWS:
            return jsonify({"error": t("Send the films of the preview.")}), 400
        now = time.time()
        entries = [
            entry
            for film in films
            if isinstance(film, dict) and (entry := validation.clean_seen({**film, "source": "import"}, now))
        ]
        added, dated = store.import_seen(entries, profile_id=active_profile_id())
        return jsonify({"added": added, "dated": dated})

    @app.delete("/api/watchlist/<int:tmdb_id>")
    def remove_from_watchlist(tmdb_id: int):
        """Take a film off the own watchlist and out of the latest scan (Letterboxd brings its own back)."""
        s = active_settings(settings)
        if not store.remove_watchlist_item(tmdb_id, profile_id=s.profile_id):
            return jsonify({"error": t("This film is not on the watchlist kept here.")}), 404
        store.take_out_of_latest_scan(s.country, str(tmdb_id), profile_id=s.profile_id)
        return jsonify({"ok": True})
