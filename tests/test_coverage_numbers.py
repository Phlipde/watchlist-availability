"""One truth for the coverage numbers: headline, bar, planner and "Not on your services" agree."""

import json
from pathlib import Path

from watchlist_app import base, costs


def film(title, **providers):
    return {"title": title, "key": title, "providers": providers}


def overview(films, unavailable=0):
    return costs.overview(films, ["Netflix", "Arte"], {}, unavailable=unavailable)


def test_headline_is_rounded_once_and_the_covered_segments_add_up_to_it():
    # 144 + 35 covered of 455 (as on the real data copy): 39.3 % -> 39, never 40 from the bar's rounding.
    films = (
        [film(f"n{i}", Netflix=["flatrate"]) for i in range(144)]
        + [film(f"a{i}", Arte=["free"]) for i in range(35)]
        + [film(f"r{i}", **{"Apple TV Store": ["rent"]}) for i in range(42)]
        + [film(f"d{i}", **{"Disney+": ["flatrate"]}) for i in range(211)]
    )
    coverage = overview(films, unavailable=23)["coverage"]
    shares = {item["id"]: item["share"] for item in coverage["segments"]}
    assert (coverage["covered"], coverage["total"], coverage["percent"]) == (179, 455, 39)
    assert shares["subscription"] + shares["free"] == coverage["percent"]
    assert sum(shares.values()) == 100


def test_the_planner_counts_against_the_same_whole_watchlist():
    result = overview(
        [film("A", Netflix=["flatrate"]), film("B", **{"Disney+": ["flatrate"]})], unavailable=2
    )
    assert result["plan"]["total"] == result["coverage"]["total"] == 4


def test_not_on_your_services_names_the_part_in_a_subscription_you_do_not_have():
    films = [
        film("A", Netflix=["flatrate"]),
        film("B", **{"Disney+": ["flatrate"]}),
        film("C", YouTube=["free"]),
        film("D", **{"Apple TV Store": ["buy"]}),
    ]
    coverage = overview(films, unavailable=1)["coverage"]
    other = next(item["films"] for item in coverage["segments"] if item["id"] == "other")
    assert coverage["other"] == {"subscription": 1, "free": 1, "buy": 1, "none": 1}
    assert other == sum(coverage["other"].values())


def test_whole_percents_can_share_out_a_part():
    assert costs.whole_percents([144, 35], 39) == [31, 8]


def test_subscriptions_counts_match_the_stats_page():
    # The same data set is checked against the stats page in tests/js/statistics.test.mjs.
    case = json.loads((Path(__file__).parent / "count_agreement_cases.json").read_text(encoding="utf-8"))
    counts = base.base_counts(case, today=case["today"])
    coverage = costs.overview(case["results"], case["subscriptions"], {}, counts["not_available"])["coverage"]
    films = {item["id"]: item["films"] for item in coverage["segments"]}
    expected = case["expected"]
    assert (counts["watchlist"], counts["coming_soon"]) == (expected["watchlist"], expected["coming_soon"])
    assert (coverage["total"], coverage["covered"]) == (expected["watchlist"], expected["covered"])
    assert (films["rent"], films["other"]) == (expected["rent_only"], expected["not_on_your_services"])
