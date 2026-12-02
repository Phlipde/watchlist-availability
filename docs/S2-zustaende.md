# S2: Zustände je Seite (Prüfung 02.12.2026)

Geprüft wurde, was jede Seite zeigt, wenn sie leer ist, ein Laden fehlschlägt, das Netz weg ist oder die Daten alt sind. `[x]` passt, `[~]` behoben in diesem Branch, `[ ]` offen.

## Kopf (alle Seiten)

- [x] Veraltet: Der Sync-Punkt wird gelb und zeigt „Out of date · vor …“; nach einem Fehler wird er rot und zeigt „Scan failed“.
- [~] Offline: Bisher kam nur ein kurzer Toast, und nur auf den Film-Seiten. Jetzt steht im Kopf dauerhaft „Offline“ (WLAN-Symbol), auf Watchlist und Tonight mit „Offline · data from …“, wenn der Service Worker aus seiner Kopie antwortet. Der Hinweis verschwindet, sobald das Netz zurück ist. Auf dem Handy bleibt er auch auf Subscriptions und Settings sichtbar.
- [~] Die Suche war offline ohne gespeicherte Kopie ein unbehandelter Fehler. Jetzt lädt sie nach, sobald das Netz zurück ist.

## Watchlist (Raster)

- [x] Leer durch Filter: „No film matches these filters. Remove one of them:“ mit jedem aktiven Filter als Knopf, dazu „Clear filters“.
- [x] Kein Letterboxd-Name: Hinweis mit Link zu Settings.
- [~] Erstes Laden schlägt fehl (App nicht erreichbar, keine Kopie): Bisher blieb das Skelett für immer stehen, und es gab einen unbehandelten Fehler. Jetzt startet der Scan, scheitert sichtbar mit Banner und Grund, und das Skelett verschwindet.
- [x] Ein fehlgeschlagener Scan löscht die letzten Ergebnisse nicht: Ein neuer Scan behält die alten Filme, bis neue da sind. Fehler und Abbruch behalten sie ebenfalls.

## Changes

- [x] Leer: „No changes in the last 30 days.“ bzw. „No change matches the search.“

## Tonight

- [x] Keine Treffer durch Chips: „No film fits. Tick more services or turn a quick filter off.“
- [~] Noch gar keine Filme (erster Scan, Fehler): Bisher stand dort derselbe Satz, der auf Chips verwies. Jetzt: „No films yet. They appear here once your watchlist has synced.“
- [x] Einrichtung fehlt (kein Name, kein TMDB-Schlüssel): Block „Set up in a minute“.
- [x] Together: Laden, kein Scan, keine gemeinsamen Filme haben je einen Satz.

## Subscriptions

- [x] Kein Scan: „No scan for DE yet; the film counts appear after the first scan.“
- [x] Keine Preise: Link „Add prices“. Nichts nur zum Leihen: eigener Satz.
- [x] Offline: Die Seite kommt aus der Kopie des Service Workers; der Kopf sagt jetzt „Offline“.

## Stats

- [x] Kein Scan, Ladefehler, leere Abschnitte: je ein Satz („No scan yet …“, „The statistics could not be loaded …“, „No data yet.“).

## Settings

- [x] Fehlender TMDB-Schlüssel, nichts zu prüfen bei Matches, Fehler beim Speichern: je ein Satz am Feld bzw. oben.

## Film-Drawer und Suche

- [x] Drawer für Watchlist-Filme nutzt die geladenen Daten; ein Film aus der Suche zeigt bei Fehler „This film could not be loaded (offline?).“
- [x] Suche: „No films or people match“, Ladehinweis und Fehlertext für TMDB.

## Offen

- [ ] Seiten ohne Filmliste (Subscriptions, Stats, Settings) erkennen nur ein fehlendes Netz, nicht eine gestoppte App bei vorhandenem Netz. Für einen Heimserver reicht das (im Code als `shortcut` vermerkt).
