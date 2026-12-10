"""TMDB API access.

Errors are raised as TmdbError instead of being reported as "not found", and
details, trailer and providers of a film come from a single request.
"""

import datetime
import math
import os
import threading
import time

import requests

from .i18n import t

_TMDB_IMAGE_BASE_URL = "https://image.tmdb.org/t/p/w500"
_TMDB_LOGO_BASE_URL = "https://image.tmdb.org/t/p/w92"
_API_BASE_URL = "https://api.themoviedb.org/3"
_MONETIZATION_TYPES = ("free", "ads", "flatrate", "rent", "buy")
_MAX_ATTEMPTS = 3
_LOCAL = threading.local()
_COUNT_LOCK = threading.Lock()
_request_count = 0
_day = ""  # the day _day_count belongs to (local date); counted per process, gunicorn runs one worker
_day_count = 0


class TmdbError(Exception):
    """Raised when TMDB cannot be reached or keeps rejecting a request."""


def _http_get(url: str, params: dict | None = None, timeout: float = 10):
    """GET through a per-thread session so connections are reused."""
    session = getattr(_LOCAL, "session", None)
    if session is None:
        session = requests.Session()
        _LOCAL.session = session
    return session.get(url, params=params, timeout=timeout)


def request_count() -> int:
    """Number of TMDB requests sent by this process so far."""
    with _COUNT_LOCK:
        return _request_count


def daily_limit() -> int:
    """WATCHLIST_TMDB_DAILY_LIMIT, the most requests per day (default 20 000; 0 = no limit)."""
    try:
        return max(int(os.getenv("WATCHLIST_TMDB_DAILY_LIMIT", "20000")), 0)
    except ValueError:
        return 20000


def requests_today() -> int:
    """Requests sent today (shortcut: kept in memory, so a restart starts again at 0)."""
    with _COUNT_LOCK:
        return _day_count if _day == datetime.date.today().isoformat() else 0


def limit_reached() -> bool:
    limit = daily_limit()
    return bool(limit) and requests_today() >= limit


def clean_year(year: int | str | float | None) -> int | None:
    if year is None or (isinstance(year, float) and math.isnan(year)):
        return None
    try:
        return int(float(year)) if isinstance(year, str) else int(year)
    except (ValueError, TypeError, OverflowError):
        return None


def _details_from_movie(data: dict, tmdb_id: int) -> dict:
    videos = data.get("videos", {}).get("results", [])
    trailer = next(
        (video for video in videos if video.get("site") == "YouTube" and video.get("type") == "Trailer"),
        None,
    )
    credits = data.get("credits", {})
    directors = [
        p.get("name") for p in credits.get("crew", []) if p.get("job") == "Director" and p.get("name")
    ]
    cast = [p.get("name") for p in credits.get("cast", []) if p.get("name")][:5]
    keywords = [
        keyword.get("name") for keyword in data.get("keywords", {}).get("keywords", []) if keyword.get("name")
    ]
    return {
        "tmdb_title": data.get("title") or "",
        "overview": data.get("overview", ""),
        "rating": data.get("vote_average"),
        "popularity": data.get("popularity"),
        "vote_count": data.get("vote_count"),
        "director": directors[0] if directors else None,
        "cast": cast,
        "keywords": keywords,
        "backdrop_path": data.get("backdrop_path"),
        "runtime": data.get("runtime"),
        "genres": [genre.get("name") for genre in data.get("genres", [])],
        "release_date": data.get("release_date") or None,
        "tmdb_url": f"https://www.themoviedb.org/movie/{tmdb_id}",
        "trailer_url": f"https://www.youtube.com/watch?v={trailer['key']}" if trailer else None,
        "collection": (data.get("belongs_to_collection") or {}).get("name") or None,
        "similar_ids": _similar_ids(data, tmdb_id),
        "release_dates": _release_dates(data),
        "titles": _local_titles(data),
        "original_language": data.get("original_language") or None,
        "original_title": data.get("original_title") or None,
        "imdb_id": data.get("imdb_id") or None,
        "origin_countries": [code for code in data.get("origin_country") or [] if isinstance(code, str)],
    }


# Everything the scan needs about a film comes in this one request.
_APPENDED = "videos,watch/providers,credits,keywords,recommendations,similar,release_dates,translations"
_CINEMA_TYPES = {2, 3}  # TMDB release types: limited and wide theatrical
_HOME_TYPES = {4, 5}  # digital and physical


def _release_dates(data: dict) -> dict[str, dict[str, str]]:
    """Per country: the age rating and the first cinema and home release ("YYYY-MM-DD")."""
    result: dict[str, dict[str, str]] = {}
    for country in (data.get("release_dates") or {}).get("results", []):
        code = country.get("iso_3166_1")
        if not isinstance(code, str):
            continue
        info: dict[str, str] = {}
        for release in sorted(country.get("release_dates", []), key=lambda item: item.get("type") != 3):
            date = str(release.get("release_date") or "")[:10]
            kind = (
                "cinema"
                if release.get("type") in _CINEMA_TYPES
                else "home"
                if release.get("type") in _HOME_TYPES
                else None
            )
            if kind and date and (kind not in info or date < info[kind]):
                info[kind] = date
            # The rating of the wide cinema release first (sorted above), else the first one given.
            if release.get("certification") and "certification" not in info:
                info["certification"] = str(release["certification"]).strip()
        if info:
            result[code] = info
    return result


def _local_titles(data: dict) -> dict[str, str]:
    """Per country the title the film goes by there ("DE": "Die Verurteilten"), where it differs."""
    titles: dict[str, str] = {}
    for item in (data.get("translations") or {}).get("translations", []):
        code, title = item.get("iso_3166_1"), ((item.get("data") or {}).get("title") or "").strip()
        if isinstance(code, str) and title and title != data.get("title") and code not in titles:
            titles[code] = title
    return titles


def _similar_ids(data: dict, tmdb_id: int) -> list[int]:
    """TMDB's recommendations first, then its similar films; each id once, never the film itself."""
    ids: list[int] = []
    for part in ("recommendations", "similar"):
        for item in (data.get(part) or {}).get("results", []):
            film_id = item.get("id")
            if isinstance(film_id, int) and film_id != tmdb_id and film_id not in ids:
                ids.append(film_id)
    return ids[:40]


def _request_json(path: str, params: dict) -> dict | None:
    """GET a TMDB resource. Returns None on 404, raises TmdbError otherwise."""
    global _request_count, _day, _day_count
    for attempt in range(_MAX_ATTEMPTS):
        last_attempt = attempt == _MAX_ATTEMPTS - 1
        with _COUNT_LOCK:
            today = datetime.date.today().isoformat()
            if today != _day:
                _day, _day_count = today, 0
            limit = daily_limit()
            if limit and _day_count >= limit:  # a brake against a runaway scan; it lifts at midnight
                raise TmdbError(
                    t(
                        "The daily limit of {limit} TMDB requests is reached; scans resume tomorrow.",
                        limit=limit,
                    )
                )
            _request_count += 1
            _day_count += 1
        try:
            response = _http_get(f"{_API_BASE_URL}{path}", params=params, timeout=10)
        except requests.RequestException as exc:
            if last_attempt:
                # The exception text contains the request URL with the API key.
                raise TmdbError(t("TMDB request failed ({reason}).", reason=type(exc).__name__)) from None
            time.sleep(0.5 * (attempt + 1))
            continue
        if response.status_code == 429:
            if last_attempt:
                break
            try:
                delay = float(response.headers.get("Retry-After", ""))
            except (TypeError, ValueError):
                delay = 1.0 + attempt
            time.sleep(min(max(delay, 0.5), 10.0))
            continue
        if response.status_code == 404:
            return None
        if response.status_code >= 500 and not last_attempt:
            time.sleep(0.5 * (attempt + 1))
            continue
        if response.status_code >= 400:
            raise TmdbError(t("TMDB returned {status}.", status=response.status_code))
        try:
            return response.json()
        except ValueError:
            raise TmdbError(t("TMDB returned an unreadable response.")) from None
    raise TmdbError(t("TMDB rate limit reached."))


# TMDB's fixed movie genre list (/genre/movie/list, English): a search hit only carries the ids.
MOVIE_GENRES = {
    28: "Action",
    12: "Adventure",
    16: "Animation",
    35: "Comedy",
    80: "Crime",
    99: "Documentary",
    18: "Drama",
    10751: "Family",
    14: "Fantasy",
    36: "History",
    27: "Horror",
    10402: "Music",
    9648: "Mystery",
    10749: "Romance",
    878: "Science Fiction",
    10770: "TV Movie",
    53: "Thriller",
    10752: "War",
    37: "Western",
}


def _search_rating(value) -> float | None:
    """A search hit's vote average; 0 (no votes) and anything that is not a number are no rating."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return float(value) if math.isfinite(value) and 0 < value <= 10 else None


def search_movies(
    title: str,
    year: int | str | float | None = None,
    api_key: str | None = None,
    limit: int = 10,
) -> list[dict]:
    """TMDB title search: [{"tmdb_id", "title", "original_title", "year", "poster_path", "overview",
    "genres", "rating"}]; genres are names, rating is TMDB's average or None (0.0 means no votes yet)."""
    params: dict = {"api_key": api_key, "query": title}
    normalized_year = clean_year(year)
    if normalized_year is not None:
        params["year"] = normalized_year
    data = _request_json("/search/movie", params) or {}
    return [
        {
            "tmdb_id": result["id"],
            "title": result.get("title") or "",
            "original_title": result.get("original_title") or "",
            "year": clean_year((result.get("release_date") or "")[:4] or None),
            "poster_path": result.get("poster_path"),
            "overview": result.get("overview") or "",
            "genres": [
                MOVIE_GENRES[genre]
                for genre in result.get("genre_ids") or []
                if isinstance(genre, int) and genre in MOVIE_GENRES
            ],
            "rating": _search_rating(result.get("vote_average")),
        }
        for result in data.get("results", [])[:limit]
        if result.get("id") is not None
    ]


def search_movie_id(
    title: str,
    year: int | str | float | None,
    api_key: str | None = None,
) -> int | None:
    """Best TMDB search hit for a title: an exact title with the same year, else the first hit."""
    candidates = search_movies(title, year, api_key)
    if not candidates:
        return None
    wanted, wanted_year = title.strip().casefold(), clean_year(year)
    for candidate in candidates:
        names = {candidate["title"].casefold(), candidate["original_title"].casefold()}
        if wanted in names and (wanted_year is None or candidate["year"] == wanted_year):
            return candidate["tmdb_id"]
    return candidates[0]["tmdb_id"]


def find_imdb_id(imdb_id: str, api_key: str | None = None) -> int | None:
    """The TMDB id of the film with this IMDb id ("tt..."), or None (unknown, or a series)."""
    data = _request_json(f"/find/{imdb_id}", {"api_key": api_key, "external_source": "imdb_id"}) or {}
    movies = data.get("movie_results") or []
    return movies[0].get("id") if movies else None


def check_key(api_key: str | None) -> None:
    """Ask TMDB for its configuration (the cheapest request that needs a key); TmdbError says why not."""
    if not api_key:
        raise TmdbError(t("No TMDB key is set."))
    try:
        _request_json("/configuration", {"api_key": api_key})
    except TmdbError as exc:
        if "401" in str(exc):
            raise TmdbError(t("TMDB does not accept this key.")) from None
        raise


def get_region_providers(country: str, api_key: str | None = None) -> list[dict]:
    """Every film provider TMDB knows in a country: [{"name", "logo_path", "priority"}]."""
    data = _request_json("/watch/providers/movie", {"api_key": api_key, "watch_region": country}) or {}
    providers = []
    for item in data.get("results", []):
        name = (item.get("provider_name") or "").strip()
        if name:
            priority = (item.get("display_priorities") or {}).get(country, item.get("display_priority"))
            providers.append({"name": name, "logo_path": item.get("logo_path"), "priority": priority})
    return providers


def get_regions(api_key: str | None = None) -> list[str]:
    """The countries TMDB has watch offers for: ISO 3166 codes such as "DE"."""
    data = _request_json("/watch/providers/regions", {"api_key": api_key}) or {}
    return [code for item in data.get("results", []) if isinstance(code := item.get("iso_3166_1"), str)]


def get_movie_bundle(tmdb_id: int, api_key: str | None = None) -> dict | None:
    """Fetch details, trailer and providers for every country in one request.

    Returns None if TMDB does not know the id. The result has the keys
    'poster_path', 'details' and 'providers' ({country: {provider: [kinds]}}).
    """
    data = _request_json(
        f"/movie/{tmdb_id}",
        {
            "api_key": api_key,
            "append_to_response": _APPENDED,
        },
    )
    if data is None:
        return None
    providers: dict[str, dict[str, list[str]]] = {}
    for country, offers in data.get("watch/providers", {}).get("results", {}).items():
        by_provider: dict[str, list[str]] = {}
        for category in _MONETIZATION_TYPES:
            for provider in offers.get(category, []):
                by_provider.setdefault(provider["provider_name"].strip(), []).append(category)
        if by_provider:
            providers[country] = by_provider
    return {
        "poster_path": data.get("poster_path"),
        "details": _details_from_movie(data, tmdb_id),
        "providers": providers,
    }
