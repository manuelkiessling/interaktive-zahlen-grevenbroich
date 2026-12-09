import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTraffic, parseAdsb, type Aircraft } from '../src/traffic.ts';

// made-up aircraft in the shape of an adsb.lol answer (readsb fields)
const ac = (o: Record<string, unknown>) => ({ hex: 'abc123', lat: 51.1, lon: 6.6, alt_baro: 10000, alt_geom: 10300, gs: 250, track: 90, seen_pos: 0, category: 'A3', flight: 'EWG9AB  ', r: 'D-ABCD', t: 'A320', ...o });
const fresh = () => ({ ids: new Map<string, number>(), n: 1 });

describe('parseAdsb', () => {
  it('keeps what the pages need and nothing that identifies an aircraft', () => {
    const s = fresh();
    const [a] = parseAdsb({ ac: [ac({})] }, s.ids, () => s.n++);
    const [id, lat, lon, alt, track, speed, climb, turn, kind, label, info] = a;
    expect(id).toBe(1);
    expect(lat).toBeCloseTo(51.1, 5);
    expect(lon).toBeCloseTo(6.6, 5);
    // geometric height above the ellipsoid, less geoid and ground
    expect(alt).toBe(Math.round(10300 * 0.3048 - 47 - 55));
    expect(track).toBeCloseTo(Math.PI / 2, 3);
    expect(speed).toBeCloseTo((250 * 1852) / 3600, 1);
    expect(climb).toBe(0);
    expect(turn).toBe(0);
    expect(kind).toBe(1);
    expect(label).toBe('EWG9AB');
    // an airline flight: its airline and type in words, no route without a route file
    expect(info).toEqual(['Eurowings', 'Airbus A320', null]);
    expect(JSON.stringify(a)).not.toMatch(/D-ABCD|abc123/);
  });

  it('leaves out aircraft on the ground, without position, with old positions and those that asked not to be shown', () => {
    const s = fresh();
    const list = parseAdsb(
      {
        ac: [
          ac({ hex: 'a', alt_baro: 'ground' }),
          ac({ hex: 'b', lat: undefined }),
          ac({ hex: 'c', seen_pos: 40 }),
          ac({ hex: 'd', dbFlags: 4 }),
          ac({ hex: 'e', dbFlags: 8 }),
          ac({ hex: 'f', alt_geom: undefined, alt_baro: undefined }),
          ac({ hex: 'g' }),
        ],
      },
      s.ids,
      () => s.n++,
    );
    expect(list.map((a) => a[0])).toEqual([1]);
    expect([...s.ids.keys()]).toEqual(['g']);
  });

  it('shows call signs only of airline flights, not registrations or military aircraft', () => {
    const s = fresh();
    const labels = parseAdsb(
      { ac: [ac({ hex: '1', flight: 'DLH4AB' }), ac({ hex: '2', flight: 'DFCYW   ' }), ac({ hex: '3', flight: 'GAF123', dbFlags: 1 }), ac({ hex: '4', flight: undefined }), ac({ hex: '5', flight: 'CHX9' })] },
      s.ids,
      () => s.n++,
    ).map((a) => a[9]);
    expect(labels).toEqual(['DLH4AB', '', '', '', 'CHX9']);
  });

  it('sorts the kinds: helicopters, airliners, small aircraft', () => {
    const s = fresh();
    const kinds = parseAdsb(
      { ac: [ac({ hex: '1', category: 'A7' }), ac({ hex: '2', category: 'A5' }), ac({ hex: '3', category: 'A1' }), ac({ hex: '4', category: undefined, alt_geom: 2000 }), ac({ hex: '5', category: undefined, alt_geom: 30000 })] },
      s.ids,
      () => s.n++,
    ).map((a) => a[8]);
    expect(kinds).toEqual([2, 1, 0, 0, 1]);
  });

  it('moves a position on by its age, keeps numbers between answers and gives new ones to returning aircraft', () => {
    const s = fresh();
    const [a] = parseAdsb({ ac: [ac({ track: 0, gs: 360, seen_pos: 2 })] }, s.ids, () => s.n++);
    // 360 kt = 185.2 m/s, 2 s north
    expect((a[1] - 51.1) * 111_320).toBeCloseTo(370.4, 0);
    expect(parseAdsb({ ac: [ac({})] }, s.ids, () => s.n++)[0][0]).toBe(1);
    parseAdsb({ ac: [] }, s.ids, () => s.n++);
    expect(parseAdsb({ ac: [ac({})] }, s.ids, () => s.n++)[0][0]).toBe(2);
  });

  it('keeps the nearest ones only, and survives answers that are not what they should be', () => {
    const s = fresh();
    const many = Array.from({ length: 10 }, (_, i) => ac({ hex: `h${i}`, dst: 10 - i }));
    expect(parseAdsb({ ac: many }, s.ids, () => s.n++, 3).map((a) => a[0])).toEqual([10, 9, 8]);
    expect(parseAdsb({ ac: many }, s.ids, () => s.n++, 3).length).toBe(3);
    for (const bad of [null, 'x', { ac: 'x' }, { ac: [null, 1, 'x', {}] }]) expect(parseAdsb(bad, s.ids, () => s.n++)).toEqual([]);
  });
});

describe('createTraffic', () => {
  afterEach(() => vi.useRealTimers());

  const answer = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers });

  function setup(settings = {}, reply: () => Response | Promise<Response> = () => answer({ ac: [ac({})] })) {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 11, 9, 12));
    const calls: string[] = [];
    const got: { list: Aircraft[]; state: number }[] = [];
    const t = createTraffic({
      routes: null,
      settings: { interval: 15_000, budget: 3, ...settings },
      fetch: (async (url: string) => {
        calls.push(url);
        return reply();
      }) as typeof fetch,
      onList: (list, _at, state) => got.push({ list, state }),
    });
    return { t, calls, got };
  }

  it('asks only while somebody wants the traffic, at most once an interval', async () => {
    const { t, calls, got } = setup({ budget: 100 });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls.length).toBe(0);
    t.want(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls.length).toBe(1);
    expect(got[0].list.length).toBe(1);
    await vi.advanceTimersByTimeAsync(45_000);
    expect(calls.length).toBe(4);
    t.want(false);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(calls.length).toBe(4);
    // back again within the interval: waits for it
    t.want(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls.length).toBe(4);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls.length).toBe(5);
    // after a longer pause: at once
    t.want(false);
    await vi.advanceTimersByTimeAsync(60_000);
    t.want(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls.length).toBe(6);
    t.stop();
  });

  it('keeps to the daily budget and starts again in the next window', async () => {
    const { t, calls, got } = setup({ budget: 3 });
    t.want(true);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(calls.length).toBe(3);
    expect(got.at(-1)!.state).toBe(1);
    expect(got.at(-1)!.list).toEqual([]);
    expect(t.info().used).toBe(3);
    // the window ends at midnight UTC: just after it, one new request
    await vi.advanceTimersByTimeAsync(12 * 3_600_000 - 10 * 60_000 + 1_000);
    expect(calls.length).toBe(4);
    expect(got.at(-1)!.state).toBe(0);
    t.stop();
  });

  it('dates the list to the moment the answer was made, when that is plausible', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 11, 9, 12));
    const ats: number[] = [];
    const first = Date.now() - 5000;
    let made = first;
    const t = createTraffic({ routes: null, settings: { budget: 100, interval: 15_000 }, fetch: (async () => answer({ now: made, ac: [ac({})] })) as typeof fetch, onList: (_l, at) => ats.push(at) });
    t.want(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(ats[0]).toBe(first);
    made = 0;
    await vi.advanceTimersByTimeAsync(15_000);
    expect(Date.now() - ats[1]).toBeLessThan(10);
    t.stop();
  });

  it('pauses as long as the source says after a 429', async () => {
    const { t, calls, got } = setup({ budget: 100 }, () => answer({}, 429, { 'retry-after': '120' }));
    t.want(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls.length).toBe(1);
    expect(got.at(-1)!.state).toBe(1);
    await vi.advanceTimersByTimeAsync(100_000);
    expect(calls.length).toBe(1);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(calls.length).toBe(2);
    t.stop();
  });

  it('keeps the last list for a while when the source fails, then empties the sky', async () => {
    let fail = false;
    const { t, got } = setup({ budget: 100, stale: 40_000 }, () => {
      if (fail) throw new Error('down');
      return answer({ ac: [ac({})] });
    });
    t.want(true);
    await vi.advanceTimersByTimeAsync(1);
    fail = true;
    await vi.advanceTimersByTimeAsync(15_000);
    expect(got.at(-1)).toMatchObject({ state: 2 });
    expect(got.at(-1)!.list.length).toBe(1);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(got.at(-1)).toMatchObject({ state: 2, list: [] });
    t.stop();
  });
});
