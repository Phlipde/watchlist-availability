# S4: Statuswörter vereinheitlichen

Ein englisches Wort und ein `.pill`-Ton je Bedeutung. Gespeicherte Werte und URL-Parameter (`cost=rent`, `changes=added`, `watched`, `not_now`) bleiben unverändert. Nie nur Farbe: jede Stelle hat Text (oder Icon).

## Festgelegt

| Bedeutung | Wort | Ton |
|---|---|---|
| Neu verfügbar | New (mit Ort: "New on X") | ok |
| Weg | Gone (mit Ort: "Gone from X") | danger |
| Läuft aus | Leaving | warn (die App kennt diese Bedeutung noch nicht, keine Stelle; Wort und Ton sind reserviert) |
| Gratis | Free | ok |
| Gratis mit Werbung | With ads | neutral |
| Abo | Subscription | neutral |
| Leihen | Rent | neutral |
| Kaufen | Buy | neutral |
| Nur im Ausland | Abroad | neutral |
| Noch nicht erschienen | Coming soon | neutral |

## Stellen

| Stelle | Vorher | Ton vorher | Nachher |
|---|---|---|---|
| Karte, Pill (rendering.js) New | New on X | ok | unverändert |
| Karte, Pill (rendering.js) Gone | No longer on X | neutral | Gone from X, danger |
| Karte, Poster-Badge | New / Gone | eigene Farbe (grün / rot) | unverändert (Text steht da) |
| Karte, Zeile (bestway.js) | Free, With ads, Subscription, Rent, Buy, Abroad | Logo | unverändert |
| Drawer, Statuszeile (film-meta.js) | New on X / No longer on X | ok / grau | New on X / Gone from X, ok / danger (app-buttons.css) |
| Drawer, Gruppen (drawer.js, film-meta.js) | Free, With ads, Subscription, Rent, Buy | Text | unverändert |
| Drawer, Hinweis (drawer.js) | Coming … | Text | unverändert |
| Changes-Tab (changes-tab.js) | New / Gone | ok / eigene Farbe | New / Gone, ok / danger |
| Changes-Tab, Auswahl (results.html) | New and gone / New / Gone | Text | unverändert |
| Filter "Changes" (film-filters.html) | Newly available / No longer available | Text | New / Gone |
| Filter "Cost" (film-filters.html) | Available, Free, Subscription, Rent | Text | unverändert |
| Sortierung (web/common.py) | Newly available | Text | New |
| Tonight, Zeilen (events.js) | New on your services, Free | Text | unverändert |
| Tonight, "Recently gone" (tonight.html, tonight-page.js) | Zähler eigene Farbe; "gone from X" | eigene Farbe | Zähler danger; "Gone from X" |
| Statistik (stats-sections.js, statistics.js) | new / gone, Free, Subscription, Rent | Text | unverändert (andere Stufen; "Subscr." in service-table-view.js bleibt dort offen) |
| Coming soon (results.html) | Coming soon | neutral | unverändert |

## Offen

- `.pill-gone` in app.css bleibt als Klasse für `.poster-badge-gone` stehen, wird aber von keinem Pill mehr benutzt.
- `logo-stack.js` `WORDS.abroad` sagt "Subscription"; gehört nicht zu dieser Stufe.
