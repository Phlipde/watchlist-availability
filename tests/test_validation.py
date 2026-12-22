from watchlist_app import validation


def test_similar_ids_keep_only_plain_tmdb_ids():
    film = validation.clean_film({"title": "Heat", "similar_ids": [11, "12", True, -3, 13, 10**12]})
    assert film["similar_ids"] == [11, 13]
    assert validation.clean_film({"title": "Heat", "similar_ids": "11"})["similar_ids"] == []


def test_language_and_countries_are_codes():
    film = validation.clean_film(
        {"title": "Heat", "original_language": "<i>", "origin_countries": ["JP", "jp", "<b>", 3]}
    )
    assert (film["original_language"], film["origin_countries"]) == (None, ["JP"])
    assert validation.clean_film({"title": "Heat", "original_language": "ja"})["original_language"] == "ja"


def test_release_fields_are_checked():
    film = validation.clean_film(
        {"title": "Heat", "certification": "12", "cinema_date": "2026-03-05", "home_date": "<b>soon</b>"}
    )
    assert (film["certification"], film["cinema_date"], film["home_date"]) == ("12", "2026-03-05", None)


def test_original_title_is_plain_text():
    film = validation.clean_film({"title": "Heat", "original_title": "Heat <b>"})
    assert film["original_title"] == "Heat <b>"  # kept as text; the page escapes it


def test_imdb_id_and_buy_offers_are_checked():
    film = validation.clean_film(
        {"title": "Heat", "imdb_id": "tt0113277", "providers": {"Amazon": ["buy", "rent", "<b>"]}}
    )
    assert film["imdb_id"] == "tt0113277"
    assert film["providers"] == {"Amazon": ["buy", "rent"]}
    assert validation.clean_film({"title": "Heat", "imdb_id": "javascript:1"})["imdb_id"] is None


def test_offer_type_changes_survive_a_backup():
    change = {"country": "DE", "created": 100, "film_key": "1", "title": "Heat", "provider": "Arte"}
    assert validation.clean_change({**change, "change": "now_paid"}, now=200)["change"] == "now_paid"
    assert validation.clean_change({**change, "change": "now_free"}, now=200)["change"] == "now_free"
    assert validation.clean_change({**change, "change": "renamed"}, now=200) is None


def test_titles_keep_app_languages_and_text_only():
    film = validation.clean_film({"title": "Heat", "titles": {"de": "Heat – Der Film", "xx": "No", "pl": 3}})
    assert film["titles"] == {"de": "Heat – Der Film"}
    assert validation.clean_film({"title": "Heat", "titles": "de"})["titles"] == {}
