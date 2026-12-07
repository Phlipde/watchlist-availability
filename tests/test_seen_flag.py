"""The "seen" flag (Mark watched): stored like the other flags, gone once Letterboxd lists the film."""

import time

import pytest

from watchlist_app import validation
from watchlist_app.store import Store


@pytest.fixture
def store():
    database = Store(":memory:")
    yield database
    database.close()


def test_seen_is_a_valid_flag_without_a_date():
    assert validation.clean_flag({"key": "lb:heat", "flag": "seen"}) == {
        "key": "lb:heat",
        "flag": "seen",
        "until": None,
    }
    assert validation.clean_flag({"key": "lb:heat", "flag": "loved"}) is None


def test_a_letterboxd_sync_clears_seen_but_not_other_flags(store):
    store.set_flag("lb:heat", "seen", profile_id=1)
    store.set_flag("lb:alien", "seen", profile_id=1)
    store.set_flag("lb:up", "not_now", time.time() + 3600, profile_id=1)
    store.set_flag("lb:heat", "seen", profile_id=2)
    store.replace_watched(iter(["lb:heat", "lb:up"]), profile_id=1)
    flags = {item["key"]: item["flag"] for item in store.list_flags(profile_id=1)}
    assert flags == {"lb:alien": "seen", "lb:up": "not_now"}
    assert [item["key"] for item in store.list_flags(profile_id=2)] == ["lb:heat"]  # another profile
