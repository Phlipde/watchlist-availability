"""The data behind the "Keep, cancel or try?" card and the rent-only link on /subscriptions."""

from watchlist_app import costs


def film(title, **providers):
    return {"key": title, "title": title, "year": 2000, "providers": providers}


FILMS = [
    film("Alien", Netflix=["flatrate"]),
    film("Heat", Netflix=["flatrate"], MUBI=["flatrate"]),
    film("Kes", **{"Apple TV Store": ["rent", "buy"], "Rakuten TV": ["rent"]}),
    film("Ran", **{"Disney+": ["flatrate"], "Amazon Video": ["rent"]}),  # not rent only: Disney+ streams it
    film("Zed", **{"Google Play": ["buy"]}),  # buy only: not rented anywhere
]


def test_rent_shops_are_the_shops_renting_the_rent_only_films():
    result = costs.overview(FILMS, ["Netflix"], {})
    assert [item["title"] for item in result["rent_only"]] == ["Kes"]
    assert result["rent_shops"] == ["Apple TV Store", "Rakuten TV"]


def test_no_rent_only_film_means_no_shop():
    assert costs.overview(FILMS[:2], ["Netflix"], {})["rent_shops"] == []


def test_the_cancel_card_saves_only_your_share_of_a_shared_account():
    prices = {"MUBI": {"price": 10.0, "shared": 2}, "Netflix": {"price": 12.0}}
    card = costs.overview(FILMS, ["Netflix", "MUBI"], prices)["recommendations"][0]
    assert (card["type"], card["name"], card["price"], card["own_share"]) == ("cancel", "MUBI", 10.0, 5.0)


def test_without_a_price_the_cancel_card_has_no_saving():
    card = costs.overview(FILMS, ["Netflix", "MUBI"], {})["recommendations"][0]
    assert (card["type"], card["own_share"], card["based_on"]) == ("cancel", None, "count")
