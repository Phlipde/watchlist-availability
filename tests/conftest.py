"""Shared test setup."""

import os
import secrets

import pytest

from watchlist_app import letterboxd, tmdb
from watchlist_app.store_base import StoreBase

# A PostgreSQL server for the tests (CI job "postgres"); unset, every Store is the SQLite file it names.
TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL")


@pytest.fixture(autouse=True)
def postgres_store(request, monkeypatch):
    """With TEST_DATABASE_URL, every Store a test opens uses a fresh PostgreSQL schema instead of its
    SQLite file: one schema per file name (two Stores on one file share it, ":memory:" never does).
    The schemas are dropped after the test."""
    if not TEST_DATABASE_URL or request.node.get_closest_marker("own_databases"):
        yield
        return
    if request.node.get_closest_marker("sqlite_only"):
        pytest.skip("SQLite only")
    import psycopg

    admin = psycopg.connect(TEST_DATABASE_URL, autocommit=True)
    schemas: dict[str, str] = {}
    opened = []
    real_init = StoreBase.__init__

    def init(self, path):
        key = str(path) if str(path) != ":memory:" else secrets.token_hex(6)
        if key not in schemas:
            schemas[key] = f"test_{secrets.token_hex(6)}"
            admin.execute(f"CREATE SCHEMA {schemas[key]}")
        joiner = "&" if "?" in TEST_DATABASE_URL else "?"
        real_init(self, f"{TEST_DATABASE_URL}{joiner}options=-csearch_path%3D{schemas[key]}")
        opened.append(self)

    monkeypatch.setattr(StoreBase, "__init__", init)
    yield
    for store in opened:
        store._db.close()
    for schema in schemas.values():
        admin.execute(f"DROP SCHEMA {schema} CASCADE")
    admin.close()


@pytest.fixture(autouse=True)
def no_provider_catalog_request(request, monkeypatch):
    """Scans load the provider list from TMDB; tests must never send that request.

    Tests marked `provider_catalog` use the real function (with their own mocks).
    """
    if request.node.get_closest_marker("provider_catalog") is None:
        monkeypatch.setattr(tmdb, "get_region_providers", lambda country, api_key=None: [])


@pytest.fixture(autouse=True)
def no_regions_request(request, monkeypatch):
    """Scans load TMDB's country list; tests never send that request (marked tests mock HTTP instead)."""
    if request.node.get_closest_marker("regions_request") is None:
        monkeypatch.setattr(tmdb, "get_regions", lambda api_key=None: [])


@pytest.fixture(autouse=True)
def no_letterboxd_rating_request(request, monkeypatch):
    """Scans refresh the Letterboxd rating from the film page; tests must never load it.

    Tests marked `letterboxd_rating` use the real function (with their own mocks).
    """
    if request.node.get_closest_marker("letterboxd_rating") is None:
        monkeypatch.setattr(letterboxd, "fetch_rating", lambda slug, session=None: None)


@pytest.fixture(autouse=True)
def no_letterboxd_watched_request(monkeypatch):
    """A finished scan loads the watched films from Letterboxd; tests get an empty list instead.

    A test that passes its own (mocked) session uses the real function.
    """
    real = letterboxd.fetch_watched_slugs

    def fake(username, max_pages=500, session=None):
        return real(username, max_pages, session) if session is not None else []

    monkeypatch.setattr(letterboxd, "fetch_watched_slugs", fake)
