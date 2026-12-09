"""Login mode behind Cloudflare Access (docs/PLAN-server-freunde.md, F1).

Off unless WATCHLIST_CF_TEAM_DOMAIN and WATCHLIST_CF_AUD are set; then every request needs a valid
Cf-Access-Jwt-Assertion, the profile comes only from the e-mail in that token, and friends who are not
in WATCHLIST_ADMIN_EMAILS see and change only their own profile.
"""

import hmac
import os
import secrets

import jwt
from flask import request

from watchlist_app import config
from watchlist_app.store import Store
from watchlist_app.store_schema import FEED_TOKEN_SETTING

TOKEN_HEADER = "Cf-Access-Jwt-Assertion"

# Reached without a token: the Docker healthcheck calls it from inside the container.
PUBLIC = frozenset({"health"})
# Read by calendar apps, feed readers, Homepage and Home Assistant, which cannot sign in: ?token=<the
# profile's feed token> opens them (also in login mode; Cloudflare Access needs a Bypass rule for them).
FEEDS = frozenset({"calendar_feed", "rss_feed", "tile", "sensors"})
# "Vote with someone" (web/api_vote.py): the link's token is the key and the person who opens it may
# have no profile. In login mode they still need a valid Access token; no profile is chosen for them.
VOTE = frozenset({"vote_page", "vote_status", "cast_vote"})
# Only an admin may call these: other people's profiles, data shared by everyone, developer tools.
# Every endpoint not listed here or in PUBLIC works on the caller's own profile (Together: also on
# profiles that agreed, see common.together_partners);
# tests/web/test_auth.py fails when a new endpoint is in neither set and not in OWN.
ADMIN = frozenset(
    {
        "add_profile",
        "rename_profile",
        "delete_profile",
        "choose_profile",
        "profiles_page",
        "restore_backup",
        "list_matches",
        "search_matches",
        "correct_match",
        "reset_match",
        "matches_page",
        "tmdb_test",
        "dev_ui",
    }
)
OWN = frozenset(
    {
        "tonight",
        "watchlist",
        "settings_page",
        "services_page",
        "status_page",
        "about_page",
        "stats_page",
        "seen_page",
        "subscriptions_page",
        "service_worker",
        "manifest",
        "static",
        "abroad",
        "download_backup",
        "film_changes",
        "list_favorites",
        "add_favorite",
        "update_favorite",
        "remove_favorite",
        "other_film",
        "own_watchlist",
        "add_to_watchlist",
        "preview_watchlist_import",
        "import_watchlist",
        "preview_seen_import",
        "import_seen",
        "remove_from_watchlist",
        "film_countries",
        "list_flags",
        "list_seen",
        "add_seen",
        "remove_seen",
        "set_flag",
        "clear_flag",
        "greyed_out",
        "reset_greyed_out",
        "latest_result",
        "notify_test",
        "list_profiles",
        "start_scan",
        "scan_status",
        "cancel_scan",
        "search_other_films",
        "sensors",
        "get_settings",
        "put_settings",
        "get_status",
        "calendar_feed",
        "rss_feed",
        "tile",
        "create_vote",  # Together members as in together_result
        "together_result",  # a friend only with profiles that agreed (common.together_partners)
    }
)

_clients: dict[str, jwt.PyJWKClient] = {}


def _team() -> str:
    team = os.getenv("WATCHLIST_CF_TEAM_DOMAIN", "").strip().rstrip("/")
    return team if not team or team.startswith("https://") else f"https://{team}"


def enabled() -> bool:
    # Either one set is enough: a half-filled config then refuses every token instead of running open.
    return config.login_mode()


def verified_email(token: str | None) -> str | None:
    """The e-mail of a token signed by our Access team for our application, else None (fail closed)."""
    if not token:
        return None
    team, audience = _team(), os.getenv("WATCHLIST_CF_AUD", "").strip()
    if not team or not audience:
        return None
    # The keys come from our own team only, never from an address inside the token; PyJWKClient picks by kid.
    client = _clients.setdefault(team, jwt.PyJWKClient(f"{team}/cdn-cgi/access/certs", timeout=5))
    try:
        claims = jwt.decode(
            token,
            client.get_signing_key_from_jwt(token).key,
            algorithms=["RS256"],
            audience=audience,
            issuer=team,
            options={"require": ["exp", "iss", "aud"]},
            leeway=30,
        )
    except jwt.PyJWTError:  # bad signature, wrong team or app, expired, or the keys could not be fetched
        return None
    email = claims.get("email")
    return email.strip().lower() if isinstance(email, str) and email.strip() else None


def is_admin(email: str) -> bool:
    return config.is_admin_email(email)


def feed_token(store: Store, profile_id: int) -> str:
    """The profile's feed secret, made on first use."""
    token = store.get_profile_setting(FEED_TOKEN_SETTING, profile_id=profile_id)
    if not token:
        token = secrets.token_urlsafe(24)
        store.set_profile_setting(FEED_TOKEN_SETTING, token, profile_id=profile_id)
    return token


def feed_owner(store: Store, profiles: list[dict], token: str | None) -> dict | None:
    """The profile whose feed token this is, else None."""
    if not token:
        return None
    for profile in profiles:
        known = store.get_profile_setting(FEED_TOKEN_SETTING, profile_id=profile["id"])
        if known and hmac.compare_digest(
            known.encode(), token.encode()
        ):  # bytes: a str compare refuses non-ASCII
            return profile
    return None


def bearer_token() -> str | None:
    """The token of an `Authorization: Bearer <token>` header (Home Assistant), else None."""
    header = request.headers.get("Authorization", "")
    return header[7:].strip() if header.lower().startswith("bearer ") else None
