"""Messages about changes: a favorite left a service, a film is new or no longer free,
a renewal date is near, a weekly summary.

The target (ntfy, Gotify or a webhook) is chosen on the settings page. At most one message goes out per
day, nothing between 22:00 and 08:00 (events wait), and the secret token never leaves the database
(it is not part of a backup).
"""

import datetime
import functools
import ipaddress
import json
import logging
import socket
import time
from typing import Any
from urllib.parse import urlsplit

import requests

from . import config, costs
from .i18n import plural, t
from .settings import DEFAULT_NOTIFY_EVENTS, AppSettings
from .store import Store

KINDS = ("ntfy", "gotify", "webhook")
EVENTS = ("favorite_gone", "deadline", "weekly", "new_available", "now_paid")
DEFAULT_EVENTS = DEFAULT_NOTIFY_EVENTS
QUIET_FROM, QUIET_TO = 22, 8
DAY = 24 * 3600
STATE_KEY = "notify_state"
TIMEOUT_SECONDS = 10


def in_quiet_hours(now: float) -> bool:
    hour = datetime.datetime.fromtimestamp(now).hour
    return hour >= QUIET_FROM or hour < QUIET_TO


def _state(store: Store, profile_id: int) -> dict[str, Any]:
    try:
        state = json.loads(store.get_profile_setting(STATE_KEY, profile_id=profile_id) or "{}")
    except ValueError:
        state = {}
    return state if isinstance(state, dict) else {}


def check_public(url: str) -> None:
    """Refuse an address in a private network (home router, the server itself, a cloud metadata service).

    shortcut: the name is resolved here and again by requests, so a DNS answer that changes in between
    (rebinding) slips through; pin the checked IP when friends are not trusted at all.
    """
    host = urlsplit(url).hostname
    if not host:
        raise requests.exceptions.InvalidURL(t("The notification address has no host name."))
    try:
        addresses = {info[4][0] for info in socket.getaddrinfo(host, None)}
    except OSError:
        raise requests.exceptions.ConnectionError(
            t("The host {host} could not be found.", host=host)
        ) from None
    for address in addresses:
        ip = ipaddress.ip_address(str(address).split("%")[0])
        if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
            ip = ip.ipv4_mapped
        if not ip.is_global:
            raise requests.exceptions.InvalidURL(t("The notification address points into a private network."))


def send(
    kind: str,
    url: str,
    token: str,
    title: str,
    body: str,
    click: str | None = None,
    *,
    public_only: bool = False,
) -> None:
    """One message to the chosen target. Raises requests.RequestException when it cannot be delivered.

    public_only (a friend in login mode): no private addresses, and no redirects that could lead to one.
    """
    if public_only:
        check_public(url)
    post = functools.partial(requests.post, timeout=TIMEOUT_SECONDS, allow_redirects=not public_only)
    if kind == "ntfy":
        headers = {"Title": title}
        if click:
            headers["Click"] = click
        if token:
            headers["Authorization"] = f"Bearer {token}"
        response = post(url, data=body.encode("utf-8"), headers=headers)
    elif kind == "gotify":
        response = post(
            url.rstrip("/") + "/message",
            params={"token": token},
            json={"title": title, "message": body, "priority": 5},
        )
    else:
        response = post(url, json={"title": title, "message": body, "url": click})
    response.raise_for_status()


def build_message(
    store: Store, settings: AppSettings, since: float, now: float, base_url: str = ""
) -> dict | None:
    """What happened since `since` that the user wants to hear about, as one message (or None)."""
    events = settings.notify_events
    country = settings.country
    own = set(settings.subscriptions(country))
    favorites = {
        favorite["key"]: favorite["title"]
        for favorite in store.list_favorites(profile_id=settings.profile_id)
    }
    changes = [
        change
        for change in store.recent_changes(country, since, profile_id=settings.profile_id)
        if change["provider"] in own
    ]
    lines: list[str] = []
    click = None
    language = settings.language or "en"
    if events["favorite_gone"]:
        gone = sorted(
            {
                (change["title"], change["provider"])
                for change in changes
                if change["change"] == "removed" and change["film_key"] in favorites
            }
        )
        lines += [
            t("{title} left {provider}", language, title=title, provider=provider) for title, provider in gone
        ]
        if gone:
            click = f"{base_url}/watchlist?changes=removed" if base_url else None
    if events["now_paid"]:
        paid = sorted(
            {(change["title"], change["provider"]) for change in changes if change["change"] == "now_paid"}
        )
        lines += [
            t("{title} is no longer free on {provider}", language, title=title, provider=provider)
            for title, provider in paid[:10]
        ]
        if len(paid) > 10:
            lines.append(t("… and {count} more", language, count=len(paid) - 10))
    if events["new_available"]:
        new = sorted(
            {
                (change["title"], change["change"], change["provider"])
                for change in changes
                if change["change"] in ("added", "now_free")
            }
        )
        for title, kind, provider in new[:10]:
            if kind == "added":
                lines.append(t("{title} is new on {provider}", language, title=title, provider=provider))
            else:
                lines.append(t("{title} is now free on {provider}", language, title=title, provider=provider))
        if len(new) > 10:
            lines.append(t("… and {count} more", language, count=len(new) - 10))
    if events["deadline"]:
        today = datetime.date.fromtimestamp(now)
        sent = set(_state(store, settings.profile_id).get("deadlines", []))
        for item in costs.upcoming_deadlines(settings.costs(country), today, days=3):
            marker = f"{item['name']}|{item['date']}|{1 if item['days'] <= 1 else 3}"
            if item["days"] in (1, 3) and marker not in sent:
                lines.append(
                    plural(
                        item["days"],
                        language,
                        one="{name}: renewal or cancellation date in {n} day",
                        other="{name}: renewal or cancellation date in {n} days",
                        name=item["name"],
                    )
                )
                if (
                    base_url and not click
                ):  # a favorite that left wins; else the tap opens the subscriptions page
                    click = f"{base_url}/subscriptions"
    if not lines:
        return None
    return {"title": "Watchlist Availability", "body": "\n".join(lines), "click": click}


def weekly_message(store: Store, settings: AppSettings, now: float) -> dict:
    """Friday summary: what became available and what left in the last 7 days on the own services."""
    own = set(settings.subscriptions(settings.country))
    changes = [
        c
        for c in store.recent_changes(settings.country, now - 7 * DAY, profile_id=settings.profile_id)
        if c["provider"] in own
    ]
    added = sorted({c["title"] for c in changes if c["change"] == "added"})
    removed = sorted({c["title"] for c in changes if c["change"] == "removed"})
    language = settings.language or "en"

    def names(titles: list[str]) -> str:
        return ", ".join(titles[:5]) + (" …" if len(titles) > 5 else "")

    lines = [
        t("New on your services: {count} ({titles})", language, count=len(added), titles=names(added))
        if added
        else t("New on your services: {count}", language, count=0),
        t("Gone: {count} ({titles})", language, count=len(removed), titles=names(removed))
        if removed
        else t("Gone: {count}", language, count=0),
    ]
    return {"title": t("Your week", language), "body": "\n".join(lines), "click": None}


def run_notifications(
    store: Store, settings: AppSettings, now: float | None = None, base_url: str = ""
) -> bool:
    """Send what is due: the weekly summary on Friday from 17:00, otherwise the events since the last check.

    Returns True when a message went out. Failures are logged and retried at the next check.
    """
    now = now if now is not None else time.time()
    kind, url = settings.notify_kind, settings.notify_url
    if not kind or not url or in_quiet_hours(now):
        return False
    state = _state(store, settings.profile_id)
    if now - state.get("last_sent", 0) < DAY:
        return False
    local = datetime.datetime.fromtimestamp(now)
    week = local.strftime("%G-%V")
    message = None
    if (
        settings.notify_events["weekly"]
        and local.weekday() == 4
        and local.hour >= 17
        and state.get("weekly") != week
    ):
        message = weekly_message(store, settings, now)
        state["weekly"] = week
    else:
        message = build_message(store, settings, state.get("checked", now - DAY), now, base_url)
    if message is None:
        state["checked"] = now
        store.set_profile_setting(STATE_KEY, json.dumps(state), profile_id=settings.profile_id)
        return False
    try:
        owner = next((p["email"] for p in store.list_profiles() if p["id"] == settings.profile_id), None)
        public_only = config.login_mode() and not config.is_admin_email(owner)
        send(
            kind,
            url,
            settings.notify_token,
            message["title"],
            message["body"],
            message.get("click"),
            public_only=public_only,
        )
    except requests.RequestException:
        logging.exception("Could not send the notification")
        return False
    state.update(last_sent=now, checked=now)
    sent = state.setdefault("deadlines", [])
    today = datetime.date.fromtimestamp(now)
    for item in costs.upcoming_deadlines(settings.costs(settings.country), today, days=3):
        if item["days"] in (1, 3):
            sent.append(f"{item['name']}|{item['date']}|{1 if item['days'] <= 1 else 3}")
    state["deadlines"] = sent[-200:]
    store.set_profile_setting(STATE_KEY, json.dumps(state), profile_id=settings.profile_id)
    return True
