"""Store methods for "Vote with someone": a link, ten films, two people who like or skip each one.

A vote is transient (24 hours, never in a backup). Voter "a" made it, voter "b" is the first other
device that votes; each holds a secret key (a cookie). An expired vote is deleted when its link is opened,
all expired ones when a vote is made, and by the scheduler's daily clean-up.
"""

import hmac
import json
import secrets

from .store_base import StoreBase

VOTE_SECONDS = 24 * 3600
VOTERS = ("a", "b")


def _same(known: str | None, given: str | None) -> bool:
    # Bytes: a str compare raises TypeError for non-ASCII (see CLAUDE.md).
    return bool(known and given) and hmac.compare_digest(str(known).encode(), str(given).encode())


class VoteStore(StoreBase):
    def create_vote(self, films: list[dict], now: float, *, profile_id: int) -> dict:
        """A new vote over `films` (snapshots); returns {token, a_key, expires_at}."""
        token = secrets.token_urlsafe(18)  # 24 characters, the link's only secret
        a_key = secrets.token_urlsafe(18)
        expires = now + VOTE_SECONDS
        with self._lock, self._db:
            self._db.execute("DELETE FROM votes WHERE expires_at <= ?", (now,))
            self._db.execute(
                "INSERT INTO votes (token, profile_id, created_at, expires_at, films, choices, a_key)"
                " VALUES (?, ?, ?, ?, ?, ?, ?)",
                (token, profile_id, now, expires, json.dumps(films), json.dumps({"a": {}, "b": {}}), a_key),
            )
        return {"token": token, "a_key": a_key, "expires_at": expires}

    def count_votes(self, now: float, *, profile_id: int) -> int:
        """Open votes of the profile (a limit against a loop that makes thousands)."""
        rows = self._read(
            "SELECT count(*) FROM votes WHERE profile_id = ? AND expires_at > ?", (profile_id, now)
        )
        return rows[0][0]

    def get_vote(self, token: str, now: float) -> dict | None:
        """The vote of this link, or None when it is unknown or expired (an expired one is deleted)."""
        rows = self._read(
            "SELECT token, profile_id, created_at, expires_at, films, choices, a_key, b_key"
            " FROM votes WHERE token = ?",
            (token,),
        )
        if not rows:
            return None
        token, profile_id, created, expires, films, choices, a_key, b_key = rows[0]
        if expires <= now:
            self._write("DELETE FROM votes WHERE token = ?", (token,))
            return None
        return {
            "token": token,
            "profile_id": profile_id,
            "created_at": created,
            "expires_at": expires,
            "films": json.loads(films),
            "choices": json.loads(choices),
            "a_key": a_key,
            "b_key": b_key,
        }

    @staticmethod
    def voter_of(vote: dict, key: str | None) -> str | None:
        """'a' or 'b' for the holder of `key`, else None."""
        if _same(vote["a_key"], key):
            return "a"
        if _same(vote["b_key"], key):
            return "b"
        return None

    def claim_guest(self, token: str, now: float) -> str | None:
        """Make the caller voter "b" if nobody is yet; returns b's new key, or None when taken or gone."""
        key = secrets.token_urlsafe(18)
        cursor = self._write(
            "UPDATE votes SET b_key = ? WHERE token = ? AND b_key IS NULL AND expires_at > ?",
            (key, token, now),
        )
        return key if cursor.rowcount == 1 else None

    def set_choice(self, token: str, voter: str, tmdb_id: int, like: bool, now: float) -> dict | None:
        """Store one like/skip of a voter (changeable); returns the choices, None when the vote is gone."""
        if voter not in VOTERS:
            raise ValueError("Unknown voter.")
        with self._lock, self._db:  # read and write in one transaction: two phones vote at once
            row = self._db.execute(
                "SELECT choices FROM votes WHERE token = ? AND expires_at > ?", (token, now)
            ).fetchone()
            if row is None:
                return None
            choices = json.loads(row[0])
            choices.setdefault(voter, {})[str(tmdb_id)] = bool(like)
            self._db.execute("UPDATE votes SET choices = ? WHERE token = ?", (json.dumps(choices), token))
        return choices

    def delete_expired_votes(self, now: float) -> int:
        """Forget every vote past its 24 hours; returns how many."""
        return self._write("DELETE FROM votes WHERE expires_at <= ?", (now,)).rowcount
