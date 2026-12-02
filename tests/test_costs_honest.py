"""Costs are shown honestly: an unknown price is never 0, and the euro sign only where the euro is used."""

from watchlist_app import costs

FILMS = [
    {"key": "1", "title": "Heat", "providers": {"Netflix": ["flatrate"]}},
    {"key": "2", "title": "Alien", "providers": {"MUBI": ["flatrate"]}},
]


def test_services_without_a_price_are_counted_not_summed_as_zero():
    result = costs.overview(FILMS, ["Netflix", "MUBI"], {"Netflix": {"price": 10.0}})
    assert result["monthly_total"] == 10.0 and result["yearly_total"] == 120.0
    assert result["unpriced"] == 1  # MUBI: the page says "(1 without price)" next to the sum
    mubi = next(item for item in result["services"] if item["name"] == "MUBI")
    assert mubi["per_film"] is None and mubi["price"] is None


def test_no_prices_at_all_leaves_every_service_unpriced():
    result = costs.overview(FILMS, ["Netflix", "MUBI"], {})
    assert (result["monthly_total"], result["unpriced"]) == (0, 2)


def test_currency_symbol_only_for_the_euro():
    assert costs.currency("DE") == "€" and costs.currency("fr") == "€"
    assert costs.currency("US") == "" and costs.currency("GB") == "" and costs.currency(None) == ""
    card = {"type": "cancel", "name": "X", "films": 2, "price": 5, "loses_nothing": False}
    assert costs.cancel_hint([card], "") == "2 films only on X · cancelling saves 5.00/month"
