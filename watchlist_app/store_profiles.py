"""Store methods for the profiles: list, add, rename and delete."""

import sqlite3
import time

from . import validation
from .store_base import StoreBase
from .store_schema import LAST_PROFILE_SETTING

# Every table with rows owned by one profile; deleting the profile empties them for it.
_OWNED_TABLES = (
    "favorites",
    "watchlist_items",
    "flags",
    "service_history",
    "scans",
    "changes",
    "jobs",
    "profile_settings",
    "watched",
)


def _clean(name, email) -> dict:
    """The profile as validation.clean_profile keeps it; ValueError for a bad name or e-mail."""
    profile = validation.clean_profile({"name": name, "email": email})
    if profile is None:
        raise ValueError(f"A name of 1 to {validation.MAX_PROFILE_NAME} printable characters is required.")
    if isinstance(email, str) and email.strip() and profile["email"] is None:
        raise ValueError("That does not look like an e-mail address.")
    return profile


class ProfileStore(StoreBase):
    def list_profiles(self) -> list[dict]:
        rows = self._read("SELECT id, name, email FROM profiles ORDER BY id")
        return [{"id": profile_id, "name": name, "email": email} for profile_id, name, email in rows]

    def find_profile(self, name: str) -> int | None:
        rows = self._read("SELECT id FROM profiles WHERE name = ?", (name,))
        return rows[0][0] if rows else None

    def add_profile(self, name: str | None, email: str | None = None) -> int:
        """A new profile; ValueError for an invalid or already used name."""
        return self._new_profile(_clean(name, email), time.time())

    def _new_profile(self, profile: dict, now: float) -> int:
        try:
            with self._lock, self._db:
                stored = self._db.execute(
                    "SELECT value FROM settings WHERE key = ?", (LAST_PROFILE_SETTING,)
                ).fetchone()
                highest = self._db.execute("SELECT coalesce(max(id), 0) FROM profiles").fetchone()[0]
                profile_id = max(int(stored[0]) if stored else 0, highest) + 1
                self._db.execute(
                    "INSERT INTO profiles (id, name, email, created) VALUES (?, ?, ?, ?)",
                    (profile_id, profile["name"], profile["email"], now),
                )
                self._db.execute(
                    "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
                    (LAST_PROFILE_SETTING, str(profile_id)),
                )
        except sqlite3.IntegrityError:
            raise ValueError("A profile with that name already exists.") from None
        return profile_id

    def rename_profile(self, profile_id: int, name: str | None, email: str | None = None) -> bool:
        """Set name and e-mail; False for an unknown id, ValueError for an invalid or used name."""
        profile = _clean(name, email)
        try:
            cursor = self._write(
                "UPDATE profiles SET name = ?, email = ? WHERE id = ?",
                (profile["name"], profile["email"], profile_id),
            )
        except sqlite3.IntegrityError:
            raise ValueError("A profile with that name already exists.") from None
        return cursor.rowcount > 0

    def delete_profile(self, profile_id: int) -> bool:
        """Remove the profile and all its rows in one transaction; False for an unknown id.

        ValueError for the last profile: the app always needs one.
        """
        with self._lock, self._db:
            if not self._db.execute("SELECT 1 FROM profiles WHERE id = ?", (profile_id,)).fetchone():
                return False
            if self._db.execute("SELECT count(*) FROM profiles").fetchone()[0] <= 1:
                raise ValueError("The last profile cannot be deleted.")
            for table in _OWNED_TABLES:
                self._db.execute(f"DELETE FROM {table} WHERE profile_id = ?", (profile_id,))
            self._db.execute("DELETE FROM profiles WHERE id = ?", (profile_id,))
        return True

    # ----- watched films from Letterboxd: a cache, not part of the backup -----

    def replace_watched(self, keys, now: float | None = None, *, profile_id: int) -> None:
        """Store the profile's watched films (`lb:{slug}` keys) instead of the old ones, with the time."""
        keys = list(keys)
        with self._lock, self._db:
            self._db.execute("DELETE FROM watched WHERE profile_id = ?", (profile_id,))
            self._db.executemany(
                "INSERT OR IGNORE INTO watched (profile_id, film_key) VALUES (?, ?)",
                [(profile_id, key) for key in keys],
            )
            # Letterboxd now knows these films as watched: the local "seen" mark has done its job.
            self._db.executemany(
                "DELETE FROM flags WHERE profile_id = ? AND movie_key = ? AND flag = 'seen'",
                [(profile_id, key) for key in keys],
            )
            self._db.execute(
                "UPDATE profiles SET watched_fetched_at = ? WHERE id = ?",
                (now if now is not None else time.time(), profile_id),
            )

    def watched_keys(self, *, profile_id: int) -> set[str]:
        return {
            row[0] for row in self._read("SELECT film_key FROM watched WHERE profile_id = ?", (profile_id,))
        }

    def watched_tmdb_ids(self, *, profile_id: int) -> set[int]:
        """TMDB ids of the watched films that some scan has already matched (film_ids)."""
        rows = self._read(
            "SELECT f.tmdb_id FROM watched w JOIN film_ids f ON f.film_key = w.film_key "
            "WHERE w.profile_id = ? AND f.tmdb_id IS NOT NULL",
            (profile_id,),
        )
        return {row[0] for row in rows}

    def watched_fetched_at(self, *, profile_id: int) -> float | None:
        rows = self._read("SELECT watched_fetched_at FROM profiles WHERE id = ?", (profile_id,))
        return rows[0][0] if rows else None
