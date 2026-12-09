# Plan: Produkt-Spezifikation (30.11.2026) gegen den Code abgeglichen

Stand: 02.12.2026. Grundlage ist die eingefügte Spezifikation „Film- und Streaming-Watchlist-App“, die aus einer Bildschirmaufnahme dieser App abgeleitet wurde. Jeder Punkt hier ist gegen den Code geprüft.

## Vorab: zwei Annahmen der Spezifikation stimmen nicht

- **Keine Android-App.** Die App ist eine Flask-Web-App (PWA, installierbar). Es gibt kein Android-Projekt, keine dp-Einheiten und keine Android-Benachrichtigungen.
- **Kein Material 3.** Die App hat ein eigenes Designsystem: OKLCH-Farben, Gold als einziger Akzent, Tabler/Bootstrap, alle Tokens in `static/css/app.css`. Ein Umbau auf Material 3 würde die ganze Oberfläche neu machen, ohne ein Problem zu lösen. **Abgelehnt.** Übernommen werden nur die Grundsätze, und die erfüllt die App schon: Touch-Ziele von 44 px unter `pointer: coarse` und eine 8er-Abstandsskala.

Status-Zeichen wie in den anderen Plänen: `[x]` vorhanden, `[~]` teilweise, `[ ]` fehlt, `[–]` abgelehnt.

## 1. Abgleich: was es schon gibt

| Spezifikation | Status | Wo im Code |
|---|---|---|
| Tonight mit Reihen, „See all“, leere Reihen ausgeblendet | [x] | `static/js/tonight-page.js`, `events.js` |
| Pick for me | [~] | gebaut ohne Gewichtung und Gedächtnis (siehe B2) |
| Schnellfilter (Fits tonight, Under 2 h, New, Highly rated, Free only, Stimmungen) | [x] | `tonight.html`, `moods.js` |
| Suche mit Vorschlägen beim Tippen | [x] | `search.js`, `search-match.js`, `/api/search` |
| Film-Details: Trailer, Bewertungen, bester Dienst, andere Dienste, Aktionen, ähnliche Filme | [x] | `drawer.js`, `film-details.js`, `similar.js`, `bestway.js` |
| Trailer-Overlay | [x] | YouTube-Einbettung in `film-details.js` |
| Verfügbarkeit im Ausland mit Ländersuche | [x] | `abroad.js`, `country-picker.js` |
| Watchlist: Raster, Liste, Tabelle | [x] | `result-tools.html` (`view-mode`) |
| Änderungen (New/Gone), Filter nach Dienst und Ereignis | [x] | `changes-tab.js` |
| Favorit, Vergleich, Hide, Not now, Teilen | [x] | `film-flags.js`, `compare.js` |
| Filter: Dienste, Kosten, Genre, Laufzeit, Jahr, Bewertung, FSK, Sprache, Herkunft, Keywords, Anzahl Dienste, Änderungen, Trailer, nicht verfügbare | [x] | `film-filters.html`, `filterbar.js` |
| Aktive Filter als Chips über der Liste | [x] | `#filter-chips` in `results.html` |
| Sortierung (Priority, Bewertungen, Laufzeit, neu, zufällig …) | [x] | `SORTS` in `web/routes.py` |
| Subscriptions: Kosten, Abdeckung, Empfehlungen, Planer, Dienst-Details | [x] | `subscriptions.html`, `watchlist_app/costs.py` |
| Stats | [~] | Kacheln führen gefiltert zur Watchlist; Verläufe über Monate fehlen (siehe B3) |
| Sync-Status im Kopf (ok / veraltet) | [x] | `sync_state` in `web/routes.py`, `scan-status.html` |
| Offline: letzter Stand mit Hinweis | [~] | Service Worker und Toast „Offline: showing the data from …“; kein dauerhafter Hinweis |
| Benachrichtigungen | [x] | anders gelöst: ntfy/Gotify in `notifications.py` (Digest, Favorit weg, Kündigungsfrist) |
| Mehrere Profile, gemeinsame Watchlist (Spez. P3) | [x] | M1–M5, Together (`docs/PLAN-multi-user.md`) |
| Export, Kalender (Spez. P3) | [x] | CSV-Export (`filmsCsv`), ICS (`build_ics`) |

## 2. Antworten auf die offenen technischen Fragen (Spez. Abschnitt 11)

1. **Datenquellen:** TMDB für Filmdaten, Bilder, Bewertungen und Verfügbarkeit (die Verfügbarkeit liefert JustWatch über TMDB). Die Watchlist kommt von Letterboxd (Profilseite oder CSV), die Letterboxd-Bewertung ebenso.
2. **Aktualisierung:** automatischer Scan im Abstand `scan_interval_hours`, höchstens einmal am Tag (`scheduler.py`). Dazu ein Scan von Hand im Kopf. Ein Scan vom selben Tag wird wiederverwendet.
3. **Lokal gespeichert:** alles in SQLite auf dem Server (Scans, Flags, Einstellungen, Kosten, Profile). Im Browser liegen nur Geräte-Werte (gespeicherte Ansichten, Chips, Ansichtsmodus) über `profile-storage.js`.
4. **Synchronisation:** der Scan liest die Letterboxd-Watchlist und fragt TMDB pro Film ab. Ein Konto oder eine Cloud gibt es nicht. Backups laufen täglich als JSON, die letzten 7 bleiben.
5. **Ohne Internet:** der Service Worker zeigt Seiten und `/api/latest` aus dem Cache. Suche, Scan und Trailer brauchen Netz.
6. **Trailer:** YouTube-Einbettung (`youtube.com/embed`). Lässt sich ein Video nicht einbetten, bleibt nur der Link.
7. **Preise und Währung:** trägt man selbst auf `/subscriptions` ein. Die Währung ist fest „€“ (`costs.py`). Siehe S3.
8. **Genauigkeit der Prognosen:** Sehdauer = Summe der Laufzeiten. „Your pace“ beruht auf den eingestellten Stunden pro Woche. Das sind Schätzungen, aber nicht überall als solche beschriftet. Siehe S3.
9. **Fertig oder teilweise:** siehe Tabelle oben und `docs/PLAN-fehler-und-features.md`.
10. **Geräte:** jeder aktuelle Browser. Die App ist auf Handy und Desktop ausgelegt (Bottom-Bar unter 768 px).

## 3. Stufen (die echten Lücken)

Reihenfolge nach Nutzen. Jede Stufe ist ein eigener Branch und PR. Das Modell steht in Klammern.

### S1. Vier Tabs, Settings ins Profilmenü (S, Sonnet) — erledigt 02.12.2026, überall (Entscheidung)

- [x] `partials/page-nav.html`: „Settings“ ist raus, die Bottom-Bar auf dem Handy hat 4 Einträge.
- [x] `partials/header.html`, `#profile-pop`: Eintrag „Settings“ (Zahnrad) über „Manage profiles“, auf `/settings/*` mit `aria-current`.
- [x] `app-late.css`: Auf dem Handy bleibt das Profilmenü auf Subscriptions und Settings neben der Lupe sichtbar (vorher versteckt, Settings wäre dort unerreichbar gewesen).
- [x] Test `test_settings_live_in_the_profile_menu_not_the_page_tabs` in `tests/web/test_web_pages.py`.

### S2–S5 und harden — erledigt 02.12.2026 (Branch `feat/spec-s2-s5`)

- [x] **S2 Zustände:** Prüfliste in `docs/S2-zustaende.md`; dauerhafter Offline-Hinweis im Kopf; fehlgeschlagener erster Ladevorgang erklärt sich; Tonight ohne Filme sagt, dass erst synchronisiert werden muss.
- [x] **S3 Kosten:** Schätzungen mit „~“ und Tooltip; fehlender Preis zählt nie als 0 € („N without price“); „€“ nur in der Eurozone (`costs.currency`).
- [x] **S4 Statuswörter:** Tabelle in `docs/S4-statuswoerter.md`; „Gone“ überall mit Ton danger; Filter und Sortierung sagen New / Gone.
- [x] **S5 About:** `/settings/about` mit Version, Quellen (TMDB/JustWatch-Hinweis), Lizenzen, Datenschutz.
- [–] Helles Design: nicht gebaut (Standard: nein).
- [x] **Impeccable-Kritik** gespeichert (`docs/CRITIQUE-2026-12-02.md`, 24/36).
- [x] **harden:** Abdeckungszahlen auf /subscriptions und /stats aus einer Basis (Kopf, Balken, What-if, Planer); Undo beim Entfernen eines Gratis-Dienstes; „Plan to cancel…“; Kontrast, h2, Textbreite, Markenname.
- [x] (erledigt mit W3 in `PLAN-entscheidungshilfe.md`) Rest: „Rent only“ führt zu `/watchlist?cost=rent` und zeigt 0 Filme, solange kein Leih-Shop angehakt ist; die Zähler auf /subscriptions veralten nach dem Entfernen eines Gratis-Dienstes ohne Neuladen. Beides in `docs/PLAN-entscheidungshilfe.md` (W3).

### Schon in anderen Plänen (nicht doppelt planen)

- A7: Abroad als Dropdown; die Watchlist-Suche zeigt auch Filme, die nicht auf deinen Diensten laufen, ausgegraut (`docs/PLAN-fehler-und-features.md`)
- B1: virtualisierte Liste ab ca. 200 Karten
- B2: Pick for me mit Gewichtung und Gedächtnis
- B3: Home Assistant; Stats-Verläufe über Monate
- B4: Swipe-Abstimmung zu zweit

## 4. Abgelehnt, mit Grund

- [–] **Material 3 / Android-Umbau:** siehe oben.
- [–] **48 dp Touch-Ziele:** 44 px auf Touch-Geräten reichen (Apple HIG, WCAG 2.2 AAA 44 px). Der Desktop bleibt dicht.
- [–] **Long Press auf Karten:** kollidiert mit dem langen Druck des Handys auf Bilder (Speichern/Teilen). Die Karte hat schon das „…“-Menü.
- [–] **Filter-Sheet als Akkordeon aller Gruppen:** Die Leiste mit „More filters“ in drei Gruppen (Content, Availability, Extras) erfüllt das schon. Ein Akkordeon kostet einen Klick mehr je Filter.
- [–] **Android-Benachrichtigungen:** ntfy/Gotify gibt es schon. Web-Push bräuchte VAPID-Schlüssel und Abos pro Gerät, ohne Mehrwert.
- [–] **Individuelle Sortierprofile:** gespeicherte Ansichten (Views-Menü) speichern die Sortierung schon mit.

## 5. Offene Entscheidungen

Keine. Währung: „€“ nur in der Eurozone (Standard gewählt). Helles Design: nein.
