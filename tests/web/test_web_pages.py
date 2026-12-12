"""Route tests: the HTML pages."""

import datetime
import json
import re
import time
from dataclasses import replace


class TestPages:
    def test_main_page_uses_saved_subscriptions(self, client, settings, store):
        settings.update({"subscriptions": ["MUBI"]})

        def config():
            page = client.get("/").get_data(as_text=True)
            return json.loads(page.split("window.WATCHLIST_CONFIG = ")[1].split(";</script>")[0]), page

        assert (config()[0]["rentalShops"], config()[0]["freeServices"]) == ([], [])  # no scan, no labels
        offers = {"Apple TV Store": ["rent"], "Arte": ["free"], "MUBI": ["flatrate"]}
        store.save_scan(
            "DE", "src", "k", [{"key": "1", "title": "Heat", "providers": offers}], [], {}, profile_id=1
        )
        data, page = config()
        assert data["subscriptions"]["DE"] == ["MUBI"]
        assert data["rentalShops"] == ["Apple TV Store"]
        assert data["freeServices"] == ["Arte"]
        # The services menu is drawn in the browser from this config; the sidebar is gone.
        assert 'id="services-menu"' in page and 'id="provider-panel"' not in page

    def test_settings_page(self, client):
        page = client.get("/settings").get_data(as_text=True)
        assert 'id="letterboxd-username"' in page
        assert 'href="/subscriptions"' in page and 'name="subscriptions"' not in page
        assert "Once a day" in page
        # The services are chosen under Settings -> My services, not on the subscriptions page.
        services = client.get("/settings/services").get_data(as_text=True)
        assert 'type="checkbox" value="Netflix"' in services
        assert 'type="checkbox"' not in client.get("/subscriptions").get_data(as_text=True)

    def test_status_page_lists_scans(self, client, store):
        store.create_job("abc", "DE", "schedule", 100.0, profile_id=1)
        store.update_job("abc", status="complete", finished_at=112.5, tmdb_requests=42, completed=3, total=3)
        page = client.get("/settings/data").get_data(as_text=True)
        assert "schedule" in page and "12.5 s" in page and ">42<" in page
        overview = client.get("/api/status").get_json()
        assert overview["jobs"][0]["tmdb_requests"] == 42
        assert overview["jobs"][0]["duration_seconds"] == 12.5

    def test_data_page_shows_syncs_errors_and_unmatched_films(self, client, store):
        now = time.time()
        store.create_job("old", "DE", "schedule", now - 10 * 86400, profile_id=1)
        store.update_job("old", status="error", message="too old", finished_at=now - 10 * 86400)
        store.create_job("bad", "DE", "manual", now - 3600, profile_id=1)
        store.update_job("bad", status="error", message="TMDB is down", finished_at=now - 3500)
        store.set_id("lb:unknown", None, "search", title="Unknown Film", year=2001)
        store.set_id("lb:fuzzy", 5, "search", title="Fuzzy", year=1999)  # uncertain, but matched
        overview = client.get("/api/status").get_json()
        assert [error["message"] for error in overview["errors"]] == ["TMDB is down"]
        assert [film["title"] for film in overview["unmatched"]] == ["Unknown Film"]
        assert overview["syncs"][0]["tone"] == "danger" and overview["syncs"][1]["word"] == "never"
        page = client.get("/settings/data").get_data(as_text=True)
        assert "TMDB is down" in page
        assert "Unknown Film (2001)" in page and "Fuzzy" not in page and 'href="/settings/matches"' in page
        assert "1 h ago" in page

    def test_data_page_folds_repeated_errors_and_hides_the_path(self, client, store):
        now = time.time()
        message = "No 'watchlist*.csv' file found in C:\\Users\\me\\Downloads.\nExport your watchlist."
        for index, ago in enumerate((22 * 3600, 3600, 300)):
            store.create_job(f"csv{index}", "DE", "schedule", now - ago, profile_id=1)
            store.update_job(f"csv{index}", status="error", message=message, finished_at=now - ago)
        store.create_job("tmdb", "DE", "manual", now - 600, profile_id=1)
        store.update_job("tmdb", status="error", message="TMDB request failed.", finished_at=now - 600)
        errors = client.get("/api/status").get_json()["errors"]
        assert [(error["count"], error["ago"], error["first_ago"]) for error in errors] == [
            (3, "5 min ago", "22 h ago"),
            (1, "10 min ago", ""),
        ]
        page = client.get("/settings/data").get_data(as_text=True)
        assert "3× · last 5 min ago, first 22 h ago" in page
        assert "No Letterboxd name is set" in page and 'href="/settings#letterboxd-username"' in page
        # The raw message with its path is only inside a closed Details.
        assert "Downloads" in page
        assert "Downloads" not in re.sub(r"<details.*?</details>", "", page, flags=re.S)
        assert '<details class="error-details"><summary>Details</summary><code>No &#39;watchlist' in page

    def test_data_page_says_the_matches_count_covers_all_profiles(self, client):
        assert "across all profiles" in client.get("/settings/data").get_data(as_text=True)


def test_loaded_providers_appear_on_the_pages(client, store, settings):
    store.save_provider_catalog("DE", [{"name": "Brand New Stream"}, {"name": "Amazon Prime Video"}])
    assert b"Brand New Stream" in client.get("/settings/services").data
    # A loaded provider can be saved as a subscription; the built-in name is kept for known ones.
    saved = client.put("/api/settings", json={"subscriptions": ["Brand New Stream", "Prime Video"]})
    assert saved.status_code == 200
    assert settings.subscriptions() == ["Brand New Stream", "Prime Video"]
    assert client.get("/api/status").get_json()["provider_catalog"]["count"] == 2


def test_services_page_groups_come_from_the_latest_scan(client, store, settings):
    settings.update({"subscriptions": []})
    names = ["Netflix", "Videoload", "Arte", "Brand New Stream"]
    store.save_provider_catalog("DE", [{"name": name, "priority": rank} for rank, name in enumerate(names)])
    offers = {"Arte": ["ads"], "Netflix": ["flatrate"], "Videoload": ["rent"], "Canal+": ["flatrate"]}
    store.save_scan(
        "DE", "src", "k", [{"key": "1", "title": "Heat", "providers": offers}], [], {}, profile_id=1
    )
    page = client.get("/settings/services").get_data(as_text=True)

    def section(title):
        part = page.split(f'data-section="{title}"', 1)[1].split("</details>", 1)[0]
        return [name for name in names + ["Canal+"] if f'value="{name}"' in part]

    assert section("Free and ad-supported") == ["Arte"]
    assert section("Subscriptions") == ["Netflix"]
    assert section("Rental shops") == ["Videoload"]
    assert section("More services") == ["Brand New Stream"]
    assert 'value="Canal+"' not in page  # in the scan, but TMDB does not list it in DE


def test_provider_logos_reach_the_page_under_their_display_name(client, store):
    store.save_provider_catalog(
        "DE",
        [
            {"name": "Amazon Prime Video", "logo_path": "/prime.png"},
            {"name": "Odd", "logo_path": '"><script>x()</script>'},
            {"name": "No Logo"},
        ],
    )
    page = client.get("/").get_data(as_text=True)
    config = json.loads(page.split("window.WATCHLIST_CONFIG = ", 1)[1].split(";</script>", 1)[0])
    assert config["providerLogos"] == {"Prime Video": "/prime.png"}


class TestHeader:
    PAGES = [
        "/",
        "/watchlist",
        "/subscriptions",
        "/stats",
        "/settings",
        "/settings/data",
        "/settings/matches",
    ]

    def test_every_page_has_the_same_header(self, client):
        headers = set()
        for path in self.PAGES:
            html = client.get(path).get_data(as_text=True)
            start = html.index('<header class="app-header"')
            head = html[start : html.index("</header>", start)]
            assert 'id="country-select"' in head, path
            assert 'class="page-nav"' in head, path
            assert 'id="sync-toggle"' in head, path
            headers.add(head.count("<a ") >= 5)
        assert headers == {True}

    def test_a_failed_last_scan_is_said_on_the_data_page_and_tonight_not_in_the_header(self, client, store):
        created = time.mktime((2026, 11, 29, 12, 0, 0, 0, 0, -1))
        store.save_scan(
            "DE", "src", "k", [{"key": "1", "title": "Heat"}], [], {}, created=created, profile_id=1
        )
        store.create_job("ok", "DE", "manual", created, profile_id=1)
        store.update_job("ok", status="complete")

        def header(path):
            html = client.get(path).get_data(as_text=True)
            start = html.index('<header class="app-header"')
            return html, html[start : html.index("</header>", start)]

        before = {path: header(path)[1] for path in self.PAGES}
        store.create_job("bad", "DE", "manual", created + 60, profile_id=1)
        store.update_job("bad", status="error", message="Could not load the Letterboxd watchlist.")
        store.create_job("other", "FR", "manual", created + 120, profile_id=1)  # another country's run
        store.update_job("other", status="complete")
        for path in self.PAGES:
            html, head = header(path)
            # Old data and a failed scan leave the header as it was: idle, no words, nothing red.
            assert head == before[path], path
            assert 'id="sync-toggle" role="status" aria-live="polite" data-state="idle"' in head, path
            assert "Last scan failed" not in head and "Out of date" not in head, path
        html = client.get("/settings/data").get_data(as_text=True)
        line = html[html.index('id="sync-failure"') : html.index("</p>", html.index('id="sync-failure"'))]
        assert "hidden" not in line.split(">")[0] and "Letterboxd is not responding" in line
        assert "Scan again</button>" in html and 'id="scan-csv"' in html and 'id="grey-unavailable"' in html
        # Tonight says it in one quiet line; the watchlist with films to show does not.
        assert 'id="state-banner" role="status">' in client.get("/").get_data(as_text=True)
        assert 'id="state-banner" role="status" hidden>' in client.get("/watchlist").get_data(as_text=True)

    def test_the_header_says_scanning_only_while_a_scan_runs(self, client, store):
        store.create_job("busy", "DE", "manual", time.time(), profile_id=1)  # status "running"
        head = client.get("/stats").get_data(as_text=True)
        assert 'data-state="running" data-job="busy"' in head and ">Scanning…</span>" in head
        assert 'id="scan-cancel" type="button">' in client.get("/settings/data").get_data(as_text=True)

    def test_settings_live_in_the_profile_menu_not_the_page_tabs(self, client):
        html = client.get("/settings/data").get_data(as_text=True)
        start = html.index('<nav class="page-nav"')
        nav = html[start : html.index("</nav>", start)]
        assert nav.count("<a ") == 5 and "/settings" not in nav
        menu = html[html.index('id="profile-pop"') :]
        assert '<a class="menu-item" href="/settings" aria-current="page">' in menu
        assert 'href="/settings" aria-current' not in client.get("/").get_data(as_text=True)
        assert 'Switch profile" data-current="settings"' in html
        manage = client.get("/settings/profiles").get_data(as_text=True)
        assert 'href="/settings/profiles" aria-current="page"' in manage
        assert 'href="/settings" aria-current' not in manage  # one current link, not two

    def test_sort_menu_groups_the_sorts_with_a_line_each(self, client):
        html = client.get("/watchlist").get_data(as_text=True)
        assert html.count('class="sort-option"') == 12
        assert "Favorites first, then the Letterboxd rating." in html
        assert 'id="sort-order" value="priority"' in html


class TestRecommendationsAndDeadlines:
    def _scan(self, store, settings):
        settings.update({"subscriptions": ["Netflix", "MUBI"]})
        films = [
            {
                "key": "1",
                "title": "Heat",
                "runtime": 120,
                "providers": {"Netflix": ["flatrate"], "MUBI": ["flatrate"]},
            },
            {"key": "2", "title": "Alien", "runtime": 90, "providers": {"Netflix": ["flatrate"]}},
            {"key": "3", "title": "Ran", "runtime": 150, "providers": {"Disney+": ["flatrate"]}},
        ]
        store.save_scan("DE", "letterboxd", None, films, [], {}, profile_id=1)

    def test_cards_name_the_service_the_numbers_and_the_actions(self, client, store, settings):
        self._scan(store, settings)
        page = client.get("/subscriptions").get_data(as_text=True)
        assert "Cancel MUBI" in page and "You lose no watchlist film" in page
        assert "Subscribe to Disney+ for a month" in page and "Based on the film count only" in page
        assert 'href="/watchlist?providers=Disney%2B&cost=subscription"' in page
        assert "Keep, cancel or try?" in page and "Not interested" not in page  # one answer, one action a row

    def test_a_date_within_a_week_makes_the_banner_data(self, client, store, settings):
        self._scan(store, settings)
        soon = (datetime.date.today() + datetime.timedelta(days=3)).isoformat()
        later = (datetime.date.today() + datetime.timedelta(days=40)).isoformat()
        settings.update(
            {"costs": {"Netflix": {"price": 10, "remind_on": soon}, "MUBI": {"price": 8, "remind_on": later}}}
        )
        page = client.get("/subscriptions").get_data(as_text=True)
        assert (
            "Netflix" in page.split('id="deadline-banner"')[1].split(">")[0]
            and "MUBI" not in page.split('id="deadline-banner"')[1].split(">")[0]
        )
        config = json.loads(
            client.get("/")
            .get_data(as_text=True)
            .split("window.WATCHLIST_CONFIG = ")[1]
            .split(";</script>")[0]
        )
        assert [item["name"] for item in config["deadlines"]] == ["Netflix"]


class TestInstallable:
    def test_manifest_icons_exist_and_the_worker_is_served_from_the_root(self, client):
        manifest = client.get("/manifest.webmanifest").get_json()
        assert {"192x192", "512x512"} <= {icon["sizes"] for icon in manifest["icons"]}
        assert any(icon.get("purpose") == "maskable" for icon in manifest["icons"])
        for icon in manifest["icons"]:
            answer = client.get(icon["src"])
            assert answer.status_code == 200 and answer.data[1:4] == b"PNG"
        worker = client.get("/sw.js")
        assert worker.status_code == 200 and "javascript" in worker.mimetype
        assert worker.headers["Cache-Control"] == "no-cache"
        assert b"addEventListener('fetch'" in worker.data

    def test_no_script_removes_the_service_worker_again(self, client):
        # An old clean-up line in app.js once unregistered the worker on every visit.
        for name in ("app.js", "header.js", "register-sw.js"):
            assert "unregister" not in client.get(f"/static/js/{name}").get_data(as_text=True), name

    def test_every_page_links_the_manifest_and_an_icon(self, client):
        for path in ("/", "/watchlist", "/subscriptions", "/stats", "/settings"):
            page = client.get(path).get_data(as_text=True)
            assert 'rel="manifest"' in page and 'rel="icon"' in page, path


class TestFirstStart:
    def test_tonight_says_what_to_do_until_there_is_a_user_name_or_a_scan(self, client, store, settings):
        page = client.get("/").get_data(as_text=True)
        assert "Set up in a minute" in page and "Letterboxd user name" in page
        settings.update({"letterboxd_username": "someone"})
        assert "Set up in a minute" not in client.get("/").get_data(as_text=True)

    def test_a_film_added_here_is_a_watchlist_too(self, client, store):
        page = client.get("/").get_data(as_text=True)
        assert "Import a CSV export from Letterboxd or IMDb" in page and "Search for films" in page
        store.add_watchlist_item(949, "Heat", 1995, profile_id=1)
        assert "Set up in a minute" not in client.get("/").get_data(as_text=True)
        assert "Films you add here count too: 1 so far" in client.get("/settings").get_data(as_text=True)


class TestFlagPictures:
    def test_flags_are_small_and_cached_for_a_month(self, client):
        for code in ("es", "rs", "mx", "us"):
            response = client.get(f"/static/flags/{code}.svg")
            assert response.status_code == 200 and response.mimetype == "image/svg+xml"
            assert "max-age=2592000" in response.headers["Cache-Control"]
            assert len(response.data) < 12_000  # the coats of arms were 80 to 180 KB before they were shrunk


class TestDevUi:
    def test_the_states_page_exists_only_in_development(self, client, monkeypatch):
        monkeypatch.delenv("WATCHLIST_DEV", raising=False)  # a local .env may set it
        assert client.get("/dev/ui").status_code == 404
        monkeypatch.setenv("WATCHLIST_DEV", "1")
        page = client.get("/dev/ui")
        assert page.status_code == 200 and b"Dropdown trigger" in page.data


def test_service_lists_only_offer_services_of_the_apps_country(client, store):
    """Canal+ is a French service: it is no candidate in Germany once Germany's services are loaded."""
    store.save_provider_catalog("DE", [{"name": "Netflix", "logo_path": None, "priority": 1}])
    store.save_provider_catalog("FR", [{"name": "Canal+", "logo_path": None, "priority": 1}])
    page = client.get("/subscriptions").get_data(as_text=True)
    assert 'data-name="Canal+"' not in page
    assert "Canal+" not in client.get("/settings/services").get_data(as_text=True)


def test_a_new_country_without_data_renders_every_page(client):
    """PL has no catalog, no scan and no services yet: the pages work and the picker offers it."""
    assert client.put("/api/settings", json={"country": "PL"}).status_code == 200
    for path in ("/", "/watchlist", "/subscriptions", "/settings", "/settings/data", "/stats"):
        page = client.get(path)
        assert page.status_code == 200, path
        assert 'id="country-select" value="PL"' in page.get_data(as_text=True), path
    services = client.get("/settings/services").get_data(as_text=True)
    assert "No services are known for PL yet" in services
    # The picker on Settings lists every country with a flag.
    assert 'data-code="FR"' in client.get("/settings").get_data(as_text=True)


def test_scripts_and_styles_are_packed_and_versioned_by_content(client):
    import gzip
    import re

    page = client.get("/settings").get_data(as_text=True)
    href = re.search(r'/static/css/tabler\.min\.css\?v=([0-9a-f]{10})"', page)
    assert href, "every static address carries a content hash"
    packed = client.get(f"/static/css/tabler.min.css?v={href.group(1)}", headers={"Accept-Encoding": "gzip"})
    assert packed.headers["Content-Encoding"] == "gzip"
    assert packed.headers["Cache-Control"] == "public, max-age=31536000, immutable"
    plain = client.get("/static/css/tabler.min.css")
    assert gzip.decompress(packed.get_data()) == plain.get_data()
    assert "immutable" not in plain.headers.get("Cache-Control", "")  # imported modules have no ?v=
    again = client.get(f"/static/css/tabler.min.css?v={href.group(1)}", headers={"Accept-Encoding": "gzip"})
    assert again.get_data() == packed.get_data()  # packed once, served from memory


def test_own_modules_keep_their_bare_address(client):
    page = client.get("/watchlist").get_data(as_text=True)
    assert 'src="/static/js/app.js"' in page and 'href="/static/js/ui.js"' in page  # same as their imports
    assert "/static/js/tabler.min.js?v=" in page


def test_location_hint_only_for_another_country(client, settings, monkeypatch):
    for name in ("WATCHLIST_CF_TEAM_DOMAIN", "WATCHLIST_CF_AUD"):
        monkeypatch.delenv(name, raising=False)
    settings.update({"country": "DE"})
    hint = 'id="country-hint"'
    assert hint not in client.get("/stats").get_data(as_text=True)  # no Cloudflare header
    assert hint not in client.get("/stats", headers={"Cf-Ipcountry": "DE"}).get_data(as_text=True)
    assert hint not in client.get("/stats", headers={"Cf-Ipcountry": "XX"}).get_data(as_text=True)  # unknown
    page = client.get("/stats", headers={"Cf-Ipcountry": "pl"}).get_data(as_text=True)
    assert hint in page and 'data-code="PL"' in page and "Keep DE" in page


def test_sign_out_shows_when_cloudflare_signed_the_visitor_in(client, monkeypatch):
    for name in ("WATCHLIST_CF_TEAM_DOMAIN", "WATCHLIST_CF_AUD"):
        monkeypatch.delenv(name, raising=False)
    assert "Sign out" not in client.get("/stats").get_data(as_text=True)
    page = client.get("/stats", headers={"Cf-Access-Authenticated-User-Email": "a@example.com"})
    assert "Sign out" in page.get_data(as_text=True)


class TestPageTitles:
    def test_every_page_title_names_the_page(self, client):
        titles = {
            "/": "Tonight",
            "/watchlist": "Watchlist",
            "/stats": "Stats",
            "/seen": "Seen",
            "/subscriptions": "Subscriptions",
            "/settings": "Settings",
            "/settings/services": "My services",
            "/settings/data": "Data",
            "/settings/matches": "Unmatched films",
        }
        for path, name in titles.items():
            page = client.get(path).get_data(as_text=True)
            title = page.split("<title>")[1].split("</title>")[0]
            assert title.startswith(name) and title.endswith("Watchlist Availability"), (path, title)


def test_settings_say_where_a_letterboxd_name_comes_from(client, settings):
    assert "letterboxd-source" not in client.get("/settings").get_data(as_text=True)
    settings._defaults = replace(settings._defaults, letterboxd_username="from_env")
    html = client.get("/settings").get_data(as_text=True)
    assert "letterboxd-source" in html and "Set on the server" in html
    # The field stays empty (a blur must not store the server's name) and shows that name as its placeholder.
    field = html.split('id="letterboxd-username"')[1].split(">")[0]
    assert 'value=""' in field and 'placeholder="from_env (from server config)"' in field
    assert "TMDB_API_KEY" in html.split('id="advanced"')[1]  # developer words sit under Advanced


def test_saving_another_setting_keeps_the_server_letterboxd_name(settings):
    # The page sends every field; the empty name field must not hide the .env name.
    settings._defaults = replace(settings._defaults, letterboxd_username="from_env")
    settings.update({"letterboxd_username": "", "country": "DE"})
    assert settings.letterboxd_username == "from_env" and settings.letterboxd_username_from_env
