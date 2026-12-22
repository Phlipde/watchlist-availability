"""Store methods for favorites, flags and settings."""

import json
import time

from .store_base import StoreBase
from .store_schema import FAVORITE_FIELDS, SEEN_FIELDS

# Imported viewings come without a poster: take it from the film data a scan stored, where there is one.
_FILL_POSTERS = (
    "UPDATE seen_films SET poster_path = "
    "(SELECT m.poster_path FROM films m WHERE m.tmdb_id = seen_films.tmdb_id) "
    "WHERE profile_id = ? AND poster_path IS NULL"
)


class MarkStore(StoreBase):
    # ----- films seen: one row per viewing, part of the backup -----

    def add_seen(self, entry: dict, *, profile_id: int) -> int:
        """Store one viewing (an entry from validation.clean_seen); returns its id."""
        names = SEEN_FIELDS[1:]
        marks = ", ".join("?" * (len(names) + 1))
        return self._insert(
            f"INSERT INTO seen_films (profile_id, {', '.join(names)}) VALUES ({marks})",
            (profile_id, *(entry[name] for name in names)),
        )

    def import_seen(self, entries: list[dict], *, profile_id: int) -> tuple[int, int]:
        """Add imported viewings (from validation.clean_seen); returns (added, dated).

        A dated viewing of a film that has one without a day fills in that day instead of adding a row;
        a viewing already there (same film, same day) is skipped, so an import can run twice.
        """
        added = dated = 0
        names = SEEN_FIELDS[1:]
        with self._lock, self._db:
            have = {
                (row[0], row[1])
                for row in self._db.execute(
                    "SELECT tmdb_id, seen_on FROM seen_films WHERE profile_id = ?", (profile_id,)
                )
            }
            seen = {key[0] for key in have}
            for entry in entries:
                film, day = entry["tmdb_id"], entry["seen_on"]
                if (film, day) in have or (day is None and film in seen):
                    continue
                if day and (film, None) in have:
                    self._db.execute(
                        "UPDATE seen_films SET seen_on = ?, rating = COALESCE(rating, ?) "
                        "WHERE id = (SELECT MIN(id) FROM seen_films WHERE profile_id = ? AND tmdb_id = ? "
                        "AND seen_on IS NULL)",
                        (day, entry["rating"], profile_id, film),
                    )
                    have.discard((film, None))
                    dated += 1
                else:
                    self._db.execute(
                        f"INSERT INTO seen_films (profile_id, {', '.join(names)}) "
                        f"VALUES ({', '.join('?' * (len(names) + 1))})",
                        (profile_id, *(entry[name] for name in names)),
                    )
                    added += 1
                have.add((film, day))
                seen.add(film)
            self._db.execute(_FILL_POSTERS, (profile_id,))
        return added, dated

    def adopt_letterboxd_seen(self, now: float, *, profile_id: int) -> int:
        """Films Letterboxd lists as watched (table `watched`) whose TMDB id a scan knows become viewings
        without a day, once per film; returns how many were added."""
        with self._lock, self._db:
            cursor = self._db.execute(
                "INSERT INTO seen_films (profile_id, tmdb_id, title, year, source, added_at) "
                "SELECT w.profile_id, i.tmdb_id, MIN(i.title), MIN(i.year), 'letterboxd', ? "
                "FROM watched w JOIN film_ids i ON i.film_key = w.film_key "
                "WHERE w.profile_id = ? AND i.tmdb_id IS NOT NULL AND NOT EXISTS "
                "(SELECT 1 FROM seen_films s WHERE s.profile_id = w.profile_id AND s.tmdb_id = i.tmdb_id) "
                "GROUP BY w.profile_id, i.tmdb_id",
                (now, profile_id),
            )
            self._db.execute(_FILL_POSTERS, (profile_id,))
        return cursor.rowcount

    def list_seen(self, *, profile_id: int) -> list[dict]:
        """Newest viewing first; the ones without a day after those with one, newest added first."""
        rows = self._read(
            f"SELECT {', '.join(SEEN_FIELDS)} FROM seen_films WHERE profile_id = ? "
            "ORDER BY seen_on IS NULL, seen_on DESC, added_at DESC",
            (profile_id,),
        )
        return [dict(zip(SEEN_FIELDS, row, strict=True)) for row in rows]

    def watchlist_tmdb_ids(self, country: str, *, profile_id: int) -> set[int]:
        """TMDB ids of the films in the newest scan of a country (read straight from its JSON, no details)."""
        rows = self._read(
            "SELECT results, unavailable FROM scans WHERE profile_id = ? AND country = ? "
            "ORDER BY created DESC LIMIT 1",
            (profile_id, country),
        )
        if not rows:
            return set()
        films = [film for part in rows[0] for film in json.loads(part or "[]")]
        return {film["tmdb_id"] for film in films if isinstance(film.get("tmdb_id"), int)}

    def remove_seen(self, seen_id: int, *, profile_id: int) -> bool:
        cursor = self._write("DELETE FROM seen_films WHERE profile_id = ? AND id = ?", (profile_id, seen_id))
        return cursor.rowcount > 0

    def adopt_seen_flags(self) -> None:
        """Turn old "seen" marks (from a backup made before layout 6) into seen films, as migration 6 does
        (store_schema.ADOPT_SEEN_FLAGS_SQL, SQLite-only); titles and posters from the stored film data."""
        now = time.time()
        with self._lock, self._db:
            marks = self._db.execute("SELECT profile_id, movie_key FROM flags WHERE flag = 'seen'").fetchall()
            for profile_id, key in marks:
                # Only a TMDB id can become a seen film; nothing reads "seen" flags any more.
                if not (key.isascii() and key.isdigit()):
                    continue
                tmdb_id = int(key)
                if self._db.execute(
                    "SELECT 1 FROM seen_films WHERE profile_id = ? AND tmdb_id = ?", (profile_id, tmdb_id)
                ).fetchone():
                    continue
                known = self._db.execute(
                    "SELECT title, year FROM film_ids WHERE tmdb_id = ? LIMIT 1", (tmdb_id,)
                ).fetchone() or (None, None)
                poster = self._db.execute(
                    "SELECT poster_path FROM films WHERE tmdb_id = ?", (tmdb_id,)
                ).fetchone()
                self._db.execute(
                    "INSERT INTO seen_films "
                    "(profile_id, tmdb_id, title, year, poster_path, source, added_at) "
                    "VALUES (?, ?, ?, ?, ?, 'app', ?)",
                    (
                        profile_id,
                        tmdb_id,
                        key if known[0] is None else known[0],
                        known[1],
                        poster and poster[0],
                        now,
                    ),
                )
            self._db.execute("DELETE FROM flags WHERE flag = 'seen'")

    # ----- the watchlist kept in the app (next to Letterboxd) -----

    def add_watchlist_item(
        self, tmdb_id: int, title: str, year: int | None, added_at: float | None = None, *, profile_id: int
    ) -> None:
        """Put a film on the profile's own watchlist; a film already there keeps its date."""
        with self._lock, self._db:
            updated = self._db.execute(
                "UPDATE watchlist_items SET title = ?, year = ? WHERE profile_id = ? AND tmdb_id = ?",
                (title, year, profile_id, tmdb_id),
            ).rowcount
            if not updated:  # an upsert both SQLite and MariaDB understand
                self._db.execute(
                    "INSERT INTO watchlist_items (profile_id, tmdb_id, title, year, added_at) "
                    "VALUES (?, ?, ?, ?, ?)",
                    (profile_id, tmdb_id, title, year, added_at if added_at is not None else time.time()),
                )

    def remove_watchlist_item(self, tmdb_id: int, *, profile_id: int) -> bool:
        cursor = self._write(
            "DELETE FROM watchlist_items WHERE profile_id = ? AND tmdb_id = ?", (profile_id, tmdb_id)
        )
        return cursor.rowcount > 0

    def list_watchlist_items(self, *, profile_id: int) -> list[dict]:
        """The own watchlist, oldest first (the order films were added)."""
        rows = self._read(
            "SELECT tmdb_id, title, year, added_at FROM watchlist_items WHERE profile_id = ? "
            "ORDER BY added_at, tmdb_id",
            (profile_id,),
        )
        return [dict(zip(("tmdb_id", "title", "year", "added_at"), row, strict=True)) for row in rows]

    # ----- favorites -----

    def list_favorites(self, *, profile_id: int) -> list[dict]:
        rows = self._read(
            "SELECT movie_key, title, year, poster_path, tmdb_url, trailer_url, rating, status, notes, "
            "added_at FROM favorites WHERE profile_id = ? ORDER BY title",
            (profile_id,),
        )
        return [dict(zip(FAVORITE_FIELDS, row, strict=True)) for row in rows]

    def add_favorite(self, movie: dict, *, profile_id: int) -> None:
        columns = ("title", "year", "poster_path", "tmdb_url", "trailer_url", "rating", "status", "notes")
        self._write(
            f"INSERT INTO favorites (profile_id, movie_key, {', '.join(columns)}, added_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (profile_id, movie_key) DO UPDATE SET "
            + ", ".join(f"{name} = excluded.{name}" for name in (*columns, "added_at")),
            (
                profile_id,
                movie["key"],
                movie["title"],
                movie.get("year"),
                movie.get("poster_path"),
                movie.get("tmdb_url"),
                movie.get("trailer_url"),
                movie.get("rating"),
                movie.get("status", "plan"),
                movie.get("notes", ""),
                # kept from a backup, else now as SQLite's CURRENT_TIMESTAMP writes it (UTC)
                movie.get("added_at") or time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime()),
            ),
        )

    def update_favorite(self, movie_key: str, changes: dict, *, profile_id: int) -> None:
        allowed = {key: value for key, value in changes.items() if key in {"status", "notes"}}
        if not allowed:
            return
        assignments = ", ".join(f"{column} = ?" for column in allowed)
        self._write(
            f"UPDATE favorites SET {assignments} WHERE profile_id = ? AND movie_key = ?",
            (*allowed.values(), profile_id, movie_key),
        )

    def remove_favorite(self, movie_key: str, *, profile_id: int) -> None:
        self._write("DELETE FROM favorites WHERE profile_id = ? AND movie_key = ?", (profile_id, movie_key))

    # ----- flags: "watched" and "not now" (hidden until a date), kept apart from favorites -----

    def list_flags(self, now: float | None = None, *, profile_id: int) -> list[dict]:
        """Flags that count: watched ones, and "not now" until its date."""
        now = now if now is not None else time.time()
        rows = self._read(
            "SELECT movie_key, flag, until FROM flags WHERE profile_id = ? AND (until IS NULL OR until > ?) "
            "ORDER BY movie_key",
            (profile_id, now),
        )
        return [{"key": key, "flag": flag, "until": until} for key, flag, until in rows]

    def set_flag(self, movie_key: str, flag: str, until: float | None = None, *, profile_id: int) -> None:
        self._write(
            "INSERT INTO flags (profile_id, movie_key, flag, until) VALUES (?, ?, ?, ?) "
            "ON CONFLICT (profile_id, movie_key) DO UPDATE SET flag = excluded.flag, until = excluded.until",
            (profile_id, movie_key, flag, until),
        )

    def clear_flag(self, movie_key: str, *, profile_id: int) -> None:
        self._write("DELETE FROM flags WHERE profile_id = ? AND movie_key = ?", (profile_id, movie_key))

    def greyed_out_counts(self, *, profile_id: int) -> dict[str, int]:
        """How many films are greyed out: by the flag, and by a favorite with the status "watched"."""
        flags = self._read(
            "SELECT COUNT(*) FROM flags WHERE profile_id = ? AND flag = 'watched'", (profile_id,)
        )[0][0]
        favorites = self._read(
            "SELECT COUNT(*) FROM favorites WHERE profile_id = ? AND status = 'watched'", (profile_id,)
        )[0][0]
        return {"flags": flags, "favorites": favorites}

    def reset_greyed_out(self, *, profile_id: int) -> dict[str, int]:
        """Remove every grey-out; favorites stay, their status goes back to "plan". Returns the counts."""
        with self._lock, self._db:
            flags = self._db.execute(
                "DELETE FROM flags WHERE profile_id = ? AND flag = 'watched'", (profile_id,)
            ).rowcount
            favorites = self._db.execute(
                "UPDATE favorites SET status = 'plan' WHERE profile_id = ? AND status = 'watched'",
                (profile_id,),
            ).rowcount
        return {"flags": flags, "favorites": favorites}

    # ----- settings -----

    def get_setting(self, key: str, default: str | None = None) -> str | None:
        rows = self._read("SELECT value FROM settings WHERE key = ?", (key,))
        return rows[0][0] if rows else default

    def setting_keys(self, prefix: str) -> list[str]:
        """Stored setting keys that start with `prefix` (no LIKE: `_` would be a wildcard)."""
        rows = self._read("SELECT key FROM settings WHERE substr(key, 1, ?) = ?", (len(prefix), prefix))
        return [row[0] for row in rows]

    def set_setting(self, key: str, value: str | None) -> None:
        self._write(
            "INSERT INTO settings (key, value) VALUES (?, ?) "
            "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (key, value),
        )

    # ----- settings of one profile (store_schema.PROFILE_SETTING_KEYS) -----

    def get_profile_setting(self, key: str, default: str | None = None, *, profile_id: int) -> str | None:
        rows = self._read(
            "SELECT value FROM profile_settings WHERE profile_id = ? AND key = ?", (profile_id, key)
        )
        return rows[0][0] if rows else default

    def profile_setting_keys(self, prefix: str, *, profile_id: int) -> list[str]:
        """Keys of one profile that start with `prefix` (no LIKE: `_` would be a wildcard)."""
        rows = self._read(
            "SELECT key FROM profile_settings WHERE profile_id = ? AND substr(key, 1, ?) = ?",
            (profile_id, len(prefix), prefix),
        )
        return [row[0] for row in rows]

    def set_profile_setting(self, key: str, value: str | None, *, profile_id: int) -> None:
        self._write(
            "INSERT INTO profile_settings (profile_id, key, value) VALUES (?, ?, ?) "
            "ON CONFLICT(profile_id, key) DO UPDATE SET value = excluded.value",
            (profile_id, key, value),
        )
