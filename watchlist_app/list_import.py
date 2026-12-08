"""Read a watchlist export (Letterboxd or IMDb CSV) and find each film's TMDB id, for the own watchlist."""

import csv
import io
import re
from concurrent.futures import ThreadPoolExecutor

from . import letterboxd, tmdb
from .lookup import film_key
from .results import scan_workers
from .store import Store

MAX_ROWS = 5000
_IMDB_ID = re.compile(r"tt\d{1,10}")


def parse_list_csv(text: str) -> list[dict]:
    """Rows of a Letterboxd export (Name, Year) or an IMDb list (Const, Title, Year), newest first."""
    text = text.lstrip("﻿")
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
        raise ValueError("This is not a watchlist export from Letterboxd or IMDb.")
    if not films:
        raise ValueError("No films found in this file.")
    if len(films) > MAX_ROWS:
        raise ValueError(f"At most {MAX_ROWS} films can be imported at once.")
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
