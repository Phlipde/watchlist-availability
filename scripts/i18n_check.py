"""Compare the translation catalogs with the texts the code asks for.

    python scripts/i18n_check.py          # report per language: missing and unused entries, errors

Keys come from literal calls `t("...")`, `t('...')`, `` t(`...`) `` and the `other` form of
`plural(...)` in templates/, static/js/ and the Python packages. tests/test_i18n.py runs the same checks.
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TRANSLATIONS = ROOT / "translations"
PLURAL_PREFIX = "plural:"
# Forms each language needs in a plural entry (CLDR categories for whole numbers, plus other).
PLURAL_FORMS = {"de": {"one", "other"}, "pl": {"one", "few", "many", "other"}}
# Area files whose keys are data values, not t() literals: the display helper translates them.
DATA_AREAS = {
    "genres.json": {
        "Action",
        "Adventure",
        "Animation",
        "Comedy",
        "Crime",
        "Documentary",
        "Drama",
        "Family",
        "Fantasy",
        "History",
        "Horror",
        "Music",
        "Mystery",
        "Romance",
        "Science Fiction",
        "TV Movie",
        "Thriller",
        "War",
        "Western",
    }
}
# The helpers themselves (their definitions and docs look like calls).
SKIP = {"static/js/i18n.js", "watchlist_app/i18n.py", "scripts/i18n_check.py"}
_STRING = r"""(["'`])((?:\\.|(?!\1).)*)\1"""
_T_CALL = re.compile(r"(?:(?<![\w.$])|(?<=i18n\.))t\(\s*" + _STRING, re.S)
_PLURAL_CALL = re.compile(r"(?<![\w.$])plural\([^;]*?\bother\s*[:=]\s*" + _STRING, re.S)
_PLACEHOLDER = re.compile(r"\{(\w+)\}")


def source_files(root: Path = ROOT) -> list[Path]:
    files = [*root.glob("templates/**/*.html"), *root.glob("static/js/*.js")]
    files += [*root.glob("web/*.py"), *root.glob("watchlist_app/*.py"), root / "app.py"]
    return sorted(
        path
        for path in files
        if path.is_file()
        and not path.name.endswith(".min.js")
        and path.relative_to(root).as_posix() not in SKIP
    )


def _unescape(text: str) -> str:
    return re.sub(r"\\(['\"`\\])", r"\1", text)


def collect(root: Path = ROOT) -> dict[str, set[str]]:
    """Every literal key the code uses: {key: {relative file, ...}}; keys with `${` are dynamic."""
    found: dict[str, set[str]] = {}
    for path in source_files(root):
        text = path.read_text(encoding="utf-8")
        name = path.relative_to(root).as_posix()
        keys = [_unescape(m[2]) for m in _T_CALL.finditer(text)]
        keys += [PLURAL_PREFIX + _unescape(m[2]) for m in _PLURAL_CALL.finditer(text)]
        for key in keys:
            if "${" not in key and key.strip():
                found.setdefault(key, set()).add(name)
    return found


def languages(directory: Path = TRANSLATIONS) -> list[str]:
    return sorted(path.name for path in directory.iterdir() if path.is_dir())


def area_files(language: str, directory: Path = TRANSLATIONS) -> dict[str, object]:
    """Each area file of a language, parsed; a file that is not valid JSON maps to its error text."""
    out: dict[str, object] = {}
    for path in sorted((directory / language).glob("*.json")):
        try:
            out[path.name] = json.loads(path.read_text(encoding="utf-8"))
        except ValueError as exc:
            out[path.name] = f"invalid JSON: {exc}"
    return out


def placeholders(text: str) -> set[str]:
    return set(_PLACEHOLDER.findall(text))


def check_language(language: str, used: dict[str, set[str]], directory: Path = TRANSLATIONS) -> dict:
    """Errors (always wrong), plus missing keys (with their files) and unused keys of one language."""
    errors: list[str] = []
    merged: dict[str, object] = {}
    data_keys: set[str] = set()
    for name, entries in area_files(language, directory).items():
        where = f"{language}/{name}"
        if isinstance(entries, str):
            errors.append(f"{where}: {entries}")
            continue
        if not isinstance(entries, dict):
            errors.append(f"{where}: must be a JSON object")
            continue
        if name in DATA_AREAS:
            data_keys |= set(entries)
            errors += [
                f"{where}: {key!r} is not a known value" for key in entries if key not in DATA_AREAS[name]
            ]
        for key, value in entries.items():
            if key in merged and merged[key] != value:
                errors.append(f"{where}: {key!r} is translated differently in another area file")
            merged[key] = value
            errors += [f"{where}: {problem}" for problem in _entry_problems(language, key, value)]
    unused = sorted(key for key in merged if key not in used and key not in data_keys)
    missing = {key: files for key, files in used.items() if key not in merged}
    return {"errors": errors, "missing": missing, "unused": unused}


def _entry_problems(language: str, key: str, value: object) -> list[str]:
    wanted = placeholders(key)
    if key.startswith(PLURAL_PREFIX):
        if not isinstance(value, dict):
            return [f"{key!r}: a plural entry needs an object of forms"]
        forms = PLURAL_FORMS.get(language, {"one", "other"})
        problems = [f"{key!r}: form {form!r} is missing" for form in sorted(forms - set(value))]
        problems += [f"{key!r}: unknown form {form!r}" for form in sorted(set(value) - forms)]
        for form, text in value.items():
            if not isinstance(text, str) or not text.strip():
                problems.append(f"{key!r}: form {form!r} must be a text")
            elif placeholders(text) - {"n"} != wanted - {"n"} or not placeholders(text) <= wanted:
                problems.append(f"{key!r}: form {form!r} has other placeholders than the key")
        return problems
    if not isinstance(value, str) or not value.strip():
        return [f"{key!r}: the translation must be a non-empty text"]
    if placeholders(value) != wanted:
        return [f"{key!r}: placeholders {sorted(placeholders(value))} differ from the key's {sorted(wanted)}"]
    return []


def main() -> int:
    used = collect()
    failed = False
    print(f"{len(used)} keys in the code")
    for language in languages():
        result = check_language(language, used)
        print(f"\n[{language}] {len(result['missing'])} missing, {len(result['unused'])} unused")
        for error in result["errors"]:
            print(f"  error: {error}")
        for key in result["unused"]:
            print(f"  unused: {key!r}")
        for key, files in sorted(result["missing"].items()):
            print(f"  missing: {key!r} ({', '.join(sorted(files))})")
        failed = failed or bool(result["errors"] or result["unused"])
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
