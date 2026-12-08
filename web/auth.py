"""Login mode behind Cloudflare Access (docs/PLAN-server-freunde.md, F1).

Off unless WATCHLIST_CF_TEAM_DOMAIN and WATCHLIST_CF_AUD are set; then every request needs a valid
Cf-Access-Jwt-Assertion, the profile comes only from the e-mail in that token, and friends who are not
in WATCHLIST_ADMIN_EMAILS see and change only their own profile.
"""

import os

import jwt

TOKEN_HEADER = "Cf-Access-Jwt-Assertion"

# Reached without a token: the Docker healthcheck calls it from inside the container.
PUBLIC = frozenset({"health"})
# Only an admin may call these: other people's profiles, data shared by everyone, developer tools.
# Together waits for consent (F5). Every endpoint not listed here or in PUBLIC works on the caller's
# own profile; tests/web/test_auth.py fails when a new endpoint is in neither set and not in OWN.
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
        "together_result",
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
        "film_countries",
        "list_flags",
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
    }
)

_clients: dict[str, jwt.PyJWKClient] = {}


def _team() -> str:
    team = os.getenv("WATCHLIST_CF_TEAM_DOMAIN", "").strip().rstrip("/")
    return team if not team or team.startswith("https://") else f"https://{team}"


def enabled() -> bool:
    # Either one set is enough: a half-filled config then refuses every token instead of running open.
    return bool(_team() or os.getenv("WATCHLIST_CF_AUD", "").strip())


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
    admins = {part.strip().lower() for part in os.getenv("WATCHLIST_ADMIN_EMAILS", "").split(",")}
    return email in admins - {""}
