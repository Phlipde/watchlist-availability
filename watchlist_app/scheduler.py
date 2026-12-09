"""Automatic scans on a schedule."""

import logging
import os
import threading
import time

import requests

from . import config, tmdb
from .backups import write_daily_backup
from .notifications import run_notifications
from .scan_service import ScanService
from .settings import AppSettings
from .store import Store
from .store_schema import LAST_SEEN_SETTING

# TMDB allows a cache of 6 months; films are forgotten after 5 to stay clear of it.
FILM_MAX_AGE_SECONDS = 150 * 24 * 3600


def active_days() -> int:
    """WATCHLIST_SCAN_ACTIVE_DAYS: scan only profiles opened in that many days (0 = all, the default)."""
    try:
        return max(int(os.getenv("WATCHLIST_SCAN_ACTIVE_DAYS", "0")), 0)
    except ValueError:
        return 0


def ping_healthcheck(suffix: str = "") -> None:
    """Tell WATCHLIST_HEALTHCHECK_URL (healthchecks.io, Uptime Kuma push) that the day's backup ran.

    No ping for a day means the app or its backup is down; "/fail" reports a failed backup at once.
    """
    url = os.getenv("WATCHLIST_HEALTHCHECK_URL", "").strip()
    if not url:
        return
    try:
        requests.get(url.rstrip("/") + suffix, timeout=10)
    except requests.RequestException:  # a dead check service must not stop the scans
        logging.warning("The health check ping failed")


def back_up(store: Store) -> None:
    """Write the daily backup; ping the health check once a day when it worked, at once when not."""
    try:
        written = write_daily_backup(store, config.data_dir() / "backups")
    except Exception:  # a full disk must not stop the scans
        logging.exception("Daily backup failed")
        ping_healthcheck("/fail")
        return
    if written:
        ping_healthcheck()


CHECK_SECONDS = 60
RETRY_SECONDS = 60 * 60


def next_scan_at(store: Store, settings: AppSettings) -> float | None:
    """When the next automatic scan of the settings' profile is due, or None if it is never scanned.

    The interval is global; a profile other than the first needs a Letterboxd name (no CSV fallback).
    """
    interval = settings.scan_interval_hours
    if interval <= 0 or (settings.profile_id != 1 and not settings.letterboxd_username):
        return None
    days = active_days()
    if days:  # a friend who has not opened the app lately costs no TMDB requests
        seen = store.get_profile_setting(LAST_SEEN_SETTING, profile_id=settings.profile_id)
        if seen is None or float(seen) < time.time() - days * 86400:
            return None
    # Never more often than once a day.
    created = store.latest_scan_created(settings.country, profile_id=settings.profile_id)
    return (created or 0) + max(interval, 24) * 3600


def run_due_scan(store: Store, settings: AppSettings, service: ScanService, now: float | None = None) -> bool:
    """Start the scan of the first profile that is due, one scan at a time. Returns True if it started one."""
    now = now if now is not None else time.time()
    if not settings.tmdb_api_key or service.is_running() or tmdb.limit_reached():
        return False
    for profile in store.list_profiles():
        profile_settings = settings.for_profile(profile["id"])
        due = next_scan_at(store, profile_settings)
        if due is None or now < due:
            continue
        # After a failed automatic scan, wait before trying this profile again.
        if any(
            job["trigger"] == "schedule" and now - job["started_at"] < RETRY_SECONDS
            for job in store.list_jobs(limit=10, profile_id=profile["id"])
        ):
            continue
        service.start(profile_settings.country, trigger="schedule", profile_id=profile["id"])
        return True
    return False


def start_scheduler(store: Store, settings: AppSettings, service: ScanService) -> threading.Thread:
    """Check once a minute in the background whether a scan is due."""

    def loop() -> None:
        purged_at = 0.0
        while True:
            if time.time() - purged_at > 24 * 3600:
                purged_at = time.time()
                try:
                    store.purge_old_films(purged_at - FILM_MAX_AGE_SECONDS)
                except Exception:  # a locked database must not stop the scans
                    logging.exception("Purging old film data failed")
                try:
                    store.delete_expired_votes(purged_at)  # "Vote with someone" links last 24 hours
                except Exception:
                    logging.exception("Deleting expired votes failed")
            try:
                run_due_scan(store, settings, service)
            except Exception:  # the schedule must survive a failed check
                logging.exception("Scheduled scan check failed")
            for profile in store.list_profiles():
                try:
                    run_notifications(store, settings.for_profile(profile["id"]))
                except Exception:  # a broken target must not stop the scans or the other profiles
                    logging.exception("Notification check failed for profile %s", profile["id"])
            back_up(store)
            time.sleep(CHECK_SECONDS)

    thread = threading.Thread(target=loop, name="watchlist-scheduler", daemon=True)
    thread.start()
    return thread
