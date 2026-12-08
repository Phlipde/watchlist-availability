"""The daily backup pings WATCHLIST_HEALTHCHECK_URL: once when written, "/fail" when it breaks."""

import requests

from watchlist_app import scheduler
from watchlist_app.store import Store


def _record(monkeypatch, tmp_path):
    calls: list[str] = []
    monkeypatch.setenv("WATCHLIST_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("WATCHLIST_HEALTHCHECK_URL", "https://hc.example/abc/")
    monkeypatch.setattr(scheduler.requests, "get", lambda url, timeout: calls.append(url))
    return calls


def test_the_check_is_pinged_once_a_day(monkeypatch, tmp_path):
    calls = _record(monkeypatch, tmp_path)
    store = Store(":memory:")
    scheduler.back_up(store)
    scheduler.back_up(store)  # today's backup exists: no second ping
    assert calls == ["https://hc.example/abc"]


def test_a_failed_backup_pings_fail(monkeypatch, tmp_path):
    calls = _record(monkeypatch, tmp_path)

    def broken(*args):
        raise OSError("disk full")

    monkeypatch.setattr(scheduler, "write_daily_backup", broken)
    scheduler.back_up(Store(":memory:"))
    assert calls == ["https://hc.example/abc/fail"]


def test_no_url_no_ping_and_a_dead_service_is_harmless(monkeypatch, tmp_path):
    calls = _record(monkeypatch, tmp_path)
    monkeypatch.delenv("WATCHLIST_HEALTHCHECK_URL")
    scheduler.back_up(Store(":memory:"))
    assert calls == []

    def down(url, timeout):
        raise requests.ConnectionError("down")

    monkeypatch.setenv("WATCHLIST_HEALTHCHECK_URL", "https://hc.example/abc")
    monkeypatch.setattr(scheduler.requests, "get", down)
    scheduler.ping_healthcheck()  # logs a warning, raises nothing
