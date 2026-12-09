# Grevenbroich in Zahlen – interaktiv

Offene Daten der Stadt Grevenbroich, anschaulich aufbereitet: zum Ausprobieren, mit Quelle zu jeder Zahl.

Bisher drei Geschichten:

- **Wie viele Grevenbroicher sind so alt wie Sie?** Die Bevölkerungspyramide nach Geburtsjahrgängen, mit Eingabe des eigenen Jahrgangs.
- **Wie viele Kinder kamen 2025 in Grevenbroich zur Welt?** Geburten im Stadtgebiet (Standesamt) neben den Kindern jedes Jahrgangs, die in Grevenbroich leben, vor und nach der Schließung der Geburtsstation.
- **Wo hängt der nächste Defibrillator?** Defibrillatoren, Rettungspunkte und Anlaufstellen bei Stromausfall auf einer Karte, mit Suche ab dem eigenen Standort.

## Daten

Die Stadt veröffentlicht ihre Daten über das [Open-Data-Portal des Rhein-Kreises Neuss](https://opendata.rhein-kreis-neuss.de/) (Lizenz CC0).
`npm run fetch-data` lädt die verwendeten Datensätze unverändert nach `data/raw/` und ihre Herkunft (Titel, Stand, Lizenz, Link) nach
`data/sources.json`. Beides liegt im Repository: Die Seite wird aus diesen Dateien gebaut, nicht aus dem Live-Portal.

- `src/data.ts` ist die einzige Stelle, die die Rohdaten liest; die Komponenten enthalten keine eigenen Zahlen.
- `tools/derive-geometry.ts` vereinfacht die Stadtteil-Umrisse (rund 6.000 auf rund 1.500 Punkte, Abweichung wenige Meter).
- `tests/data.test.ts` prüft die Dateien gegeneinander (Jahrgänge, Bezirke und Jahressumme ergeben dieselbe Einwohnerzahl usw.) und dass im
  Markup keine von Hand getippten Zahlen stehen.

## Nur lesen

Die Seite setzt keine Cookies, speichert nichts und lädt nichts von fremden Servern; eine Content-Security-Policy in jeder Seite sorgt dafür,
`tools/check-dist.ts` prüft den Build. Einzige Ausnahme, auf Wunsch der Leserin oder des Lesers und am Knopf benannt: die Straßenkarte lädt
Kartenbilder von openstreetmap.org (© OpenStreetMap-Mitwirkende). Der eigene Standort wird nur im Browser verwendet.

## Entwickeln

```sh
npm ci
npm run dev      # lokal
npm run check    # Tests und Typprüfung
npm run build    # Tests, Build, Prüfung „nur lesen“
```

Jeder Push auf `main` veröffentlicht die Seite auf GitHub Pages.

## Lizenz

MIT, siehe [LICENSE](LICENSE). Die Daten stehen unter CC0 (Stadt Grevenbroich), die Kartenbilder unter ODbL (OpenStreetMap-Mitwirkende).
