"""Translations: English text is the key, catalogs live in translations/<lang>/<area>.json.

`t("Clear filters", "de")` gives the German text, or the English one when no entry exists.
Plural entries have the key `plural:` + the English "other" form and an object of forms as value
(see docs/PLAN-sprachen.md, "Umsetzung"). static/js/i18n.js does the same in the browser.
"""

import json
import re
from datetime import date
from functools import cache
from pathlib import Path

DEFAULT_LANGUAGE = "en"
# The name each language has in the language select (in its own language).
LANGUAGES = {"en": "English", "de": "Deutsch", "pl": "Polski (unreviewed)"}
PLURAL_PREFIX = "plural:"
TRANSLATIONS_DIR = Path(__file__).resolve().parent.parent / "translations"
_PLACEHOLDER = re.compile(r"\{(\w+)\}")


def valid_language(code: object) -> bool:
    return isinstance(code, str) and code in LANGUAGES


def load_catalog(language: str, directory: Path = TRANSLATIONS_DIR) -> dict[str, object]:
    """All area files of one language merged. Raises ValueError for a key two files translate differently."""
    merged: dict[str, object] = {}
    for path in sorted((directory / language).glob("*.json")):
        entries = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(entries, dict):
            raise ValueError(f"{path.name}: a catalog must be a JSON object")
        for key, value in entries.items():
            if key in merged and merged[key] != value:
                raise ValueError(f"{language}/{path.name}: {key!r} differs from another area file")
            merged[key] = value
    return merged


@cache
def catalog(language: str) -> dict[str, object]:
    """The merged catalog of a language, read once. English has none: its texts are the keys."""
    if language == DEFAULT_LANGUAGE or not valid_language(language):
        return {}
    return load_catalog(language)


def fill(text: str, values: dict[str, object]) -> str:
    """Put values into `{name}` placeholders; unknown names stay as they are."""
    if not values:
        return text
    return _PLACEHOLDER.sub(lambda m: str(values[m[1]]) if m[1] in values else m[0], text)


class Text(str):
    """A text that remembers its English template and values, so the route that answers a request can
    say an error raised deep down (`raise ValueError(t("Unknown country."))`) in the request's language."""

    template: str
    values: dict[str, object]


def t(text: str, language: str = DEFAULT_LANGUAGE, **values: object) -> str:
    """The text in the language, with `{name}` placeholders filled; English when there is no entry."""
    found = catalog(language).get(text)
    result = Text(fill(found if isinstance(found, str) and found else text, values))
    result.template, result.values = text, values
    return result


def localize(error: object, language: str) -> str:
    """The message of an exception (made with t()) in the language; other messages stay as they are."""
    args = getattr(error, "args", None)
    message = args[0] if args else error
    if isinstance(message, Text):
        return t(message.template, language, **message.values)
    return str(error)


def plural_category(count: int, language: str) -> str:
    """CLDR plural category for whole numbers: Polish has one/few/many, English and German one/other."""
    if language == "pl":
        if count == 1:
            return "one"
        if 2 <= count % 10 <= 4 and not 12 <= count % 100 <= 14:
            return "few"
        return "many"
    return "one" if count == 1 else "other"


def plural(count: int, language: str = DEFAULT_LANGUAGE, *, one: str, other: str, **values: object) -> str:
    """`plural(n, lang, one="{n} film", other="{n} films")`: the right form, `{n}` and other values filled.

    The catalog key is `plural:` + the English other form; its value holds the forms of the language.
    """
    forms: dict[str, object] = {"one": one, "other": other}
    found = catalog(language).get(PLURAL_PREFIX + other)
    if isinstance(found, dict):
        forms = found
    chosen = forms.get(plural_category(count, language)) or forms.get("other") or other
    return fill(str(chosen), {"n": count, **values})


# Short month names as Intl.DateTimeFormat writes them (de-DE "Dez.", pl-PL "gru"); strftime's %b follows
# the machine's locale, so the labels of the stats bars come from here.
MONTHS = {
    "en": "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(),
    "de": "Jan. Feb. März Apr. Mai Juni Juli Aug. Sept. Okt. Nov. Dez.".split(),
    "pl": "sty lut mar kwi maj cze lip sie wrz paź lis gru".split(),
}


def month_label(day: date, language: str = DEFAULT_LANGUAGE) -> str:
    """The month of a date as "Dec 2026" ("Dez. 2026", "gru 2026")."""
    return f"{MONTHS.get(language, MONTHS['en'])[day.month - 1]} {day.year}"


def pick_language(accept_language: str | None) -> str:
    """The first language of an Accept-Language header that the app has (by quality), else English."""
    choices = []
    for index, part in enumerate((accept_language or "").split(",")):
        tag, _, params = part.strip().partition(";")
        quality = 1.0
        if params.strip().startswith("q="):
            try:
                quality = float(params.strip()[2:])
            except ValueError:
                quality = 0.0
        if tag and quality > 0:
            choices.append((-quality, index, tag.split("-")[0].lower()))
    for _, _, code in sorted(choices):
        if code in LANGUAGES:
            return code
    return DEFAULT_LANGUAGE
