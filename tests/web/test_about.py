"""Route test: the About page under Settings."""


class TestAboutPage:
    def test_about_page_shows_tmdb_notice_and_nav_entry(self, client):
        response = client.get("/settings/about")
        page = response.get_data(as_text=True)
        assert response.status_code == 200
        assert "This product uses the TMDB API but is not endorsed or certified by TMDB." in page
        assert 'href="/settings/about"' in page and ">About</a>" in page
