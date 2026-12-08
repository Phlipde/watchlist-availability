"""A visit keeps the profile in the schedule (scheduler.active_days); feed readers do not count."""

from watchlist_app.store_schema import LAST_SEEN_SETTING
from web import auth


def test_a_page_visit_is_remembered_but_a_feed_read_is_not(client, store):
    anna = store.add_profile("Anna", None)
    client.get(f"/calendar.ics?token={auth.feed_token(store, anna)}")
    assert store.get_profile_setting(LAST_SEEN_SETTING, profile_id=anna) is None
    client.get(f"/api/flags?profile={anna}")
    assert store.get_profile_setting(LAST_SEEN_SETTING, profile_id=anna) is not None
