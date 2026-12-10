"""Translations: the Python helpers and the catalogs against the texts the code asks for."""

import json
import sys
from pathlib import Path

import pytest

from watchlist_app import i18n

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import i18n_check  # noqa: E402

# Files whose texts must all be in German. Add a file here once its area is translated.
GERMAN_COMPLETE = {
    "templates/partials/header.html",
    "templates/partials/page-nav.html",
    "templates/partials/scan-status.html",
    "templates/partials/country-picker.html",
    "static/js/scan-flow.js",
    "static/js/scans.js",
    "static/js/problems.js",
    "static/js/country-hint.js",
    "static/js/country-picker.js",
    "templates/about.html",
    "templates/status.html",
    "templates/not-found.html",
    "templates/tile.html",
    "templates/partials/base_extra.html",
    "static/js/copy-link.js",
    "static/js/search.js",
    "static/js/search-match.js",
    "static/js/recent.js",
    "static/js/own-list.js",
    "templates/stats.html",
    "templates/partials/statistics.html",
    "static/js/stats-page.js",
    "static/js/stats-sections.js",
    "static/js/stats-compute.js",
    "static/js/statistics.js",
    "static/js/changes-tab.js",
    "templates/subscriptions.html",
    "static/js/subscriptions.js",
    "static/js/deadlines.js",
    "static/js/service-table.js",
    "static/js/service-table-view.js",
    "templates/partials/tonight.html",
    "templates/vote.html",
    "static/js/tonight-page.js",
    "static/js/events.js",
    "static/js/pick.js",
    "static/js/vote.js",
    "static/js/vote-page.js",
    "static/js/plan-page.js",
    "templates/partials/modals.html",
    "static/js/drawer.js",
    "static/js/film-details.js",
    "static/js/film-meta.js",
    "static/js/film-flags.js",
    "static/js/compare.js",
    "static/js/booking-sheet.js",
    "static/js/rating.js",
    "static/js/owners.js",
    "static/js/favorites.js",
    "watchlist_app/calendar.py",
    "watchlist_app/cost_settings.py",
    "watchlist_app/feed.py",
    "watchlist_app/letterboxd.py",
    "watchlist_app/list_import.py",
    "watchlist_app/matches.py",
    "watchlist_app/notifications.py",
    "watchlist_app/scan_run.py",
    "watchlist_app/scan_service.py",
    "watchlist_app/settings.py",
    "watchlist_app/store_backup.py",
    "watchlist_app/store_profiles.py",
    "watchlist_app/tmdb.py",
    "web/api_data.py",
    "web/api_scan.py",
    "web/api_search.py",
    "web/api_vote.py",
    "web/common.py",
    "web/feeds.py",
    "web/pages.py",
    "web/routes.py",
    "templates/settings.html",
    "templates/partials/settings-nav.html",
    "templates/services.html",
    "templates/matches.html",
    "templates/profiles.html",
    "static/js/settings.js",
    "static/js/settings-nav.js",
    "static/js/services.js",
    "static/js/service-picker.js",
    "static/js/matches.js",
    "static/js/profiles.js",
    "static/js/data-tools.js",
    "static/js/exports.js",
    "templates/index.html",
    "templates/partials/results.html",
    "templates/partials/result-tools.html",
    "templates/partials/film-filters.html",
    "static/js/app.js",
    "static/js/filterbar.js",
    "static/js/filter-panels.js",
    "static/js/filters.js",
    "static/js/filtering.js",
    "static/js/rendering.js",
    "static/js/saved-views.js",
    "static/js/link-filters.js",
    "static/js/bulk-select.js",
    "static/js/keyboard-nav.js",
    "static/js/phone-sheet.js",
    "static/js/bar-fit.js",
    "static/js/together-grid.js",
    "static/js/abroad.js",
    "static/js/moods.js",
    "static/js/keyword.js",
    "static/js/catalog.js",
    "static/js/logo-stack.js",
    "static/js/bestway.js",
    "static/js/state.js",
    "templates/seen.html",
    "static/js/seen-page.js",
    "static/js/seen.js",
    "static/js/seen-archive.js",
}


@pytest.fixture(scope="module")
def used():
    return i18n_check.collect()


@pytest.mark.parametrize("language", i18n_check.languages())
def test_catalog_has_no_errors(language, used):
    """Valid JSON, no key translated differently in two area files, same placeholders, right plural forms."""
    assert i18n_check.check_language(language, used)["errors"] == []


@pytest.mark.parametrize("language", i18n_check.languages())
def test_catalog_has_no_unused_entries(language, used):
    assert i18n_check.check_language(language, used)["unused"] == []


def test_german_is_complete_for_the_translated_files(used):
    missing = i18n_check.check_language("de", used)["missing"]
    assert {key: files & GERMAN_COMPLETE for key, files in missing.items() if files & GERMAN_COMPLETE} == {}


def test_polish_gaps_are_only_reported(used):
    missing = i18n_check.check_language("pl", used)["missing"]
    if missing:
        print(f"pl: {len(missing)} texts not translated yet (not reviewed, so only a warning)")


def test_languages_have_catalog_folders():
    assert set(i18n_check.languages()) == set(i18n.LANGUAGES) - {i18n.DEFAULT_LANGUAGE}


def test_checker_finds_broken_catalogs(tmp_path):
    (tmp_path / "de").mkdir()
    (tmp_path / "de" / "a.json").write_text('{"Hello {name}": "Hallo {nam}", "Bye": "Tschüss"}', "utf-8")
    (tmp_path / "de" / "b.json").write_text(
        '{"Bye": "Ciao", "plural:{n} films": {"one": "{n} Film"}}', "utf-8"
    )
    (tmp_path / "de" / "c.json").write_text("{not json", "utf-8")
    result = i18n_check.check_language("de", {"Hello {name}": {"x.html"}, "Missing": {"y.js"}}, tmp_path)
    text = "\n".join(result["errors"])
    assert "placeholders" in text and "translated differently" in text and "invalid JSON" in text
    assert "form 'other' is missing" in text
    assert result["missing"] == {"Missing": {"y.js"}}
    assert result["unused"] == ["Bye", "plural:{n} films"]


def test_collect_reads_literal_calls(tmp_path):
    (tmp_path / "templates").mkdir()
    (tmp_path / "static" / "js").mkdir(parents=True)
    (tmp_path / "templates" / "a.html").write_text(
        """{{ t("Clear filters") }} {{ t('It\\'s {n}', n=1) }}"""
        """ {{ plural(n, one="{n} film", other="{n} films") }}""",
        "utf-8",
    )
    (tmp_path / "static" / "js" / "b.js").write_text(
        "t(`Hi ${name}`); t('Saved'); format('x'); plural(n, {one: '{n} day', other: '{n} days'});", "utf-8"
    )
    keys = i18n_check.collect(tmp_path)
    assert set(keys) == {"Clear filters", "It's {n}", "plural:{n} films", "Saved", "plural:{n} days"}


def test_t_falls_back_to_english_and_fills_placeholders():
    assert i18n.t("Settings", "de") == "Einstellungen"
    assert i18n.t("Settings", "en") == "Settings"
    assert i18n.t("A text nobody translated", "de") == "A text nobody translated"
    assert i18n.t("Switch to {country}", "de", country="PL") == "Zu PL wechseln"
    assert i18n.t("Keep {country}", "xx", country="DE") == "Keep DE"
    assert i18n.t("{a} and {b}", "en", a=1) == "1 and {b}"


@pytest.mark.parametrize(
    ("count", "category"),
    [(1, "one"), (2, "few"), (4, "few"), (5, "many"), (12, "many"), (22, "few"), (25, "many")],
)
def test_polish_plural_categories(count, category):
    assert i18n.plural_category(count, "pl") == category


def test_plural_uses_the_catalog_forms(monkeypatch):
    entries = {
        "plural:{n} films": {
            "one": "{n} film",
            "few": "{n} filmy",
            "many": "{n} filmów",
            "other": "{n} filmu",
        }
    }
    monkeypatch.setattr(i18n, "catalog", lambda language: entries if language == "pl" else {})
    assert [i18n.plural(n, "pl", one="{n} film", other="{n} films") for n in (1, 3, 13, 22)] == [
        "1 film",
        "3 filmy",
        "13 filmów",
        "22 filmy",
    ]
    assert i18n.plural(1, "en", one="{n} film", other="{n} films") == "1 film"
    assert i18n.plural(0, "de", one="{n} film", other="{n} films") == "0 films"


def test_pick_language_from_accept_language():
    assert i18n.pick_language("de-DE,de;q=0.9,en;q=0.8") == "de"
    assert i18n.pick_language("fr-FR, pl;q=0.5, de;q=0.7") == "de"
    assert i18n.pick_language("fr, es") == "en"
    assert i18n.pick_language("de;q=0, pl") == "pl"
    assert i18n.pick_language(None) == "en"
    assert i18n.pick_language("de;q=abc") == "en"


def test_load_catalog_refuses_two_different_translations(tmp_path):
    (tmp_path / "de").mkdir()
    (tmp_path / "de" / "a.json").write_text(json.dumps({"Hide": "Ausblenden"}), "utf-8")
    (tmp_path / "de" / "b.json").write_text(json.dumps({"Hide": "Verstecken"}), "utf-8")
    with pytest.raises(ValueError, match="Hide"):
        i18n.load_catalog("de", tmp_path)
    assert i18n.load_catalog("pl", tmp_path) == {}
