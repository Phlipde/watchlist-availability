"""Trends over months for the Stats page (watchlist_app/trends.py)."""

from watchlist_app.trends import WATCHLIST_ROW, coverage_counts, monthly_trends


def _row(day: str, films: int, only_here: int) -> dict:
    return {"day": day, "films": films, "only_here": only_here}


def test_coverage_counts_match_the_films_on_your_services_tile():
    results = [
        {"providers": {"Netflix with Ads": ["ads"]}},  # a plan of an own service counts
        {"providers": {"Netflix": ["rent"]}},  # renting on it does not
        {"providers": {"MUBI": ["flatrate"]}},  # not an own service
    ]
    unavailable = [
        {"providers": {}},
        {"providers": {}, "cinema_date": "2999-01-01"},
    ]  # coming soon: not counted
    assert coverage_counts(results, unavailable, ["Netflix"]) == (4, 1)


def test_monthly_trends_take_the_last_day_of_each_month():
    history = {
        WATCHLIST_ROW: [_row("2026-10-03", 90, 30), _row("2026-10-30", 100, 40), _row("2026-11-15", 110, 55)],
        "Netflix": [_row("2026-10-30", 50, 8), _row("2026-11-15", 60, 12)],
        "MUBI": [_row("2026-11-15", 10, 3)],  # one month only: no trend yet
        "Gone": [_row("2026-10-30", 5, 5), _row("2026-11-15", 5, 5)],  # no longer an own service
    }
    seen = [{"seen_on": "2026-11-02"}, {"seen_on": "2026-11-20"}, {"seen_on": None}]
    trends = monthly_trends(history, seen, ["Netflix", "MUBI"])
    assert trends["coverage"] == [
        {"label": "Oct 2026", "films": 100, "covered": 40, "percent": 40},
        {"label": "Nov 2026", "films": 110, "covered": 55, "percent": 50},
    ]
    assert trends["growth"] == [{"label": "Nov 2026", "added": 10, "seen": 2}]
    assert trends["busiest"] == 10
    assert trends["exclusives"] == [
        {"service": "Netflix", "months": [("Oct 2026", 8), ("Nov 2026", 12)], "now": 12, "peak": 12}
    ]


def test_one_month_is_not_a_trend():
    trends = monthly_trends({WATCHLIST_ROW: [_row("2026-11-01", 10, 0), _row("2026-11-20", 12, 0)]}, [], [])
    assert (trends["coverage"], trends["growth"], trends["months_recorded"]) == ([], [], 1)
    assert monthly_trends({}, [], ["Netflix"])["months_recorded"] == 0
