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
