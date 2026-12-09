# Grevenbroich in Zahlen – interaktiv

Offene Daten der Stadt Grevenbroich, anschaulich aufbereitet: zum Ausprobieren, mit Quelle zu jeder Zahl.

Die Geschichten, jeweils mit einer Frage als Überschrift:

- **Jahrgänge:** Wie viele Grevenbroicher sind so alt wie Sie? (Bevölkerungspyramide, eigenes Geburtsjahr eingeben)
- **Stadtteile:** Wo wohnen die Grevenbroicher? (Karte der Stadtteile, Bezirke, Veränderung zum Vorjahr, Entwicklung seit 2012)
- **Zusammenleben:** Haushalte nach Größe, Lebensform und Senioren (Zensus 2022), Familienstand
- **Geburten:** Geburten im Stadtgebiet neben den Kindern jedes Jahrgangs, vor und nach der Schließung der Geburtsstation
- **Hochzeiten:** Trauungen beim Standesamt seit 2015, zum Tippen
- **Notfall:** Defibrillatoren, Rettungspunkte, Anlaufstellen bei Stromausfall, Suche ab dem eigenen Standort
- **Spielen:** Spielplätze, Bolz- und Sportplätze, Kitas, Schulen; Einwohner je Spielplatz nach Stadtteil
- **Unfälle:** Unfälle mit Verletzten 2021 nach Ort, Uhrzeit und Beteiligten
- **Rad:** die Fahrrad-Zählstelle am Erft-Radweg, Tag für Tag seit Ende 2015
- **Feste:** Festkalender 2027 nach Ort, Martinszüge
- **Kunst:** Kunst im öffentlichen Raum auf Karte und Zeitleiste
- **Stolpersteine:** die Gedenksteine, ihre Inschriften und Schicksale
- **Und sonst?:** einzelne Zahlen von Bücherei bis Ladesäulen

## Daten

Die Stadt veröffentlicht ihre Daten über das [Open-Data-Portal des Rhein-Kreises Neuss](https://opendata.rhein-kreis-neuss.de/); dort liegen auch einige Datensätze von Land, Bund und Kreis. Herausgeber und Lizenz (meist CC0) stehen je Datensatz in `data/sources.json` und auf der Seite bei jeder Grafik.
`npm run fetch-data` lädt die verwendeten Datensätze unverändert nach `data/raw/` und ihre Herkunft (Titel, Stand, Lizenz, Link) nach
`data/sources.json`. Beides liegt im Repository: Die Seite wird aus diesen Dateien gebaut, nicht aus dem Live-Portal.

- `src/data.ts` ist die einzige Stelle, die die Rohdaten liest; die Komponenten enthalten keine eigenen Zahlen.
- `tools/derive-geometry.ts` vereinfacht die Stadtteil-Umrisse (rund 6.000 auf rund 1.500 Punkte, Abweichung wenige Meter).
- `tests/data.test.ts` prüft die Dateien gegeneinander (Jahrgänge, Bezirke und Jahressumme ergeben dieselbe Einwohnerzahl usw.) und dass im
  Markup keine von Hand getippten Zahlen stehen.

## Nur lesen

Die Seite setzt keine Cookies, speichert nichts und lädt nichts von fremden Servern; eine Content-Security-Policy in jeder Seite sorgt dafür,
`tools/check-dist.ts` prüft den Build. Einzige Ausnahme, auf Wunsch der Leserin oder des Lesers und am Knopf benannt: die Straßenkarten laden
Kartenbilder von openstreetmap.org (© OpenStreetMap-Mitwirkende), ebenso nach einer Standortsuche. Der eigene Standort wird nur im Browser verwendet.
Der Flug (`flug/`) lädt außerdem Luftbild-Kacheln (Geobasis NRW, DOP, dl-de/zero-2-0) von `https://manuel.kiessling.net/grevenbroich-interaktiv/luftbild/`;
sie entstehen im Workflow „Luftbild-Kacheln“ (`tools/flug/luftbild.py`) und liegen nicht im Repository. Das ist der einzige weitere erlaubte Ursprung
in der Content-Security-Policy (`img-src`).

## Entwickeln

```sh
npm ci
npm run dev      # lokal
npm run check    # Tests und Typprüfung
npm run build    # Tests, Build, Prüfung „nur lesen“
```

Jeder Push auf `main` veröffentlicht die Seite auf GitHub Pages.

## Lizenz

MIT, siehe [LICENSE](LICENSE). Die Daten stehen unter den in `data/sources.json` genannten Lizenzen, die Kartenbilder unter ODbL (OpenStreetMap-Mitwirkende).
