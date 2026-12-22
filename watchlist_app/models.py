"""Data classes shared by the CLI, the scan and the web API."""

from dataclasses import asdict, dataclass, field, fields

OFFER_KINDS = ("free", "ads", "flatrate", "rent", "buy")

# The Film fields results.make_film copies straight from the TMDB details. A saved scan leaves them
# out and reads them back from the shared films table (store_scans), so each film is stored once.
DETAIL_FIELDS = (
    "overview",
    "rating",
    "popularity",
    "vote_count",
    "director",
    "original_title",
    "imdb_id",
    "cast",
    "keywords",
    "backdrop_path",
    "runtime",
    "genres",
    "release_date",
    "tmdb_url",
    "trailer_url",
    "collection",
    "similar_ids",
    "original_language",
    "origin_countries",
)
LIST_DETAIL_FIELDS = {"cast", "keywords", "genres", "similar_ids", "origin_countries"}


def sort_kinds(kinds) -> list[str]:
    """Offer types in a fixed order, without duplicates."""
    unique = set(kinds)
    return [kind for kind in OFFER_KINDS if kind in unique] + sorted(unique - set(OFFER_KINDS))


def title_year_key(title: str | None, year: int | None) -> str:
    """The key of a film that has no TMDB id yet: `Title|Year`, written the way the browser builds it."""
    return f"{title}|{'null' if year is None else year}"


@dataclass
class WatchlistEntry:
    """One film as listed on the Letterboxd watchlist or in an exported CSV."""

    title: str
    year: int | None = None
    slug: str | None = None
    tmdb_id: int | None = None  # films added in the app: no title search needed


@dataclass
class Film:
    """A film with its TMDB data and offers. `providers` maps display name -> offer types."""

    title: str
    year: int | None = None
    tmdb_id: int | None = None
    poster_path: str | None = None
    overview: str = ""
    rating: float | None = None
    popularity: float | None = None
    vote_count: int | None = None
    director: str | None = None
    original_title: str | None = None  # shown under the title when it differs
    local_title: str | None = None  # the title in the scanned country, e.g. the German one for DE
    titles: dict[str, str] = field(default_factory=dict)  # per app language where it differs: {"de": ...}
    imdb_id: str | None = None  # "tt0133093", for the IMDb link
    cast: list[str] = field(default_factory=list)
    keywords: list[str] = field(default_factory=list)
    backdrop_path: str | None = None
    runtime: int | None = None
    genres: list[str] = field(default_factory=list)
    release_date: str | None = None
    tmdb_url: str | None = None
    trailer_url: str | None = None
    collection: str | None = None  # TMDB film series, e.g. "Alien Collection"
    watchlist_position: int | None = None  # 0 = most recently added to the watchlist
    similar_ids: list[int] = field(default_factory=list)  # TMDB ids TMDB recommends for this film
    # For the scanned country: age rating ("12", "PG-13") and first cinema and home release dates.
    letterboxd_rating: float | None = None  # Letterboxd average, 0-5
    certification: str | None = None
    original_language: str | None = None  # ISO 639-1, e.g. "ja"
    origin_countries: list[str] = field(default_factory=list)  # ISO 3166-1, e.g. ["JP"]
    cinema_date: str | None = None
    home_date: str | None = None
    providers: dict[str, list[str]] = field(default_factory=dict)

    @property
    def key(self) -> str:
        """Stable identifier: the TMDB id, or `Title|Year` when the film is not on TMDB."""
        return str(self.tmdb_id) if self.tmdb_id is not None else title_year_key(self.title, self.year)

    def to_dict(self) -> dict:
        data = asdict(self)
        data["key"] = self.key
        return data

    @classmethod
    def from_dict(cls, data: dict) -> "Film":
        names = {item.name for item in fields(cls)}
        values = {name: data[name] for name in names if name in data and data[name] is not None}
        values["providers"] = {
            provider: sort_kinds(kinds) for provider, kinds in (data.get("providers") or {}).items()
        }
        values["genres"] = list(data.get("genres") or [])
        values["cast"] = list(data.get("cast") or [])
        values["keywords"] = list(data.get("keywords") or [])
        return cls(**values)
