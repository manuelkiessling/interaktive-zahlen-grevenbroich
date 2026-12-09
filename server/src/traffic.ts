/**
 * Real air traffic around Grevenbroich (prototype): the server asks adsb.lol, an open collection of ADS-B
 * positions (the data aircraft broadcast themselves, received by volunteers; database licence ODbL 1.0), for the
 * aircraft within 15 nautical miles of the town hall, and passes them on to those pages that asked for them in
 * their hello. One request serves everybody, and requests are only made while at least one such page is
 * connected: at most one every `interval` (a minute), and never more than `budget` in a day (adsb.lol allows 500 a day
 * without a key, counted in a 24-hour window aligned to the Unix epoch). Nothing is stored or logged.
 *
 * What goes out is less than what comes in: no registration, no transponder address (the aircraft get numbers of
 * their own, valid while they stay in the area); a call sign only when it is that of an airline flight (three
 * letters and a number, e.g. EWG9AB), never for aircraft without one (private aircraft use their registration).
 * Only airline flights come with details: airline, aircraft type and, where known, the route (flights.ts).
 * Aircraft whose owners asked not to be shown (the PIA and LADD flags) are left out entirely.
 */

import { createRoutes, infoOf, type FlightInfo } from './flights.ts';

/** settings; key (x-api-key of adsb.lol) raises the daily limit, it comes from the environment */
export const TRAFFIC = {
  url: 'https://api.adsb.lol/v2/point/51.0892/6.5899/15',
  /** once a minute: precise enough for a picture of the sky, and the daily limit lasts for hours of flying */
  interval: 60_000,
  budget: 450,
  /** adsb.lol answers in 0.3 to 8 s, now and then more: up to just below the interval */
  timeout: 14_000,
  /** most aircraft passed on (the nearest) */
  max: 60,
  /** a list older than this is dropped when no new one comes (ms; two missed requests) */
  stale: 150_000,
  key: '' as string | undefined,
};

/**
 * One aircraft as it goes to the pages: position at the moment the list was made (degrees), height above the
 * ground of Grevenbroich (m), track (radians, 0 north, clockwise), ground speed (m/s), climb (m/s), turn rate
 * (radians a second, positive to the right), kind (0 small aircraft, 1 airliner, 2 helicopter), call sign or '',
 * and for airline flights their details (null for the others).
 */
export type Aircraft = [id: number, lat: number, lon: number, alt: number, track: number, speed: number, climb: number, turn: number, kind: 0 | 1 | 2, label: string, info?: FlightInfo | null];

/** state of the source as the pages see it: 0 fine, 1 the requests of the day are used up, 2 not reachable */
export type TrafficState = 0 | 1 | 2;

const FT = 0.3048;
const KT = 1852 / 3600;
const R = Math.PI / 180;
/** height of the ground at Grevenbroich above sea level, and of the geoid above the WGS84 ellipsoid there (m) */
const GROUND = 55;
const GEOID = 47;
const PIA = 4;
const LADD = 8;
const MILITARY = 1;
/** an airline flight: ICAO airline code and flight number */
const AIRLINE = /^[A-Z]{3}\d[A-Z0-9]{0,4}$/;

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;

/**
 * The aircraft of one answer of adsb.lol, moved on to the moment of the answer (each position is a little older,
 * seen_pos), nearest first. ids keeps the numbers of the aircraft between answers; aircraft not in this answer
 * lose theirs.
 */
export function parseAdsb(json: unknown, ids: Map<string, number>, next: () => number, max = TRAFFIC.max, routes?: (callsign: string) => Parameters<typeof infoOf>[2]): Aircraft[] {
  const list = (json as { ac?: unknown })?.ac;
  if (!Array.isArray(list)) return [];
  const out: { d: number; a: Aircraft; hex: string }[] = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    const hex = typeof r.hex === 'string' ? r.hex : '';
    const flags = num(r.dbFlags) ? r.dbFlags : 0;
    if (!hex || flags & (PIA | LADD)) continue;
    if (!num(r.lat) || !num(r.lon) || r.alt_baro === 'ground') continue;
    const age = num(r.seen_pos) ? r.seen_pos : 0;
    if (age > 20) continue;
    const alt = num(r.alt_geom) ? r.alt_geom * FT - GEOID - GROUND : num(r.alt_baro) ? r.alt_baro * FT - GROUND : null;
    if (alt === null) continue;
    const speed = num(r.gs) ? r.gs * KT : 0;
    const track = num(r.track) ? r.track * R : num(r.true_heading) ? r.true_heading * R : 0;
    const rate = num(r.geom_rate) ? r.geom_rate : num(r.baro_rate) ? r.baro_rate : 0;
    const climb = (rate * FT) / 60;
    const turn = num(r.track_rate) ? Math.max(-0.1, Math.min(0.1, r.track_rate * R)) : 0;
    // on to the moment of the answer, straight on (a few seconds at most)
    const north = Math.cos(track) * speed * age;
    const east = Math.sin(track) * speed * age;
    const lat = r.lat + north / 111_320;
    const lon = r.lon + east / (111_320 * Math.cos(r.lat * R));
    const cat = typeof r.category === 'string' ? r.category : '';
    const kind: 0 | 1 | 2 = cat === 'A7' ? 2 : ['A3', 'A4', 'A5', 'A6'].includes(cat) ? 1 : cat ? 0 : alt > 4500 ? 1 : 0;
    const flight = typeof r.flight === 'string' ? r.flight.trim().toUpperCase() : '';
    const label = !(flags & MILITARY) && AIRLINE.test(flight) ? flight : '';
    const heading = ((track % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const info = label ? infoOf(label, typeof r.t === 'string' ? r.t.trim().toUpperCase() : '', routes?.(label) ?? null, lat, lon, heading) : null;
    let id = ids.get(hex);
    if (id === undefined) ids.set(hex, (id = next()));
    const d = num(r.dst) ? r.dst : Math.hypot(lat - 51.0892, (lon - 6.5899) * 0.63);
    out.push({
      d,
      hex,
      a: [id, round(lat, 5), round(lon, 5), Math.max(20, Math.round(alt)), round(heading, 3), round(speed, 1), round(climb, 1), round(turn, 4), kind, label, info],
    });
  }
  out.sort((a, b) => a.d - b.d);
  const kept = out.slice(0, max);
  const keep = new Set(kept.map((o) => o.hex));
  for (const hex of [...ids.keys()]) if (!keep.has(hex)) ids.delete(hex);
  return kept.map((o) => o.a);
}

const DAY = 86_400_000;

/**
 * The poller: want(true) while pages want the traffic, want(false) when none does. onList gets every new list,
 * with the time it was made, and the state of the source.
 */
export function createTraffic(opts: { settings?: Partial<typeof TRAFFIC>; fetch?: typeof fetch; now?: () => number; routes?: ReturnType<typeof createRoutes> | null; onList: (list: Aircraft[], at: number, state: TrafficState) => void }) {
  const s = { ...TRAFFIC, ...opts.settings };
  const get = opts.fetch ?? fetch;
  const now = opts.now ?? Date.now;
  // the routes of airline flights (another host, its own small requests; not counted in the budget)
  const routes = opts.routes === undefined ? createRoutes({ fetch: get, now }) : opts.routes;
  const ids = new Map<string, number>();
  let nextId = 1;
  let on = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let busy = false;
  let lastAsk = -Infinity;
  /** requests in the current 24-hour window, and which window that is */
  let used = 0;
  let windowNo = -1;
  /** no requests before this moment (a 429 of the source, or the day's requests used up) */
  let pauseUntil = 0;
  let latest: { list: Aircraft[]; at: number; state: TrafficState } = { list: [], at: 0, state: 0 };

  const publish = (list: Aircraft[], at: number, state: TrafficState) => {
    latest = { list, at, state };
    opts.onList(list, at, state);
  };

  async function ask() {
    timer = undefined;
    if (!on || busy) return;
    const t = now();
    const w = Math.floor(t / DAY);
    if (w !== windowNo) {
      windowNo = w;
      used = 0;
    }
    if (used >= s.budget) pauseUntil = Math.max(pauseUntil, (w + 1) * DAY);
    if (t < pauseUntil) {
      if (latest.state !== 1 || latest.list.length) publish([], t, 1);
      return schedule(Math.min(pauseUntil - t, 10 * 60_000));
    }
    busy = true;
    used++;
    lastAsk = t;
    try {
      const res = await get(s.url, { headers: { accept: 'application/json', ...(s.key ? { 'x-api-key': s.key } : {}) }, signal: AbortSignal.timeout(s.timeout) });
      if (res.status === 429) {
        const after = Number(res.headers.get('retry-after'));
        pauseUntil = now() + (Number.isFinite(after) && after > 0 ? after * 1000 : 10 * 60_000);
        publish([], now(), 1);
      } else if (!res.ok) throw new Error(String(res.status));
      else {
        const body = (await res.json()) as { now?: unknown; ac?: unknown };
        // routes of airline flights not known yet: a few seconds at most, the rest comes with the next list
        if (routes && Array.isArray(body?.ac)) {
          const cs = body.ac.map((a) => (a && typeof a.flight === 'string' ? a.flight.trim().toUpperCase() : '')).filter((f) => AIRLINE.test(f));
          await routes.prepare(cs, 4000);
        }
        // the moment the answer was made (its own clock, when plausible): a slow answer is older than it arrives
        const t2 = now();
        const made = typeof body?.now === 'number' && Math.abs(body.now - t2) < 60_000 ? Math.min(body.now, t2) : t2;
        publish(parseAdsb(body, ids, () => nextId++, s.max, routes ? routes.route : undefined), made, 0);
      }
    } catch {
      // unreachable or no answer: the last list stays for a while, then the sky is empty
      const t2 = now();
      if (t2 - latest.at > s.stale) publish([], t2, 2);
      else if (latest.state !== 2) publish(latest.list, latest.at, 2);
    } finally {
      busy = false;
    }
    schedule(s.interval);
  }

  function schedule(ms: number) {
    if (!on) return;
    clearTimeout(timer);
    timer = setTimeout(ask, ms);
  }

  return {
    want(v: boolean) {
      if (v === on) return;
      on = v;
      if (!on) {
        clearTimeout(timer);
        timer = undefined;
        return;
      }
      // the first page after a pause: at once, unless the last request was only a moment ago
      schedule(Math.max(0, lastAsk + s.interval - now()));
    },
    latest: () => latest,
    /** for /health: requests in the current window and aircraft in the last list */
    info: () => ({ on, used, budget: s.budget, aircraft: latest.list.length, state: latest.state }),
    stop() {
      on = false;
      clearTimeout(timer);
    },
  };
}
