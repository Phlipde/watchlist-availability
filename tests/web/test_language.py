"""The language setting: validation, backup, Accept-Language and what the pages carry."""

import json
import re
import time

from watchlist_app.settings import AppSettings


def catalog_of(html: str) -> dict:
    found = re.search(r'<script type="application/json" id="i18n">(.*?)</script>', html, re.S)
    assert found, "the page embeds no catalog"
    return json.loads(found[1])


def test_language_is_validated_and_saved(client, settings):
    assert client.get("/api/settings").get_json()["language"] == ""
    assert client.put("/api/settings", json={"language": "fr"}).status_code == 400
    assert client.put("/api/settings", json={"language": "de"}).get_json()["language"] == "de"
    assert settings.language == "de"
    assert client.put("/api/settings", json={"language": ""}).get_json()["language"] == ""


def test_english_page_embeds_an_empty_catalog(client):
    html = client.get("/settings").get_data(as_text=True)
    assert '<html lang="en">' in html
    assert catalog_of(html) == {}
    assert ">Settings</a>" in html and 'id="language-select"' in html


def test_profile_language_translates_the_header(client):
    client.put("/api/settings", json={"language": "de"})
    html = client.get("/settings").get_data(as_text=True)
    assert '<html lang="de">' in html
    assert catalog_of(html)["Settings"] == "Einstellungen"
    assert "<span>Heute Abend</span>" in html and ">Einstellungen</a>" in html
    assert '<option value="de" lang="de" selected>Deutsch</option>' in html
    assert "Polski (unreviewed)" in html


def test_browser_language_counts_until_one_is_chosen(client):
    html = client.get("/stats", headers={"Accept-Language": "pl-PL,pl;q=0.9,en;q=0.5"}).get_data(as_text=True)
    assert '<html lang="pl">' in html and "<span>Dziś wieczorem</span>" in html
    client.put("/api/settings", json={"language": "en"})
    html = client.get("/stats", headers={"Accept-Language": "pl"}).get_data(as_text=True)
    assert '<html lang="en">' in html


def test_profile_name_is_escaped_inside_a_translation(client, store):
    store.rename_profile(1, 'Ann & "Bo"')
    html = client.get("/settings", headers={"Accept-Language": "de"}).get_data(as_text=True)
    assert 'aria-label="Profil: Ann &amp; &#34;Bo&#34;. Profil wechseln"' in html


def test_language_is_part_of_the_backup(store, settings):
    settings.update({"language": "pl"})
    backup = store.export_backup(None)
    other = AppSettings(store, settings._defaults, 1)
    other.update({"language": ""})
    other.restore_backup(backup, target_profile=1)
    assert other.language == "pl"
    bad = json.loads(json.dumps(backup))
    for entry in bad.get("profiles") or []:
        entry["settings"]["language"] = "xx"
    other.update({"language": "de"})
    restored, skipped = other.restore_backup(bad, target_profile=1)
    assert other.language == "de" and skipped >= 1


def test_header_sync_words_follow_the_language():
    from web.common import ago_text, short_date

    assert [ago_text(s, "de") for s in (30, 12 * 60, 3 * 3600, 3 * 86400)] == [
        "gerade eben",
        "vor 12 Min.",
        "vor 3 Std.",
        "vor 3 Tagen",
    ]
    nov_29 = time.mktime((2026, 11, 29, 12, 0, 0, 0, 0, -1))
    assert (short_date(nov_29), short_date(nov_29, "de"), short_date(nov_29, "pl")) == (
        "29 Nov",
        "29. Nov.",
        "29 lis",
    )


def test_header_sync_text_is_german_on_a_german_page(client):
    client.put("/api/settings", json={"language": "de"})
    html = client.get("/stats").get_data(as_text=True)
    assert re.search(r'id="sync-label">(Noch nicht abgeglichen|Veraltet|Abgeglichen|Letzter Abgleich)', html)
