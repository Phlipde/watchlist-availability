# Benchmark (Baseline)

Misst, wie schnell die wichtigsten Seiten antworten, mit den echten Daten. Immer vor und nach einem Umbau
laufen lassen und die beiden Zeilen vergleichen.

## Befehl

```
.venv/Scripts/python.exe scripts/bench.py <Datenordner> --runs 30 --lock
```

Der Datenordner kann auch in `WATCHLIST_DATA_DIR` stehen. Das Skript kopiert ihn zuerst in einen
Temp-Ordner und fasst das Original nie an. Ausgehendes HTTP ist gesperrt (kein Scan, kein TMDB, kein
Letterboxd), der Scheduler ist aus, es wird kein Profil gewechselt (Standardprofil). Es nutzt den
Flask-Testclient: kein Server, kein Port. Pro Seite ein Aufwaermlauf, dann N Messlaeufe.

## Messung 1 (Stand vor dem Umbau)

- Datum: 2026-12-08
- Stand: Commit `aadf07a` plus `scripts/bench.py` (der Commit mit dem Skript folgt direkt darauf)
- Rechner: Windows 11, Intel Core i5-8350U (4 Kerne, 1,7 GHz), 8 GB RAM, Python 3.12
- Daten: Kopie der echten Datenbank (rund 22 MB, `web-copy`), Standardprofil, 30 Laeufe

| Seite | Median (ms) | p95 (ms) | Groesse (Bytes) |
|---|---|---|---|
| `/` | 219 | 481 | 108 599 |
| `/watchlist` | 46 | 84 | 102 037 |
| `/api/latest` | 60 | 102 | 917 169 |
| `/settings/data` | 270 | 380 | 59 783 |
| `/subscriptions` | 216 | 509 | 183 041 |
| `/stats` | 18 | 21 | 44 736 |

Sperre waehrend eines (gespielten) Scans, `/api/latest`:

| | Median (ms) | p95 (ms) |
|---|---|---|
| ohne Schreiber | 54 | 102 |
| mit Schreiber | 260 | 450 |

## /api/latest mit ETag

`/api/latest` bekommt einen schwachen ETag (Hash des fertigen Antworttexts plus Profil) und
`Cache-Control: no-cache`; `If-None-Match` mit demselben Wert gibt 304 ohne Text. Der Schluessel ist der
Text selbst, also kann er nicht veralten (neuer Scan, Angebote, Dienste, Profil, Land, Format).
Flags und Favoriten stehen nicht in dieser Antwort und aendern den ETag deshalb nicht.

| | Median (ms) | p95 (ms) | Bytes |
|---|---|---|---|
| 200 (vorher, Grundwert oben) | 60 | 102 | 917 169 |
| 200 (nachher) | 84 | 130 | 917 169 |
| 304 | 70 | 126 | 0 |

Der Rechner war bei der zweiten Messung ausgelastet (andere Laeufe parallel): die Serverzeit ist im Rahmen
des Rauschens gleich, denn Antwort und Hash werden weiter gebaut. Der Hash selbst kostet etwa 1,6 ms
(blake2b ueber 917 KB). Der Gewinn des 304 liegt ausserhalb dieser Messung: keine 917 KB (gzip etwa ein
Zehntel) ueber das Netz und kein JSON-Parsen im Browser.

## Grenzen

- Ein Rechner, Hintergrundprogramme laufen mit: die Werte schwanken, p95 besonders. Nur Messungen vom
  selben Rechner und mit denselben Daten vergleichen.
- Die Sperr-Messung ist der Schlimmstfall des Schreibens: ein zweiter Thread speichert ununterbrochen den
  letzten Scan (`save_scan`) in die Kopie. Ein echter Scan wartet die meiste Zeit auf TMDB (ausserhalb der
  Sperre) und schreibt nur in kurzen Schueben. Sie zeigt also, dass die Sperre Lesen spuerbar bremst, nicht
  wie stark es bei einem echten Scan ist. Ohne gespeicherten Scan in den Daten wird sie uebersprungen.
- Die Seiten werden ohne Browser gemessen: kein Rendern, kein JS, kein Netz. Das ist die Serverzeit.
- Rundlauf-Test fuer Sicherung und Wiederherstellung gibt es schon: `tests/test_backup_profiles.py`
  (`test_two_profiles_survive_a_round_trip`). Er nimmt nur Testdaten, keine Scans (die sind nicht Teil der Sicherung).

## Messung 2: Kostenübersicht, Gruppen einmal pro Film

- Datum: 2026-12-09, gleicher Rechner und gleiche Daten wie Messung 1, `--runs 30`.
- Aenderung: `costs._kinds_by_group(film)` wird einmal pro Film gerechnet und an `_watchable` und
  `only_on_my_services` weitergegeben (vorher rund 15 500 Aufrufe pro `/subscriptions`, bei `cProfile` 0,58 von
  0,84 s in `overview`). `/` rechnet dieselbe Uebersicht.
- Der Rechner schwankt stark; darum drei Paare alt/neu direkt hintereinander (Median in ms):

| Seite | alt (3 Laeufe) | neu (3 Laeufe) | alt, Mitte | neu, Mitte |
|---|---|---|---|---|
| `/subscriptions` | 207 / 168 / 151 | 102 / 93 / 92 | 168 | 93 |
| `/` | 179 / 153 / 135 | 99 / 91 / 79 | 153 | 91 |

- `cProfile` einer `/subscriptions`-Anfrage: `overview` 0,84 s auf 0,30 s, die Anfrage 1,06 s auf 0,68 s.

## Messung 3: `/settings/data`, Titel-Abgleich nur bei Aenderung

- Datum: 2026-12-09, gleicher Rechner und gleiche Daten wie Messung 1, `--runs 30`.
- Die Zaehlungen (`store.counts`, `profile_counts`) waren schon `COUNT(*)` in SQL; sie waren nicht das Problem.
  `cProfile` (5 Anfragen, 0,85 s): `matches.list_matches` 0,55 s. Es liest die gespeicherten Details aller
  Filme (6425 `json.loads`) nur, um die Treffer zu zaehlen, die geprueft werden muessen.
- Aenderung: `web/common._uncertain_matches` behaelt die letzte Antwort, Schluessel ist `store.matches_signature()`
  (Zeilenzahl, letztes `checked_at`/`last_seen` von `film_ids`, `offers_version`) und der Tag.
  Die Seite zeigt die Treffer weiter nur dem Admin.
- Drei Paare alt/neu direkt hintereinander (Median in ms, p95 in Klammern):

| Seite | alt | neu |
|---|---|---|
| `/settings/data` | 125,5 (142) / 127,9 (145) / 144,5 (265) | 41,6 (62) / 38,6 (51) / 37,5 (45) |

- Erste Anfrage nach einer Aenderung der Treffer (oder dem ersten Aufruf nach Neustart) kostet weiter die alte Zeit.
