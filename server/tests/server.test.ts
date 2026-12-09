import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createFlightServer, type Options } from '../src/server.ts';
import { LIMITS, parsePose } from '../src/protocol.ts';

const ORIGIN = 'https://manuel.kiessling.net';
const servers: ReturnType<typeof createFlightServer>[] = [];
afterEach(async () => {
  while (servers.length) await servers.pop()!.close();
});

async function start(opts: Options = {}) {
  const s = createFlightServer(opts);
  servers.push(s);
  const port = await s.listen(0, '127.0.0.1');
  return { s, port };
}

type Client = { ws: WebSocket; got: any[]; closed: Promise<{ code: number; reason: string }> };
function connect(port: number, origin = ORIGIN, headers: Record<string, string> = {}): Promise<Client> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`, { headers: { origin, ...headers } });
    const got: any[] = [];
    const closed = new Promise<{ code: number; reason: string }>((r) => ws.on('close', (code, reason) => r({ code, reason: reason.toString() })));
    ws.on('message', (d) => got.push(JSON.parse(d.toString())));
    ws.on('open', () => resolve({ ws, got, closed }));
    ws.on('unexpected-response', (_req, res) => reject(new Error(String(res.statusCode))));
    ws.on('error', reject);
  });
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean, ms = 2000) => {
  const t = Date.now();
  while (!f()) {
    if (Date.now() - t > ms) throw new Error('timeout');
    await wait(10);
  }
};
const hello = (c: Client, n: unknown = [0, -1, 0]) => c.ws.send(JSON.stringify({ t: 'h', n }));
const pose = [100, 190, -300, 0.5, 0, 0.1, 35];
/** the position with the sender's clock, as the browser sends it */
let clock = 1000;
const move = () => JSON.stringify([...pose, (clock += 125)]);

describe('Mitfliegen-Server', () => {
  it('begrüßt mit dem selbst zusammengesetzten Namen, zwei sehen sich gegenseitig', async () => {
    const { s, port } = await start();
    const a = await connect(port);
    hello(a, [0, 0, 0]);
    await until(() => a.got.some((m) => m.t === 'w'));
    expect(a.got.find((m) => m.t === 'w')).toMatchObject({ name: 'Flinker Kapellener Kranich', players: [] });
    const b = await connect(port, 'https://manuelkiessling.github.io');
    hello(b, [1, -1, 18]);
    await until(() => b.got.some((m) => m.t === 'w'));
    const wb = b.got.find((m) => m.t === 'w');
    expect(wb.name).toBe('Ruhige Möwe');
    expect(wb.players).toEqual([[a.got[0].id, 'Flinker Kapellener Kranich']]);
    await until(() => a.got.some((m) => m.t === 'j'));
    expect(a.got.find((m) => m.t === 'j')).toEqual({ t: 'j', id: wb.id, name: 'Ruhige Möwe' });
    a.ws.send(move());
    await until(() => b.got.some((m) => m.t === 's' && m.p.length === 1));
    const snap = b.got.find((m) => m.t === 's' && m.p.length === 1);
    expect(snap.n).toBe(2);
    expect(snap.p[0]).toEqual([a.got[0].id, clock, ...pose]);
    // a position goes out once: the next snapshots leave it out until there is a new one, and the same moment
    // again (a page in the background) is no new one
    const sent = () => b.got.filter((m) => m.t === 's').length;
    const before = sent();
    a.ws.send(JSON.stringify([...pose, clock]));
    await wait(350);
    expect(sent()).toBe(before);
    a.ws.send(move());
    await until(() => sent() === before + 1);
    expect(b.got.filter((m) => m.t === 's').at(-1).p[0][1]).toBe(clock);
    expect(s.count()).toBe(2);
    a.ws.close();
    await until(() => b.got.some((m) => m.t === 'l'));
    expect(b.got.find((m) => m.t === 'l')).toEqual({ t: 'l', id: a.got[0].id });
    await until(() => s.count() === 1);
  });

  it('Rundflüge: fünf, solange weniger als drei Menschen fliegen, als solche gekennzeichnet und nicht mitgezählt', async () => {
    const { s, port } = await start({ bots: true });
    const a = await connect(port);
    hello(a, [0, 0, 0]);
    await until(() => a.got.filter((m) => m.t === 'j').length === 5);
    const joins = a.got.filter((m) => m.t === 'j');
    expect(joins.every((m) => m.bot === true && / Rundflug$/.test(m.name))).toBe(true);
    await until(() => a.got.some((m) => m.t === 's' && m.p.length === 5));
    const snap = a.got.find((m) => m.t === 's' && m.p.length === 5);
    expect(snap.n).toBe(1);
    for (const [id, t, ...pose] of snap.p) {
      expect(joins.map((m) => m.id)).toContain(id);
      expect(Number.isInteger(t)).toBe(true);
      expect(parsePose(pose)).toEqual(pose);
    }
    expect(await (await fetch(`http://127.0.0.1:${port}/health`)).json()).toEqual({ ok: true, players: 1, bots: 5 });
    // whoever comes later finds them in the welcome, marked
    const b = await connect(port);
    hello(b, [1, -1, 1]);
    await until(() => b.got.some((m) => m.t === 'w'));
    expect(b.got.find((m) => m.t === 'w').players.filter((p: unknown[]) => p[2] === 1)).toHaveLength(5);
    // three people: the round flights leave
    const c = await connect(port);
    hello(c, [2, -1, 2]);
    await until(() => s.bots() === 0);
    await until(() => a.got.filter((m) => m.t === 'l').length === 5);
    // back to two: they come again; nobody left: gone
    c.ws.close();
    await until(() => s.bots() === 5);
    a.ws.close();
    b.ws.close();
    await until(() => s.bots() === 0);
  });

  it('ohne Schalter keine Rundflüge', async () => {
    const { s, port } = await start();
    const a = await connect(port);
    hello(a);
    await wait(300);
    expect(s.bots()).toBe(0);
    expect(a.got.some((m) => m.t === 'j')).toBe(false);
  });

  it('falsche Herkunft (Origin) wird abgewiesen, localhost nur mit Schalter', async () => {
    const { port } = await start();
    await expect(connect(port, 'https://example.org')).rejects.toThrow('403');
    await expect(connect(port, 'http://localhost:5173')).rejects.toThrow('403');
    await expect(connect(port, '')).rejects.toThrow('403');
    const dev = await start({ allowLocalhost: true });
    const c = await connect(dev.port, 'http://localhost:5173');
    expect(c.ws.readyState).toBe(WebSocket.OPEN);
    await expect(connect(dev.port, 'http://localhost.example.org')).rejects.toThrow('403');
  });

  it('falsche Namensnummern oder Freitext: Verbindung wird getrennt, niemand erfährt davon', async () => {
    const { s, port } = await start();
    const watcher = await connect(port);
    hello(watcher);
    for (const bad of [{ t: 'h', n: [99, 0, 0] }, { t: 'h', n: [0, 0] }, { t: 'h', n: ['Flinke', 0, 0] }, { t: 'h', n: [0, 0, 0], name: 'Freitext' }, { t: 'x' }, 'Hallo', [1, 2, 3, 4, 5, 6, 7]]) {
      const c = await connect(port);
      c.ws.send(JSON.stringify(bad));
      expect((await c.closed).code).toBe(1008);
    }
    const raw = await connect(port);
    raw.ws.send('kein json');
    expect((await raw.closed).code).toBe(1008);
    await wait(150);
    expect(watcher.got.some((m) => m.t === 'j')).toBe(false);
    expect(s.count()).toBe(1);
  });

  it('unplausible Positionen trennen die Verbindung', async () => {
    const { port } = await start();
    for (const bad of [[1e6, 190, 0, 0, 0, 0, 35, 1], [0, 190, 0, 0, 0, 0, 900, 1], [0, -500, 0, 0, 0, 0, 35, 1], [0, 190, 0, 0, 3, 0, 35, 1], [0, 190, 0, 0, 0, 0, 1], [0, 190, 0, 0, 0, 0, '35', 1], [...pose], [...pose, -1], [...pose, 1.5], [...pose, 2e12], [...pose, '9'], { x: 1 }]) {
      const c = await connect(port);
      hello(c);
      c.ws.send(JSON.stringify(bad));
      expect((await c.closed).code).toBe(1008);
    }
    expect(parsePose([1.234, 2, 3, -0.5, 0, 0, 35.04])).toEqual([1.2, 2, 3, Number((Math.PI * 2 - 0.5).toFixed(3)), 0, 0, 35]);
  });

  it('zu viele oder zu große Nachrichten trennen die Verbindung', async () => {
    const { port } = await start();
    const flood = await connect(port);
    hello(flood);
    for (let i = 0; i < 60; i++) flood.ws.send(move());
    expect((await flood.closed).code).toBe(1008);
    const big = await connect(port);
    big.ws.send(JSON.stringify({ t: 'h', n: [0, 0, 0], pad: 'x'.repeat(LIMITS.maxMessage) }));
    expect((await big.closed).code).toBe(1009);
    // the normal pace keeps the connection
    const ok = await connect(port);
    hello(ok);
    for (let i = 0; i < 20; i++) {
      ok.ws.send(move());
      await wait(1000 / LIMITS.sendHz);
    }
    expect(ok.ws.readyState).toBe(WebSocket.OPEN);
  });

  it('höchstens drei Verbindungen je Adresse; hinter dem Proxy zählt X-Forwarded-For', async () => {
    const { port } = await start();
    const c = [await connect(port), await connect(port), await connect(port)];
    await expect(connect(port)).rejects.toThrow('429');
    c[0].ws.close();
    await c[0].closed;
    await wait(50);
    expect((await connect(port)).ws.readyState).toBe(WebSocket.OPEN);
    const proxied = await start({ trustProxy: true });
    for (let i = 0; i < 3; i++) await connect(proxied.port, ORIGIN, { 'x-forwarded-for': '203.0.113.5' });
    await expect(connect(proxied.port, ORIGIN, { 'x-forwarded-for': '203.0.113.5' })).rejects.toThrow('429');
    expect((await connect(proxied.port, ORIGIN, { 'x-forwarded-for': '198.51.100.7' })).ws.readyState).toBe(WebSocket.OPEN);
  });

  it('der Himmel ist voll: wer zu viel ist, bekommt „full“', async () => {
    const { port } = await start({ limits: { maxPlayers: 2, maxPerAddress: 10 } });
    for (let i = 0; i < 2; i++) {
      const c = await connect(port);
      hello(c);
      await until(() => c.got.some((m) => m.t === 'w'));
    }
    const late = await connect(port);
    hello(late);
    const closed = await late.closed;
    expect(late.got).toEqual([{ t: 'full' }]);
    expect(closed.code).toBe(1013);
  });

  it('wer 10 s nichts sendet, fällt heraus (hier verkürzt)', async () => {
    const { s, port } = await start({ limits: { idle: 0.3 } });
    const c = await connect(port);
    hello(c);
    await until(() => s.count() === 1);
    await c.closed;
    await until(() => s.count() === 0);
  });

  it('/health: ok und die Zahl der Mitfliegenden, sonst nichts', async () => {
    const { port } = await start();
    const c = await connect(port);
    hello(c);
    await until(() => c.got.some((m) => m.t === 'w'));
    const r = await fetch(`http://127.0.0.1:${port}/health`);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, players: 1, bots: 0 });
    expect((await fetch(`http://127.0.0.1:${port}/`)).status).toBe(404);
  });

  it('echter Flugverkehr: nur für Seiten, die ihn im Hallo wollen, und nur solange eine da ist', async () => {
    let asked = 0;
    const fake = (async () => {
      asked++;
      return new Response(JSON.stringify({ ac: [{ hex: 'abc', lat: 51.1, lon: 6.6, alt_baro: 9000, gs: 200, track: 10, category: 'A3', flight: 'EWG1AB', r: 'D-AAAA' }] }));
    }) as typeof fetch;
    const { s, port } = await start({ traffic: { fetch: fake, interval: 200, budget: 100 } });
    const plain = await connect(port);
    hello(plain);
    await until(() => plain.got.some((m) => m.t === 'w'));
    await wait(300);
    expect(asked).toBe(0);
    const c = await connect(port);
    c.ws.send(JSON.stringify({ t: 'h', n: [0, -1, 0], r: 1 }));
    await until(() => c.got.some((m) => m.t === 'r'));
    const r = c.got.find((m) => m.t === 'r');
    expect(r.s).toBe(0);
    expect(r.p).toEqual([[1, 51.1, 6.6, Math.round(9000 * 0.3048 - 55), expect.any(Number), expect.any(Number), 0, 0, 1, 'EWG1AB']]);
    expect(JSON.stringify(c.got)).not.toContain('D-AAAA');
    await wait(500);
    expect(plain.got.some((m) => m.t === 'r')).toBe(false);
    expect(s.traffic()?.on).toBe(true);
    c.ws.close();
    await until(() => s.traffic()?.on === false);
    const n = asked;
    await wait(500);
    expect(asked).toBe(n);
  });

  it('ein Hallo mit anderem Zusatz als "r":1 trennt die Verbindung', async () => {
    const { port } = await start({ traffic: { fetch: (async () => new Response('{}')) as typeof fetch } });
    for (const extra of [{ r: 2 }, { x: 1 }, { r: '1' }]) {
      const c = await connect(port);
      c.ws.send(JSON.stringify({ t: 'h', n: [0, -1, 0], ...extra }));
      expect((await c.closed).code).toBe(1008);
    }
  });
});
