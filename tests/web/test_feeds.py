"""Route tests: notifications, Home Assistant sensors, calendar, RSS and the tile."""

from web import routes


class TestNotificationsAndSensors:
    def test_settings_page_has_the_notification_form(self, client):
        page = client.get("/settings").get_data(as_text=True)
        assert 'id="notify-kind"' in page and 'name="notify_event" value="weekly"' in page

    def test_test_message_needs_a_target_and_reports_a_refusal(self, client, settings, monkeypatch):
        assert client.post("/api/notify/test").status_code == 400
        settings.update({"notify_kind": "webhook", "notify_url": "https://hook.example/x"})

        def refuse(*args, **kwargs):
            raise routes.requests.ConnectionError("down")

        monkeypatch.setattr(routes.notifications.requests, "post", refuse)
        answer = client.post("/api/notify/test")
        assert answer.status_code == 502 and "did not accept" in answer.get_json()["error"]

    def test_sensors_for_home_assistant(self, client, store, settings):
        settings.update({"subscriptions": ["Netflix"]})
        store.save_scan(
            "DE",
            "letterboxd",
            None,
            [{"key": "1", "title": "Heat", "providers": {"Netflix": ["flatrate"]}}],
            [],
            {},
            profile_id=1,
        )
        data = client.get("/api/sensors").get_json()
        assert data["watchlist_coverage"] == 100 and data["films_available"] == 1
        assert data["new_on_my_services"] == 0 and data["next_subscription_deadline"] is None


class TestCalendar:
    def test_feed_has_one_event_per_date_and_one_for_the_last_day_to_cancel(self, client, settings):
        settings.update({"subscriptions": ["Netflix", "MUBI"]})
        settings.update(
            {
                "costs": {
                    "Netflix": {"price": 10, "remind_on": "2026-12-01", "notice_days": 14},
                    "MUBI": {"price": 8},
                }
            }
        )
        answer = client.get("/calendar.ics")
        assert answer.mimetype == "text/calendar"
        body = answer.get_data(as_text=True)
        assert body.startswith("BEGIN:VCALENDAR\r\n") and body.endswith("END:VCALENDAR\r\n")
        assert body.count("BEGIN:VEVENT") == 2  # MUBI has no date
        assert "DTSTART;VALUE=DATE:20261201" in body and "DTSTART;VALUE=DATE:20261117" in body
        assert "SUMMARY:Netflix: last day to cancel" in body

    def test_long_lines_are_folded_without_cutting_a_character(self):
        from watchlist_app.calendar import _fold

        folded = _fold("SUMMARY:" + "ä" * 60)
        assert all(len(part.encode("utf-8")) <= 76 for part in folded)
        assert (
            "".join(part.lstrip(" ") if index else part for index, part in enumerate(folded))
            == "SUMMARY:" + "ä" * 60
        )


class TestFeedAndTile:
    def _scan(self, store, settings):
        settings.update({"subscriptions": ["Netflix"]})
        store.save_scan(
            "DE",
            "letterboxd",
            None,
            [
                {
                    "key": "1",
                    "title": "Heat & Co",
                    "year": 1995,
                    "rating": 8.0,
                    "providers": {"Netflix": ["flatrate"]},
                },
                {
                    "key": "2",
                    "title": "Alien",
                    "year": 1979,
                    "rating": 8.4,
                    "providers": {"MUBI": ["flatrate"]},
                },
            ],
            [],
            {},
            profile_id=1,
        )
        store.add_changes(
            "DE",
            [{"film_key": "1", "title": "Heat & Co", "year": 1995, "provider": "Netflix", "change": "added"}],
            profile_id=1,
        )

    def test_rss_lists_new_films_on_own_services_and_escapes_text(self, client, store, settings):
        self._scan(store, settings)
        response = client.get("/feed.xml")
        assert response.mimetype == "application/rss+xml"
        assert "Heat &amp; Co (1995) is now on Netflix" in response.get_data(as_text=True)

    def test_rss_lists_films_now_free_but_not_those_no_longer_free(self, client, store, settings):
        self._scan(store, settings)
        store.add_changes(
            "DE",
            [
                {
                    "film_key": "2",
                    "title": "Alien",
                    "year": 1979,
                    "provider": "Netflix",
                    "change": "now_free",
                },
                {"film_key": "3", "title": "Ran", "year": 1985, "provider": "Netflix", "change": "now_paid"},
            ],
            profile_id=1,
        )
        body = client.get("/feed.xml").get_data(as_text=True)
        assert "Alien (1979) is now free on Netflix" in body and "|now_free</guid>" in body
        assert "Ran" not in body

    def test_tile_shows_the_new_film_and_a_pick_on_own_services(self, client, store, settings):
        self._scan(store, settings)
        html = client.get("/tile").get_data(as_text=True)
        assert "Heat &amp; Co" in html and "Alien" not in html  # Alien is not on an own service

    def test_tile_without_a_scan_is_still_a_page(self, client):
        assert "No film to suggest yet." in client.get("/tile").get_data(as_text=True)


def test_sensors_list_films_that_left_and_accept_a_bearer_token(client, store, settings):
    from web import auth

    settings.update({"subscriptions": ["Netflix"]})
    film = {"key": "1", "title": "Heat", "providers": {"Netflix": ["flatrate"]}}
    gone = {"key": "2", "title": "Alien", "providers": {}}  # left its only service: now unavailable
    store.save_scan("DE", "letterboxd", None, [film], [gone], {}, profile_id=1)
    store.add_changes(
        "DE",
        [
            {"film_key": "1", "title": "Heat", "year": 1995, "provider": "Netflix", "change": "removed"},
            {"film_key": "2", "title": "Alien", "year": 1979, "provider": "Netflix", "change": "removed"},
        ],
        profile_id=1,
    )
    token = auth.feed_token(store, 1)
    data = client.get("/api/sensors", headers={"Authorization": f"Bearer {token}"}).get_json()
    assert data["left_recently"] == [
        {"title": "Alien", "service": "Netflix"},
        {"title": "Heat", "service": "Netflix"},
    ]
    # A token with non-ASCII characters is a wrong token, not a 500.
    assert auth.feed_owner(store, store.list_profiles(), "tök") is None
