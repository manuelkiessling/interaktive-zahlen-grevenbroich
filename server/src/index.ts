/**
 * Starts the server. Settings from the environment:
 *   PORT              port (default 8080)
 *   TRUST_PROXY=1     behind Traefik: the address for the connection limit comes from X-Forwarded-For
 *   ALLOW_LOCALHOST=1 also pages from http://localhost (development only)
 *   BOTS=0            no round flights of the server while few fly (bots.ts; on by default)
 * Logs only the start and the stop: no addresses, names or positions.
 */
import { createFlightServer } from './server.ts';

const port = Number(process.env.PORT ?? 8080);
const server = createFlightServer({ trustProxy: process.env.TRUST_PROXY === '1', allowLocalhost: process.env.ALLOW_LOCALHOST === '1', bots: process.env.BOTS !== '0' });
const at = await server.listen(port);
console.log(`Mitfliegen-Server läuft auf Port ${at}${process.env.ALLOW_LOCALHOST === '1' ? ' (auch für localhost)' : ''}`);
for (const sig of ['SIGTERM', 'SIGINT'] as const)
  process.on(sig, () => {
    console.log('Mitfliegen-Server hält an');
    void server.close().then(() => process.exit(0));
  });
