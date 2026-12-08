"""notifications.check_public: friends' messages may not go into a private network."""

import pytest
import requests

from watchlist_app import notifications


@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1/x",
        "http://10.0.0.5/x",
        "http://192.168.1.2:8080",
        "http://169.254.169.254/latest",
        "http://[::1]/x",
        "http://[::ffff:10.0.0.1]/x",
        "http://localhost/x",
    ],
)
def test_private_targets_are_refused(url):
    with pytest.raises(requests.exceptions.InvalidURL):
        notifications.check_public(url)


def test_a_public_address_passes(monkeypatch):
    monkeypatch.setattr(
        notifications.socket, "getaddrinfo", lambda host, port: [(0, 0, 0, "", ("93.184.215.14", 0))]
    )
    notifications.check_public("https://ntfy.example.org/topic")
