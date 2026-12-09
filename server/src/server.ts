/**
 * The server for flying together: one room, everything in memory, nothing written anywhere. It keeps for every
 * connection the name (built here from list numbers, names.ts) and the last position, and sends all positions
 * 10 times a second to everybody. Limits (protocol.ts): 50 people, 3 connections per address, small messages at
 * a modest rate, positions inside the map; whoever breaks them is disconnected. Only pages from the allowed
 * origins may connect. No logging of addresses, names or positions.
 */
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { composeName } from './names.ts';
import { LIMITS, parseMove, parsePose, type Pose, type ServerMessage } from './protocol.ts';
import { BOTS, botPose, createBot, stepBot, type Bot } from './bots.ts';
import { TRAFFIC, createTraffic } from './traffic.ts';

export const PRODUCTION_ORIGINS = ['https://manuel.kiessling.net', 'https://manuelkiessling.github.io'];

export type Options = {
  /** origins allowed to connect (exact match) */
  origins?: readonly string[];
  /** also http://localhost:<any port> and http://127.0.0.1:<any port>, for development */
  allowLocalhost?: boolean;
  /** behind a proxy (Traefik): the address is the last entry of X-Forwarded-For */
  trustProxy?: boolean;
  limits?: Partial<typeof LIMITS>;
  /** round flights of the server while few people fly (bots.ts); off unless given */
  bots?: Partial<typeof BOTS> | boolean;
  /** random numbers for the round flights (tests) */
  random?: () => number;
  /** real air traffic for the pages that ask for it (traffic.ts); off unless given; fetch for tests */
  traffic?: (Partial<typeof TRAFFIC> & { fetch?: typeof fetch }) | false;
};

/** pose and clock: the last position and the sender's time of it; fresh: not yet sent out in a snapshot */
type Player = { ws: WebSocket; id: number; address: string; name: string | null; pose: Pose | null; clock: number; fresh: boolean; seen: number; tokens: number; last: number; traffic: boolean };

const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;

export function createFlightServer(opts: Options = {}) {
  const limits = { ...LIMITS, ...opts.limits };
  const origins = new Set(opts.origins ?? PRODUCTION_ORIGINS);
  const players = new Map<WebSocket, Player>();
  const perAddress = new Map<string, number>();
  let nextId = 1;
  const botRules = opts.bots ? { ...BOTS, ...(opts.bots === true ? {} : opts.bots) } : null;
  const rnd = opts.random ?? Math.random;
  let bots: Bot[] = [];
  let lastTick = Date.now();
  // real air traffic: one source for all pages that asked, polled only while there is one
  const traffic = opts.traffic
    ? createTraffic({
        settings: opts.traffic,
        fetch: opts.traffic.fetch,
        onList: (p, at, s) => {
          const data = JSON.stringify({ t: 'r', s, a: Math.max(0, Date.now() - at), p } satisfies ServerMessage);
          for (const q of players.values()) if (q.traffic && q.name && q.ws.readyState === q.ws.OPEN) q.ws.send(data);
        },
      })
    : null;
  const watchTraffic = () => traffic?.want([...players.values()].some((p) => p.traffic && p.name));

  const named = () => [...players.values()].filter((p) => p.name);
  const send = (ws: WebSocket, m: ServerMessage) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(m));
  const broadcast = (m: ServerMessage, except?: WebSocket) => {
    const data = JSON.stringify(m);
    for (const p of players.values()) if (p.name && p.ws !== except && p.ws.readyState === p.ws.OPEN) p.ws.send(data);
  };

  const http: Server = createServer((req, res) => {
    // the health check for the container and the proxy: no names, no addresses, only the number of people
    if (req.method === 'GET' && req.url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ ok: true, players: named().length, bots: bots.length, ...(traffic ? { traffic: traffic.info() } : {}) }));
      return;
    }
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Nicht gefunden');
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: limits.maxMessage, perMessageDeflate: false, clientTracking: false });

  const addressOf = (req: IncomingMessage) => {
    if (opts.trustProxy) {
      const xff = req.headers['x-forwarded-for'];
      const last = (Array.isArray(xff) ? xff.join(',') : (xff ?? '')).split(',').pop()?.trim();
      if (last) return last;
    }
    return req.socket.remoteAddress ?? '?';
  };
  const refuse = (socket: Duplex, status: number, text: string) => {
    socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  };

  http.on('upgrade', (req, socket, head) => {
    const origin = req.headers.origin ?? '';
    if (!(origins.has(origin) || (opts.allowLocalhost && LOCAL.test(origin)))) return refuse(socket, 403, 'Forbidden');
    const address = addressOf(req);
    if ((perAddress.get(address) ?? 0) >= limits.maxPerAddress) return refuse(socket, 429, 'Too Many Requests');
    perAddress.set(address, (perAddress.get(address) ?? 0) + 1);
    wss.handleUpgrade(req, socket, head, (ws) => welcome(ws, address));
  });

  function welcome(ws: WebSocket, address: string) {
    const now = Date.now();
    const p: Player = { ws, id: 0, address, name: null, pose: null, clock: -1, fresh: false, seen: now, tokens: limits.burst, last: now, traffic: false };
    players.set(ws, p);
    const bye = (why: string) => ws.close(1008, why);
    ws.on('message', (data, isBinary) => {
      const t = Date.now();
      // a token bucket: rate per second on average, burst on top
      p.tokens = Math.min(limits.burst, p.tokens + ((t - p.last) / 1000) * limits.rate);
      p.last = t;
      if (--p.tokens < 0) return bye('zu viele Nachrichten');
      if (isBinary) return bye('unbekannte Nachricht');
      let m: unknown;
      try {
        m = JSON.parse(data.toString());
      } catch {
        return bye('unbekannte Nachricht');
      }
      p.seen = t;
      if (!p.name) {
        // first the hello with the list numbers of the name, and whether the real air traffic is wanted; nothing else
        const keys = m !== null && typeof m === 'object' && !Array.isArray(m) ? Object.keys(m) : [];
        const wantsTraffic = keys.length === 3 && (m as { r?: unknown }).r === 1;
        const ok = (keys.length === 2 || wantsTraffic) && (m as { t?: unknown }).t === 'h';
        const name = ok ? composeName((m as { n?: unknown }).n) : null;
        if (!name) return bye('kein gültiger Name');
        if (named().length >= limits.maxPlayers) {
          send(ws, { t: 'full' });
          return ws.close(1013, 'voll');
        }
        p.name = name;
        p.id = nextId++;
        const others: [number, string, 1?][] = named().filter((q) => q !== p).map((q) => [q.id, q.name!]);
        for (const b of bots) others.push([b.id, b.name, 1]);
        send(ws, { t: 'w', id: p.id, name, players: others });
        broadcast({ t: 'j', id: p.id, name }, ws);
        if (wantsTraffic && traffic) {
          p.traffic = true;
          const l = traffic.latest();
          if (l.at) send(ws, { t: 'r', s: l.state, a: Math.max(0, Date.now() - l.at), p: l.list });
          watchTraffic();
        }
        return;
      }
      const move = parseMove(m);
      if (!move) return bye('keine gültige Position');
      // the same moment again (a page in the background sends its last position on): nothing new to pass on
      if (move.t <= p.clock) return;
      p.pose = move.pose;
      p.clock = move.t;
      p.fresh = true;
    });
    ws.on('close', () => {
      players.delete(ws);
      const n = (perAddress.get(address) ?? 1) - 1;
      if (n > 0) perAddress.set(address, n);
      else perAddress.delete(address);
      if (p.name) broadcast({ t: 'l', id: p.id });
      if (p.traffic) watchTraffic();
    });
    ws.on('error', () => ws.terminate());
  }

  // snapshots for everybody, with the positions that are new since the last one (each with its sender's clock,
  // so the pages move the others along that clock and not along this rhythm), and away with whoever has been
  // silent too long
  const tick = setInterval(() => {
    const now = Date.now();
    for (const p of players.values()) if (now - p.seen > limits.idle * 1000) p.ws.terminate();
    const list = named();
    roundFlights(list.length, now);
    if (!list.length) return;
    const fresh = list.filter((p) => p.fresh && p.pose);
    if (!fresh.length && !bots.length) return;
    for (const p of fresh) p.fresh = false;
    const out = fresh.map((p) => [p.id, p.clock, ...p.pose!] as [number, number, ...Pose]);
    for (const b of bots) {
      const pose = parsePose(botPose(b));
      if (pose) out.push([b.id, now, ...pose]);
    }
    broadcast({ t: 's', n: list.length, p: out });
  }, 1000 / limits.snapshotHz);

  /** the round flights: there while at least one and fewer than `below` people fly, moved on every tick */
  function roundFlights(people: number, now: number) {
    const dt = Math.min(1, (now - lastTick) / 1000);
    lastTick = now;
    const want = !!botRules && people > 0 && people < botRules.below;
    if (want && !bots.length) {
      // different places in the names, in a random order
      const start = Math.floor(rnd() * 9);
      for (let i = 0; i < botRules!.count; i++) {
        const b = createBot(nextId++, start + i, rnd);
        bots.push(b);
        broadcast({ t: 'j', id: b.id, name: b.name, bot: true });
      }
    } else if (!want && bots.length) {
      for (const b of bots) broadcast({ t: 'l', id: b.id });
      bots = [];
    }
    for (const b of bots) stepBot(b, dt, rnd);
  }

  return {
    http,
    /** the real air traffic (tests) */
    traffic: () => traffic?.info() ?? null,
    /** round flights flying now (tests) */
    bots: () => bots.length,
    listen: (port: number, host?: string) => new Promise<number>((resolve) => http.listen(port, host, () => resolve((http.address() as { port: number }).port))),
    /** people with a name (for /health and tests) */
    count: () => named().length,
    close: () =>
      new Promise<void>((resolve) => {
        clearInterval(tick);
        traffic?.stop();
        for (const p of players.values()) p.ws.terminate();
        wss.close();
        http.close(() => resolve());
        http.closeAllConnections();
      }),
  };
}
