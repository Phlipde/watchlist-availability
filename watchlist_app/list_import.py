"""Read a watchlist export (Letterboxd or IMDb CSV) and find each film's TMDB id, for the own watchlist."""

import csv
import io
import re
from concurrent.futures import ThreadPoolExecutor

from . import letterboxd, tmdb
from .i18n import t
from .lookup import film_key
from .results import scan_workers
from .store import Store

MAX_ROWS = 5000
_IMDB_ID = re.compile(r"tt\d{1,10}")


def _readable(text: str) -> None:
    """A csv.Error (a field over 128 KB, a NUL byte) is a bad file for the person, not a server error."""
    try:
        for _ in csv.reader(io.StringIO(text)):
            pass
    except csv.Error as error:
        raise ValueError(t("This file cannot be read as CSV.")) from error


def parse_list_csv(text: str) -> list[dict]:
    """Rows of a Letterboxd export (Name, Year) or an IMDb list (Const, Title, Year), newest first."""
    text = text.lstrip("﻿")
    _readable(text)
    columns = next(csv.reader(io.StringIO(text)), [])
    if "Const" in columns:
        rows = list(csv.DictReader(io.StringIO(text)))
        if "Created" in columns:  # the date added: newest first, as the Letterboxd export is sorted
            rows.sort(key=lambda row: row.get("Created") or "", reverse=True)
        films = [
            {
                "title": (row.get("Title") or "").strip(),
                "year": tmdb.clean_year(row.get("Year") or None),
                "imdb_id": row["Const"].strip(),
            }
            for row in rows
            if _IMDB_ID.fullmatch((row.get("Const") or "").strip())
        ]
    elif "Name" in columns:
        films = [
            {"title": entry.title, "year": entry.year, "imdb_id": None}
            for entry in letterboxd.parse_watchlist_csv(text)
        ]
    else:
        raise ValueError(t("This is not a watchlist export from Letterboxd or IMDb."))
    if not films:
        raise ValueError(t("No films found in this file."))
    if len(films) > MAX_ROWS:
        raise ValueError(t("At most {MAX_ROWS} films can be imported at once.", MAX_ROWS=MAX_ROWS))
    return films


def _number(value: str | None) -> float | None:
    try:
        return float(value) if value else None
    except ValueError:
        return None


def parse_seen_csv(text: str) -> list[dict]:
    """Viewings from Letterboxd (diary.csv, watched.csv, ratings.csv) or IMDb ratings.csv.

    Each row: title, year, imdb_id, seen_on (None when the file has no watch date) and rating (0.5-5 or None).
    """
    text = text.lstrip("﻿")
    _readable(text)
    columns = next(csv.reader(io.StringIO(text)), [])
    rows = list(csv.DictReader(io.StringIO(text)))
    if "Your Rating" in columns:  # IMDb: 1-10, halved to stars; the day it was rated stands for the viewing
        films = []
        for row in rows:
            kind = (row.get("Title Type") or "").lower()
            if not _IMDB_ID.fullmatch((row.get("Const") or "").strip()) or (kind and "movie" not in kind):
                continue
            rating = _number(row.get("Your Rating"))
            films.append(
                {
                    "title": (row.get("Title") or "").strip(),
                    "year": tmdb.clean_year(row.get("Year") or None),
                    "imdb_id": row["Const"].strip(),
                    "seen_on": (row.get("Date Rated") or "").strip() or None,
                    "rating": round(rating) / 2 if rating else None,
                }
            )
    elif (
        "Name" in columns
    ):  # Letterboxd: only the diary knows the day; "Date" elsewhere is the day it was logged
        films = [
            {
                "title": (row.get("Name") or "").strip(),
                "year": tmdb.clean_year(row.get("Year") or None),
                "imdb_id": None,
                "seen_on": (row.get("Watched Date") or "").strip() or None,
                "rating": _number(row.get("Rating")),
            }
            for row in rows
            if (row.get("Name") or "").strip()
        ]
    else:
        raise ValueError(t("This is not a diary, watched or ratings export from Letterboxd or IMDb."))
    if not films:
        raise ValueError(t("No films found in this file."))
    if len(films) > MAX_ROWS:
        raise ValueError(t("At most {MAX_ROWS} films can be imported at once.", MAX_ROWS=MAX_ROWS))
    return films


def find_ids(films: list[dict], store: Store, api_key: str | None) -> list[dict]:
    """Each film with its TMDB id (None when TMDB has no match); a TmdbError stops the whole import."""

    def one(film: dict) -> dict:
        if film["imdb_id"]:  # an exact id: no guessing by title
            return {**film, "tmdb_id": tmdb.find_imdb_id(film["imdb_id"], api_key)}
        # A title scanned before (or corrected on the matches page) needs no new search.
        known = store.get_id(film_key(film["title"], film["year"], None))
        if known and known["tmdb_id"]:
            return {**film, "tmdb_id": known["tmdb_id"]}
        return {**film, "tmdb_id": tmdb.search_movie_id(film["title"], film["year"], api_key)}

    with ThreadPoolExecutor(max_workers=scan_workers()) as pool:
        return list(pool.map(one, films))
