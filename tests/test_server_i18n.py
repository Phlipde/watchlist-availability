"""Server texts in the profile's language: errors raised with t(), the feeds and the month labels."""

import datetime

import pytest

from watchlist_app import calendar, feed, i18n
from watchlist_app.store_profiles import _clean


def test_error_is_said_again_in_the_language():
    with pytest.raises(ValueError) as caught:
        _clean("", None)
    assert "printable" in i18n.localize(caught.value, "en")
    assert "Zeichen" in i18n.localize(caught.value, "de")


def test_feed_and_calendar_follow_the_language():
    change = {
        "change": "added",
        "provider": "Netflix",
        "title": "Heat",
        "year": 1995,
        "film_key": "k",
        "created": 0,
    }
    assert "ist jetzt bei Netflix" in feed.build_rss([change], "http://x", {"Netflix"}, "de")
    assert "is now on Netflix" in feed.build_rss([change], "http://x", {"Netflix"})
    costs = {"DE": {"Netflix": {"remind_on": "2026-12-24"}}}
    assert "Verlängerungs- oder Kündigungsdatum" in calendar.build_ics(costs, language="de")


def test_month_labels():
    day = datetime.date(2026, 12, 1)
    assert [i18n.month_label(day, lang) for lang in ("en", "de", "pl")] == [
        "Dec 2026",
        "Dez. 2026",
        "gru 2026",
    ]
