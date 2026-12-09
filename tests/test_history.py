from watchlist_app import history


def film(key, title, providers, year=2000):
    return {"key": key, "title": title, "year": year, "providers": {name: ["flatrate"] for name in providers}}


def previous(results, unavailable=()):
    return {"results": list(results), "unavailable": list(unavailable)}


class TestDiffScans:
    def test_no_previous_scan_means_no_changes(self):
        assert history.diff_scans(None, [film("1", "Heat", ["Netflix"])], []) == []

    def test_added_and_removed_providers(self):
        older = previous([film("1", "Heat", ["Netflix", "MUBI"])])
        before = previous([film("1", "Heat", ["Netflix"])])
        changes = history.diff_scans(before, [film("1", "Heat", ["Netflix", "Arte"])], [], older=older)
        assert [(change["provider"], change["change"]) for change in changes] == [
            ("Arte", "added"),
            ("MUBI", "removed"),
        ]
        assert changes[0]["film_key"] == "1" and changes[0]["title"] == "Heat"

    def test_removed_needs_two_scans_in_a_row(self):
        # One scan without MUBI is not enough: TMDB sometimes drops a provider for a day.
        before = previous([film("1", "Heat", ["Netflix", "MUBI"])])
        assert history.diff_scans(before, [film("1", "Heat", ["Netflix"])], []) == []
        changes = history.diff_scans(
            previous([film("1", "Heat", ["Netflix"])]), [film("1", "Heat", ["Netflix"])], [], older=before
        )
        assert [(change["provider"], change["change"]) for change in changes] == [("MUBI", "removed")]

    def test_provider_back_after_one_missing_scan_is_not_new(self):
        older = previous([film("1", "Heat", ["Netflix", "MUBI"])])
        before = previous([film("1", "Heat", ["Netflix"])])
        assert history.diff_scans(before, [film("1", "Heat", ["Netflix", "MUBI"])], [], older=older) == []

    def test_film_becoming_available_or_unavailable(self):
        older = previous([film("1", "Heat", ["Netflix"])], [film("2", "Alien", [])])
        before = previous([film("2", "Alien", [])], [film("1", "Heat", [])])
        now = ([film("2", "Alien", ["Arte"])], [film("1", "Heat", [])])
        changes = history.diff_scans(before, *now, older=older)
        assert {(change["title"], change["provider"], change["change"]) for change in changes} == {
            ("Alien", "Arte", "added"),
            ("Heat", "Netflix", "removed"),
        }

    def test_film_new_on_the_watchlist_is_not_a_change(self):
        before = previous([film("1", "Heat", ["Netflix"])])
        assert (
            history.diff_scans(before, [film("1", "Heat", ["Netflix"]), film("2", "Alien", ["Arte"])], [])
            == []
        )


def change(key, provider, kind, created):
    return {
        "film_key": key,
        "title": "x",
        "year": 2000,
        "provider": provider,
        "change": kind,
        "created": created,
    }


class TestApplyChanges:
    def test_changes_are_attached_to_copies(self):
        original = film("1", "Heat", ["Arte"])
        annotated = history.apply_changes(
            [original], [change("1", "Arte", "added", 20), change("1", "MUBI", "removed", 10)]
        )
        assert annotated[0]["provider_changes"] == {"added": ["Arte"], "removed": ["MUBI"], "since": 20}
        assert "provider_changes" not in original

    def test_newest_change_per_provider_wins(self):
        # Added last week, removed yesterday: only "removed" is shown.
        annotated = history.apply_changes(
            [film("1", "Heat", [])], [change("1", "Arte", "removed", 20), change("1", "Arte", "added", 10)]
        )
        assert annotated[0]["provider_changes"] == {"added": [], "removed": ["Arte"], "since": 20}

    def test_change_that_no_longer_matches_is_dropped(self):
        annotated = history.apply_changes([film("1", "Heat", ["Arte"])], [change("1", "Arte", "removed", 5)])
        assert "provider_changes" not in annotated[0]

    def test_films_without_changes_are_untouched(self):
        assert history.apply_changes([film("2", "Alien", ["Arte"])], [change("1", "Arte", "added", 5)]) == [
            film("2", "Alien", ["Arte"])
        ]


def typed(kinds_by_provider, key="1"):
    return {"key": key, "title": "Heat", "year": 1995, "providers": kinds_by_provider}


def kinds_of(changes):
    return [(change["provider"], change["change"]) for change in changes]


class TestOfferTypeChanges:
    def test_free_to_paid_needs_two_scans(self):
        free, paid = typed({"Prime Video": ["ads", "rent"]}), typed({"Prime Video": ["rent", "buy"]})
        assert history.diff_scans(previous([free]), [paid], []) == []  # one scan without free: wait
        assert history.diff_scans(previous([free]), [paid], [], older=previous([free])) == []
        changes = history.diff_scans(previous([paid]), [paid], [], older=previous([free]))
        assert kinds_of(changes) == [("Prime Video", "now_paid")]
        assert changes[0]["title"] == "Heat"

    def test_one_scan_without_free_is_a_hiccup(self):
        free, paid = typed({"Arte": ["free"]}), typed({"Arte": ["flatrate"]})
        assert history.diff_scans(previous([paid]), [free], [], older=previous([free])) == []

    def test_paid_to_free(self):
        paid, free = typed({"Prime Video": ["flatrate"]}), typed({"Prime Video": ["flatrate", "ads"]})
        changes = history.diff_scans(previous([paid]), [free], [], older=previous([paid]))
        assert kinds_of(changes) == [("Prime Video", "now_free")]

    def test_service_gone_is_only_removed(self):
        free = typed({"Arte": ["free"], "Netflix": ["flatrate"]})
        gone = typed({"Netflix": ["flatrate"]})
        assert kinds_of(history.diff_scans(previous([gone]), [gone], [], older=previous([free]))) == [
            ("Arte", "removed")
        ]

    def test_scans_without_offer_types_give_nothing(self):
        untyped = {"key": "1", "title": "Heat", "year": 1995, "providers": ["Arte"]}
        paid = typed({"Arte": ["flatrate"]})
        assert history.diff_scans(previous([untyped]), [paid], [], older=previous([untyped])) == []
        empty = typed({"Arte": []})
        assert (
            history.diff_scans(previous([empty]), [paid], [], older=previous([typed({"Arte": ["free"]})]))
            == []
        )

    def test_offer_type_changes_are_no_badge(self):
        annotated = history.apply_changes(
            [film("1", "Heat", ["Arte"])],
            [change("1", "Arte", "now_paid", 20), change("1", "Arte", "added", 10)],
        )
        assert annotated[0]["provider_changes"]["added"] == ["Arte"]
