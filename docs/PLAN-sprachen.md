# Plan: Mehrere Sprachen (zuerst Englisch, Deutsch, Polnisch)

Stand 09.12.2026. Schritt 1 (Grundgerüst) ist gebaut, siehe „Umsetzung“. Die Schritte 2 bis 8 sind offen.

## Ziel

- Jeder Text der Oberfläche gibt es auf Englisch, Deutsch und Polnisch.
- Jedes Profil wählt seine Sprache. Freunde im Login-Modus sehen ihre eigene Sprache.
- Englisch bleibt die Grundsprache. Fehlt eine Übersetzung, erscheint der englische Text, nie ein leeres Feld oder ein Schlüssel.

## Was heute da ist

- Alle Texte sind fest auf Englisch geschrieben, `<html lang="en">` in jeder Seite.
- 12 Seiten und 12 Teilvorlagen in `templates/`.
- 67 JS-Module (etwa 7 100 Zeilen) bauen viele Texte selbst: etwa 140 Stellen mit `textContent`, 74 mit `innerHTML`, 46 Toasts.
- Etwa 50 Fehlermeldungen der API in `web/`, dazu Texte in Benachrichtigungen, RSS- und Kalender-Feed.
- Datumsangaben gehen meist schon über `toLocaleDateString` und `Intl`, aber mit fest eingetragenem englischem Gebietsschema.
- Etwa 28 Stellen bilden den Plural von Hand (`film` / `films`).

## Entscheidungen (Vorschlag)

1. **Englischer Text ist der Schlüssel.** `t("Clear filters")` statt `t("filter.clear")`. Es braucht dann keine erfundenen Namen. Fehlt die Übersetzung, steht automatisch der englische Text da.
2. **Kataloge pro Sprache und Bereich** (geändert 09.12.2026): `translations/<sprache>/<bereich>.json`, jeweils mit Einträgen der Form englischer Text → Übersetzung. So können mehrere Leute gleichzeitig übersetzen, ohne sich in einer Datei zu stören. Kein Babel und kein gettext: das spart eine neue Abhängigkeit und einen Build-Schritt.
3. **Server:** In Jinja gibt es die Funktion `t()`, sie kommt über den Context-Processor wie `is_admin`. Python-Meldungen laufen über dieselbe Funktion.
4. **Browser:** Ein neues Modul `static/js/i18n.js` mit `t()` und `plural()`. Der Katalog der aktiven Sprache steht als `<script type="application/json" id="i18n">` in der Seite. Das ist keine zusätzliche Anfrage, und `sw.js` speichert die Seite ohnehin.
5. **Plural mit `Intl.PluralRules`.** Polnisch hat drei Formen (1 film, 2 filmy, 5 filmów), Englisch und Deutsch haben zwei. Die Pluralstellen, die heute von Hand gebaut sind, gehen alle über `plural(n, {one, few, many, other})`. In Python reicht eine kleine Regel für pl, oder `babel.plural` erst bei Bedarf.
6. **Datum und Zahlen:** Statt `'en-GB'` usw. wird überall die Sprache der Seite übergeben, also `document.documentElement.lang`.
7. **Die Sprache ist eine Profil-Einstellung `language`** (`en`, `de`, `pl`) und kommt mit in die Sicherung.
   - Ohne Einstellung gilt die erste passende Sprache aus `Accept-Language`, sonst Englisch.
   - Feeds und Benachrichtigungen nehmen die Sprache des Profils, dem sie gehören.
8. **Was nicht übersetzt wird:** Namen von Diensten, Filmtiteln, Ländern und Logos.
   - Länder und Sprachen kommen schon aus `Intl.DisplayNames` und passen sich von selbst an, sobald die Sprache übergeben wird.
   - Der Filmtitel im eigenen Land kommt schon über `local_title`.

## Daten von TMDB

- **Genres:** TMDB liefert sie heute auf Englisch. Wir übersetzen sie selbst über einen festen Katalog mit etwa 19 Genres. Das kostet keine Anfrage. Gefiltert wird weiter mit dem englischen Namen, angezeigt wird die Übersetzung.
- **Beschreibung:** Sie steckt schon in `translations`, also in derselben Anfrage. Wir speichern `overview` pro Sprache (de, pl) und zeigen die passende. Dafür `FILM_FORMAT` erhöhen.
- **Nicht machen:** TMDB mit `language=de-DE` abfragen. Das wäre eine Anfrage pro Film **und** Sprache und würde den Cache verdoppeln (siehe Plan Server/Freunde, TMDB sparen).
- **Schlagwörter** (Keywords) gibt es bei TMDB nur auf Englisch. Sie bleiben Englisch.

## Wortwahl (Glossar, vor dem Übersetzen festlegen)

| Englisch | Deutsch | Polnisch |
|---|---|---|
| service | Dienst | serwis |
| watchlist | Watchlist | lista do obejrzenia |
| Hide / Hidden | Ausblenden / Ausgeblendet | Ukryj / Ukryte |
| Not now | Nicht jetzt | Nie teraz |
| Extra cost | Kostet extra | Dodatkowo płatne |
| Tonight | Heute Abend | Dziś wieczorem |
| Together | Gemeinsam | Razem |
| scan | Abgleich | skanowanie |

Die Regeln aus `CLAUDE.md` gelten in jeder Sprache: Knöpfe sagen, was sie tun, und keine zwei Bedienelemente tragen denselben Text. Die polnischen Texte prüft vor dem Freischalten eine Person, die Polnisch spricht.

## Schritte

1. **Grundgerüst.**
   - Einstellung `language` mit Validierung und Sicherung.
   - Auswahl nur auf `/settings`, nicht in der Kopfzeile (entschieden 08.12.2026).
   - `t()` in Jinja und JS, `lang` im `<html>`, Katalog in der Seite.
   - Englisch sieht danach genau so aus wie vorher.
2. **Seiten** (Vorlagen): alle festen Texte über `t()`, auch `aria-label`, `title` und `data-tip`.
3. **JS-Texte:** Toasts, Drawer, Filterleiste, leere Zustände, Bestätigungen. Plural über `plural()`.
4. **Server-Texte:** API-Fehlermeldungen, Scan-Status, Benachrichtigungen, RSS- und Kalender-Feed.
5. **Datum, Zahlen, Preise:** das Gebietsschema der Sprache überall übergeben. Währungen bleiben wie sie sind.
6. **TMDB-Inhalte:** Genre-Katalog und Beschreibung pro Sprache.
7. **Deutsch vollständig** übersetzen und auf jeder Seite ansehen.
8. **Polnisch** übersetzen, von einer Person prüfen lassen, dann freischalten.

## Prüfen

- Ein Skript `scripts/i18n_check.py` sammelt alle `t("...")` aus Vorlagen und JS und meldet fehlende oder überflüssige Einträge pro Katalog. Es läuft als Test in `pytest`.
- JS-Test für `plural()` mit den Polnisch-Fällen 1, 2, 5, 12, 22 und 25.
- Die Browser-Tests laufen weiter auf Englisch. Dazu kommt pro Sprache ein Rauchtest: jede Seite öffnen, `lang` prüfen, und kein englischer Rest in Kopfzeile und Filterleiste.
- Auf langen deutschen Wörtern achten: die Filterleiste muss einzeilig bleiben, die Knöpfe dürfen nicht umbrechen. Auf dem Handy und am Desktop ansehen.

## Umsetzung

Gebaut am 09.12.2026 (Schritt 1). Kurzanleitung für alle, die einen Bereich übersetzen.

### Bausteine

- **Kataloge:** `translations/de/*.json` und `translations/pl/*.json`. Jede Datei ist ein flaches JSON-Objekt englischer Text → Übersetzung. Der Server liest alle Dateien einer Sprache und legt sie zusammen. Derselbe Schlüssel darf in zwei Dateien stehen, aber nur mit derselben Übersetzung, sonst schlägt der Test fehl. Englisch hat keinen Katalog.
- **Server:** `watchlist_app/i18n.py` mit `t(text, lang, **werte)`, `plural(n, lang, one=..., other=..., **werte)`, `pick_language(accept_language)` und `LANGUAGES`. In `web/` gibt `active_language(settings)` aus `web/common.py` die Sprache der Anfrage. Feeds und Benachrichtigungen nehmen `settings.for_profile(id).language or "en"`.
- **Jinja:** `t()` und `plural()` kommen über den Context-Processor in `web/routes.py`, dazu `lang` (für `<html lang>`), `languages` und der Katalog. Das Ergebnis von `t()` ist schon escaped (Markup). Ein Wert darf HTML sein, wenn er aus einem `{% set name %}…{% endset %}`-Block kommt (Beispiel: der Länderhinweis in `partials/header.html`).
- **Browser:** `static/js/i18n.js` mit `t(text, werte)`, `plural(n, formen, werte)`, `lang()` (`en`/`de`/`pl`, für `Intl.DisplayNames` und `localeCompare`), `locale()` (`en-GB`/`de-DE`/`pl-PL`, für Datum und Zahlen) und `genreLabel(name)`. Der Katalog der aktiven Sprache steht als `<script type="application/json" id="i18n">` in jeder Seite (`partials/i18n.html`); auf Englisch ist er `{}`. `t()` gibt reinen Text zurück: für `innerHTML` weiter `escapeHtml()` benutzen.
- **Einstellung:** `language` (`en`, `de`, `pl` oder leer) ist eine Profil-Einstellung, wird in `AppSettings.update` geprüft und kommt mit in die Sicherung. Leer heißt: die erste passende Sprache aus `Accept-Language`, sonst Englisch. Gewählt wird nur auf `/settings` (`#language-select`); danach lädt die Seite neu.
- **Datum und Zahlen:** alle fest eingetragenen `'en-GB'` und `'en'` in `static/js/` gehen jetzt über `locale()` bzw. `lang()`. Englisch sieht aus wie vorher. `'en-CA'` und `'sv'` bleiben, sie bauen nur ein ISO-Datum (JJJJ-MM-TT).
- **Genres:** gefiltert wird weiter mit dem englischen TMDB-Namen, angezeigt wird `genreLabel(name)` (Karte/Drawer-Metazeile, Vergleich, Genre-Menü, Chips). Die 19 TMDB-Filmgenres stehen in `genres.json`; das ist der einzige Bereich mit Daten-Schlüsseln statt `t()`-Texten (Liste `DATA_AREAS` in `scripts/i18n_check.py`). Das Genre-Menü ist noch nach dem englischen Namen sortiert.

### Texte markieren

- Immer den englischen Text wörtlich in den Aufruf schreiben: `t("Clear filters")`, `t('Switch to {country}', {country})`. Nur wörtliche Texte findet die Prüfung. Keine Variablen, kein `+`, keine `${…}` im Schlüssel.
- Platzhalter heißen `{name}` und müssen in Schlüssel und Übersetzung gleich sein (die Reihenfolge darf sich ändern).
- Auch `aria-label`, `title`, `placeholder`, `data-tip` und `data-text` übersetzen.
- Gleicher englischer Text heißt gleiche Übersetzung. Braucht ein Wort je nach Stelle eine andere Übersetzung, den englischen Text unterscheiden.
- Deutsch duzt („du“), wie im Länderhinweis.

### Plural

- Im Code stehen die englischen Formen: JS `plural(n, {one: '{n} film', other: '{n} films'})`, Jinja `plural(n, one="{n} film", other="{n} films")`, Python `i18n.plural(n, lang, one="{n} film", other="{n} films")`. `{n}` ist die Zahl; eine formatierte Zahl als Wert mitgeben: `plural(n, formen, {n: n.toLocaleString(locale())})`.
- Im Katalog ist der Schlüssel `plural:` + die englische other-Form, der Wert ein Objekt mit den Formen der Sprache:
  - Deutsch: `"plural:{n} films": {"one": "{n} Film", "other": "{n} Filme"}`
  - Polnisch: `"plural:{n} films": {"one": "{n} film", "few": "{n} filmy", "many": "{n} filmów", "other": "{n} filmu"}` (few: 2–4, 22–24 …, aber nicht 12–14; many: 0, 5–21, 25 …; other: Bruchzahlen)
- Die Form wählt im Browser `Intl.PluralRules`, in Python `i18n.plural_category`. Fehlt der Eintrag, gelten die englischen Formen.

### Bereiche (Dateinamen)

Jeder Bereich bekommt in `translations/de/` und `translations/pl/` eine eigene Datei. Wörter, die überall vorkommen (Seitennamen, „Search“, „Settings“), stehen schon in `common.json`; dort nur ergänzen, wenn ein Text wirklich in mehreren Bereichen gebraucht wird.

| Datei | Vorlagen | JS |
|---|---|---|
| `common.json` (fertig) | `partials/header.html`, `partials/page-nav.html` | `toast.js`, `ui.js`, `icons.js`, `header.js`, `profile-switch.js`, `register-sw.js`, `popovers.js`, `copy-link.js` |
| `watchlist.json` | `index.html`, `partials/results.html`, `partials/result-tools.html`, `partials/film-filters.html` | `app.js`, `filterbar.js`, `filter-panels.js`, `filters.js`, `filtering.js`, `rendering.js`, `saved-views.js`, `link-filters.js`, `bulk-select.js`, `keyboard-nav.js`, `phone-sheet.js`, `bar-fit.js`, `together-grid.js`, `abroad.js`, `moods.js`, `keyword.js`, `catalog.js`, `logo-stack.js`, `bestway.js`, `state.js` |
| `tonight.json` | `partials/tonight.html` | `tonight-page.js`, `events.js`, `decide.js`, `pick.js`, `endtime.js`, `planner.js`, `plan-page.js` |
| `details.json` | `partials/modals.html` | `drawer.js`, `film-details.js`, `film-meta.js`, `places.js`, `film-flags.js`, `similar.js`, `compare.js`, `booking-sheet.js`, `rating.js`, `owners.js`, `favorites.js` |
| `search.json` | (Suchdialog ist fertig) | `search.js`, `search-match.js`, `recent.js`, `own-list.js` |
| `scan.json` | `partials/scan-status.html`, `partials/country-picker.html` | `scan-flow.js`, `scans.js`, `problems.js`, `country-hint.js`, `country-picker.js` |
| `settings.json` (nur die Sprachauswahl fertig) | `settings.html`, `partials/settings-nav.html`, `services.html`, `matches.html`, `profiles.html` | `settings.js`, `settings-nav.js`, `services.js`, `service-picker.js`, `matches.js`, `profiles.js`, `data-tools.js`, `exports.js` |
| `subscriptions.json` | `subscriptions.html` | `subscriptions.js`, `deadlines.js`, `service-table.js`, `service-table-view.js` |
| `seen.json` | `seen.html` | `seen-page.js`, `seen.js`, `seen-archive.js` |
| `stats.json` | `stats.html`, `partials/statistics.html` | `stats-page.js`, `stats-sections.js`, `stats-compute.js`, `statistics.js`, `changes-tab.js` |
| `pages.json` | `about.html`, `status.html`, `not-found.html`, `tile.html`, `partials/base_extra.html` | |
| `server.json` | | Python in `web/` und `watchlist_app/`: API-Fehler, Kopfzeilen-Status (`sync_status`, `ago_text`, `short_date` in `web/common.py`, gleiche Wörter wie `scan-flow.js`/`ui.js`), Benachrichtigungen, RSS, Kalender |
| `genres.json` (fertig) | | Daten-Schlüssel für `genreLabel()` |

`dev-ui.html` ist nur für Entwickler und bleibt Englisch.

### Prüfen

- `python scripts/i18n_check.py` zeigt pro Sprache fehlende und überflüssige Einträge und Fehler.
- `tests/test_i18n.py` schlägt fehl bei ungültigem JSON, bei einem Schlüssel mit zwei verschiedenen Übersetzungen, bei abweichenden Platzhaltern, bei falschen Pluralformen und bei überflüssigen Einträgen. Fehlende deutsche Einträge schlagen nur für Dateien in `GERMAN_COMPLETE` fehl: einen fertig übersetzten Bereich dort eintragen. Fehlendes Polnisch wird nur gemeldet.
- `tests/web/test_language.py` (Einstellung, Sicherung, `Accept-Language`, Seite), `tests/js/i18n.test.mjs` (Plural 1, 2, 5, 12, 22, 25), `tests/browser/test_i18n.py` (Umschalten auf `/settings`).
- Nach dem Übersetzen die Seite auf Deutsch am Handy und am Desktop ansehen: lange Wörter, einzeilige Filterleiste, Kopfzeile.

## Offene Fragen

1. Sollen API-Fehlermeldungen übersetzt werden, oder reicht es, wenn die Oberfläche eigene, übersetzte Texte zeigt?
2. Wer prüft die polnischen Texte?
3. Bleibt „Watchlist“ im Deutschen auf Englisch? Auf Letterboxd heißt es so.
