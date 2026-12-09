/**
 * Starts the server. Settings from the environment:
 *   PORT              port (default 8080)
 *   TRUST_PROXY=1     behind Traefik: the address for the connection limit comes from X-Forwarded-For
 *   ALLOW_LOCALHOST=1 also pages from http://localhost (development only)
 *   BOTS=0            no round flights of the server while few fly (bots.ts; on by default)
 *   TRAFFIC=0         no real air traffic (traffic.ts; on by default, only for pages that ask for it)
 *   TRAFFIC_KEY       key for adsb.lol (raises the daily limit), TRAFFIC_BUDGET requests a day (default 450)
 * Logs only the start and the stop: no addresses, names or positions.
 */
import { createFlightServer } from './server.ts';

const port = Number(process.env.PORT ?? 8080);
const server = createFlightServer({ trustProxy: process.env.TRUST_PROXY === '1', allowLocalhost: process.env.ALLOW_LOCALHOST === '1', bots: process.env.BOTS !== '0',
  traffic: process.env.TRAFFIC === '0' ? false : { key: process.env.TRAFFIC_KEY || undefined, ...(process.env.TRAFFIC_BUDGET ? { budget: Number(process.env.TRAFFIC_BUDGET) } : {}) },
});
const at = await server.listen(port);
console.log(`Mitfliegen-Server läuft auf Port ${at}${process.env.ALLOW_LOCALHOST === '1' ? ' (auch für localhost)' : ''}`);
for (const sig of ['SIGTERM', 'SIGINT'] as const)
  process.on(sig, () => {
    console.log('Mitfliegen-Server hält an');
    void server.close().then(() => process.exit(0));
  });
