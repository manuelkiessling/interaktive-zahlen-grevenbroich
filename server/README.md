# Mitfliegen-Server für „Grevenbroich von oben“

Ein kleiner WebSocket-Server: Wer beim Start des Flugs „Mit anderen fliegen“ wählt, sieht die anderen Flugzeuge am Himmel und wird selbst gesehen. Ein Raum für alle, höchstens 50 Mitfliegende.

## Datenschutz

- Alles bleibt im Arbeitsspeicher. Es gibt keine Datenbank, und der Server schreibt nichts auf die Platte. Nach einem Neustart ist alles weg.
- Der Server protokolliert keine IP-Adressen, Namen oder Positionen. Er schreibt nur eine Zeile beim Start und eine beim Anhalten. Im Traefik-Router ist das Zugriffslog abgeschaltet (`observability.accessLogs=false`).
- Namen gibt es nur aus Wortlisten (`src/names.ts`). Der Browser schickt drei Listennummern, der Server prüft sie und setzt den Namen selbst zusammen. Freitext ist nicht vorgesehen, alles andere trennt die Verbindung. Die Tests prüfen alle 12.000 möglichen Namen gegen eine Sperrliste.
- Übertragen werden nur dieser Name und die Flugdaten (Ort, Höhe, Richtung, Neigung, Tempo), etwa 8-mal pro Sekunde. Der Server verteilt sie 10-mal pro Sekunde an die gerade Mitfliegenden.
- Die IP-Adresse wird nur gezählt, solange eine Verbindung offen ist: höchstens 3 Verbindungen je Adresse. Gespeichert oder ausgegeben wird sie nicht.

## Grenzen (`src/protocol.ts`)

- 50 Mitfliegende. Wer danach kommt, erhält „voll“, die Seite versucht es später erneut.
- 3 Verbindungen je Adresse.
- Nachrichten höchstens 160 Byte, im Mittel 12 pro Sekunde (kurzzeitig 24). Wer mehr schickt, wird getrennt.
- Positionen müssen im Kartengebiet liegen und ein plausibles Tempo haben, sonst Trennung.
- Wer 10 Sekunden nichts sendet, fällt heraus.
- Verbindungen nur von Seiten auf `https://manuel.kiessling.net` und `https://manuelkiessling.github.io`. Mit `ALLOW_LOCALHOST=1` kommt `http://localhost` dazu (nur für die Entwicklung).
- `GET /health` antwortet mit `{"ok":true,"players":N}`, sonst gibt es nichts.

## Lokal

Voraussetzung: Node 22.18 oder neuer. Der Server ist TypeScript, das Node direkt ausführt.

```sh
cd server
npm install
npm test           # Servertests und Prüfung der Wortlisten
npm run dev        # Port 8787, erlaubt auch http://localhost
```

Die Flugseite im Entwicklungsserver (`npm run dev` im Hauptordner) verbindet sich mit `ws://localhost:8787`, ein anderes Ziel geht mit `VITE_MP_URL=ws://…`. Der gebaute Flug kennt nur `wss://grevenbroich-flug.manuel.kiessling.net`; die Content-Security-Policy erlaubt genau diese Adresse, und `tools/check-dist.ts` prüft das.

## Echter Flugverkehr (Prototyp)

Seiten, die im Hallo `"r":1` mitschicken, bekommen etwa einmal pro Minute die Flugzeuge im Umkreis von 15 Seemeilen (rund 28 km) um das Alte Rathaus (`src/traffic.ts`). Der Server holt sie bei [adsb.lol](https://www.adsb.lol/docs/open-data/api), einer offenen Sammlung von ADS-B-Daten (Datenbanklizenz ODbL 1.0, deshalb der Hinweis „Flugdaten: adsb.lol, ODbL“ auf der Seite).

- Ein Abruf dient allen Seiten. Abgerufen wird nur, solange mindestens eine solche Seite verbunden ist, und höchstens 450-mal am Tag (`TRAFFIC_BUDGET`); das reicht für gut 7 Stunden, in denen jemand zuschaut. adsb.lol erlaubt ohne Schlüssel 500 Abrufe am Tag je IP-Adresse, gezählt in einem 24-Stunden-Fenster ab Mitternacht UTC. Ein Schlüssel (`TRAFFIC_KEY`, Header `x-api-key`) hebt das an. Bei 429 hält der Server so lange an, wie die Antwort sagt.
- Weitergegeben wird weniger, als ankommt: keine Kennzeichen, keine Transponder-Adressen (die Flugzeuge bekommen eigene Nummern). Ein Rufzeichen nur bei Linienflügen (drei Buchstaben und eine Nummer), nicht bei Militär. Nur Linienflüge bekommen Einzelheiten: Fluggesellschaft, Flugzeugtyp und, wenn bekannt, die Strecke (`src/flights.ts`). Flugzeuge, deren Halter nicht gezeigt werden wollen (PIA- und LADD-Kennzeichen), fallen ganz heraus.
- Strecken: je Rufzeichen eine kleine Datei aus den Flugplandaten von Virtual Radar Server (CC0 1.0), über `vrs-standing-data.adsb.lol/routes/`. Jede wird einmal geholt und sechs Stunden behalten, auch wenn es keine gibt; das zählt nicht zum Tageslimit der API. Eine Strecke geht nur an die Seiten, wenn das Flugzeug auch auf ihr unterwegs ist (nahe am Großkreis zwischen den beiden Flughäfen und auf das Ziel zu), sonst zeigt die Seite keine. Die Namen der Fluggesellschaften stammen aus derselben Sammlung (`src/data/airlines.ts`).
- An adsb.lol geht nichts über die Mitfliegenden. Der Browser verbindet sich nicht mit adsb.lol.
- Abschalten mit `TRAFFIC=0`. `/health` zeigt die Zahl der Abrufe im aktuellen Fenster.

## Betrieb auf vs1 (Docker hinter Traefik)

Voraussetzungen: Das Netz `outermost_router` und Traefik v3 mit dem Entrypoint `websecure` laufen, und DNS sowie Zertifikat für `grevenbroich-flug.manuel.kiessling.net` stehen.

Ausrollen vom eigenen Rechner aus (kopiert `server/` nach `/root/grevenbroich-flug` auf vs1, baut dort und startet neu):

```sh
server/deploy.sh
```

Von Hand auf vs1:

```sh
# auf vs1, im Ordner /root/grevenbroich-flug
docker compose build
docker compose up -d
docker compose logs      # nur Start- und Stoppmeldungen
curl -s https://grevenbroich-flug.manuel.kiessling.net/health
```

Hinweise:

- Der Container läuft als Benutzer `node`, mit schreibgeschütztem Dateisystem und ohne Linux-Capabilities.
- `TRUST_PROXY=1` nimmt die Adresse für die Verbindungsgrenze aus dem letzten Eintrag von `X-Forwarded-For`. Diesen Eintrag setzt Traefik.
- Aktualisieren: `git pull`, dann `docker compose build && docker compose up -d`. Wer gerade mitfliegt, wird kurz getrennt, und die Seite verbindet sich von selbst neu.
