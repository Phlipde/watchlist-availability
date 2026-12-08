# Plan: Mehrere Sprachen (zuerst Englisch, Deutsch, Polnisch)

Stand 08.12.2026. Noch nicht gebaut, nur geplant.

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
2. **Eine Katalogdatei pro Sprache:** `translations/de.json` und `translations/pl.json`, jeweils mit Einträgen der Form englischer Text → Übersetzung. Kein Babel und kein gettext: für drei Sprachen reicht eine JSON-Datei, und das spart eine neue Abhängigkeit und einen Build-Schritt.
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
   - Auswahl auf `/settings`.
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

## Offene Fragen

1. Wo wird die Sprache gewählt: nur unter Settings, oder zusätzlich in der Kopfzeile?
2. Sollen API-Fehlermeldungen übersetzt werden, oder reicht es, wenn die Oberfläche eigene, übersetzte Texte zeigt?
3. Wer prüft die polnischen Texte?
4. Bleibt „Watchlist“ im Deutschen auf Englisch? Auf Letterboxd heißt es so.
