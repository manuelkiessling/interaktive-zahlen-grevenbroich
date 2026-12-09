/**
 * Details of airline flights for the pages: the airline (by the first three letters of the call sign), the
 * aircraft type in plain words, and, where known, the route with how far along it the flight is.
 *
 * Routes come from the route files of Virtual Radar Server's standing data (CC0 1.0), served by adsb.lol at
 * vrs-standing-data.adsb.lol: one small file per call sign, looked up once and kept for hours. They are what a
 * flight number usually flies, not what this flight does today: a route is only passed on when the aircraft is
 * where that route would take it (near the great circle between its two airports, or close to one of them, and
 * heading on towards the destination). Otherwise the page shows no route.
 */
import { AIRLINES } from './data/airlines.ts';

/** what goes to the pages: airline, type, and the route (from, its code, to, its code, share of the way done) */
export type FlightInfo = [airline: string, model: string, route: [from: string, fromCode: string, to: string, toCode: string, done: number] | null];

export const airlineOf = (callsign: string) => AIRLINES[callsign.slice(0, 3)] ?? '';

/** the aircraft types seen most over the Rhineland, by their ICAO type designator */
const TYPES: Record<string, string> = {
  A318: 'Airbus A318',
  A319: 'Airbus A319',
  A320: 'Airbus A320',
  A321: 'Airbus A321',
  A19N: 'Airbus A319neo',
  A20N: 'Airbus A320neo',
  A21N: 'Airbus A321neo',
  A306: 'Airbus A300',
  A310: 'Airbus A310',
  A332: 'Airbus A330-200',
  A333: 'Airbus A330-300',
  A338: 'Airbus A330-800',
  A339: 'Airbus A330-900',
  A343: 'Airbus A340-300',
  A346: 'Airbus A340-600',
  A359: 'Airbus A350-900',
  A35K: 'Airbus A350-1000',
  A388: 'Airbus A380',
  BCS1: 'Airbus A220-100',
  BCS3: 'Airbus A220-300',
  B733: 'Boeing 737-300',
  B734: 'Boeing 737-400',
  B737: 'Boeing 737-700',
  B738: 'Boeing 737-800',
  B739: 'Boeing 737-900',
  B37M: 'Boeing 737 MAX 7',
  B38M: 'Boeing 737 MAX 8',
  B39M: 'Boeing 737 MAX 9',
  B3XM: 'Boeing 737 MAX 10',
  B744: 'Boeing 747-400',
  B748: 'Boeing 747-8',
  B752: 'Boeing 757-200',
  B762: 'Boeing 767-200',
  B763: 'Boeing 767-300',
  B764: 'Boeing 767-400',
  B772: 'Boeing 777-200',
  B77L: 'Boeing 777-200LR/F',
  B77W: 'Boeing 777-300ER',
  B778: 'Boeing 777-8',
  B779: 'Boeing 777-9',
  B788: 'Boeing 787-8',
  B789: 'Boeing 787-9',
  B78X: 'Boeing 787-10',
  MD11: 'McDonnell Douglas MD-11',
  E170: 'Embraer 170',
  E75L: 'Embraer 175',
  E75S: 'Embraer 175',
  E190: 'Embraer 190',
  E195: 'Embraer 195',
  E290: 'Embraer 190-E2',
  E295: 'Embraer 195-E2',
  CRJ2: 'Bombardier CRJ200',
  CRJ7: 'Bombardier CRJ700',
  CRJ9: 'Bombardier CRJ900',
  CRJX: 'Bombardier CRJ1000',
  DH8D: 'De Havilland Dash 8-400',
  AT43: 'ATR 42',
  AT45: 'ATR 42',
  AT46: 'ATR 42',
  AT72: 'ATR 72',
  AT75: 'ATR 72',
  AT76: 'ATR 72',
  B462: 'BAe 146',
  B463: 'BAe 146',
  RJ85: 'Avro RJ85',
  RJ1H: 'Avro RJ100',
  F70: 'Fokker 70',
  F100: 'Fokker 100',
  SB20: 'Saab 2000',
  SF34: 'Saab 340',
  D328: 'Dornier 328',
  J328: 'Dornier 328JET',
  C68A: 'Cessna Citation Latitude',
  C56X: 'Cessna Citation Excel',
  C700: 'Cessna Citation Longitude',
  CL35: 'Bombardier Challenger 350',
  GLEX: 'Bombardier Global Express',
  GL7T: 'Bombardier Global 7500',
  PC12: 'Pilatus PC-12',
  PC24: 'Pilatus PC-24',
  E55P: 'Embraer Phenom 300',
  EC35: 'Airbus H135',
  EC45: 'Airbus H145',
  H145: 'Airbus H145',
};

export const modelOf = (type: string) => TYPES[type] ?? (/^[A-Z0-9]{2,4}$/.test(type) ? `Typ ${type}` : '');

/** German names of places the route files name in English */
const PLACES: Record<string, string> = {
  Athens: 'Athen',
  Belgrade: 'Belgrad',
  Brussels: 'Brüssel',
  Bucharest: 'Bukarest',
  Cairo: 'Kairo',
  Cologne: 'Köln',
  Copenhagen: 'Kopenhagen',
  'Frankfurt-am-Main': 'Frankfurt am Main',
  Geneva: 'Genf',
  Gothenburg: 'Göteborg',
  Krakow: 'Krakau',
  Lisbon: 'Lissabon',
  Milan: 'Mailand',
  Moscow: 'Moskau',
  Munich: 'München',
  Naples: 'Neapel',
  Nuremberg: 'Nürnberg',
  Prague: 'Prag',
  Rome: 'Rom',
  Venice: 'Venedig',
  Vienna: 'Wien',
  Warsaw: 'Warschau',
  Zurich: 'Zürich',
  Duesseldorf: 'Düsseldorf',
  Dusseldorf: 'Düsseldorf',
  Florence: 'Florenz',
  Seville: 'Sevilla',
  'The Hague': 'Den Haag',
  Luxembourg: 'Luxemburg',
  Bangalore: 'Bengaluru',
  'Palma De Mallorca': 'Palma',
  'Palma de Mallorca': 'Palma',
  Tenerife: 'Teneriffa',
  'Gran Canaria': 'Gran Canaria',
  Corfu: 'Korfu',
  Crete: 'Kreta',
  Rhodes: 'Rhodos',
  Kos: 'Kos',
};

type Airport = { place: string; code: string; lat: number; lon: number };
type Route = Airport[];

const RAD = Math.PI / 180;
const EARTH = 6_371_000;

/** great circle: distance (radians) and initial bearing from a to b */
function arc(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const [p1, p2, dl] = [a.lat * RAD, b.lat * RAD, (b.lon - a.lon) * RAD];
  const d = 2 * Math.asin(Math.min(1, Math.sqrt(Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2)));
  const bearing = Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl));
  return { d, bearing };
}

/** farthest off the great circle a flight may be, and how close to an airport counts as at it (m) */
const OFF_ROUTE = 300_000;
const AT_AIRPORT = 60_000;

/**
 * The leg of a route that an aircraft at lat/lon flying `track` (radians) is on, with the share of it done; null
 * when it is on none of them. A leg fits when the aircraft is near its great circle and between its ends (or close
 * to one of them), and does not fly away from its destination.
 */
export function legOf(route: Route, lat: number, lon: number, track: number): { from: Airport; to: Airport; done: number } | null {
  const p = { lat, lon };
  let best: { from: Airport; to: Airport; done: number; off: number } | null = null;
  for (let i = 0; i + 1 < route.length; i++) {
    const [a, b] = [route[i], route[i + 1]];
    const ab = arc(a, b);
    const ap = arc(a, p);
    const pb = arc(p, b);
    if (ab.d < 1e-6) continue;
    const xt = Math.asin(Math.max(-1, Math.min(1, Math.sin(ap.d) * Math.sin(ap.bearing - ab.bearing))));
    const along = Math.acos(Math.max(-1, Math.min(1, Math.cos(ap.d) / Math.cos(xt)))) * Math.sign(Math.cos(ap.bearing - ab.bearing) || 1);
    const off = Math.abs(xt) * EARTH;
    const nearEnd = ap.d * EARTH < AT_AIRPORT || pb.d * EARTH < AT_AIRPORT;
    const between = along * EARTH > -AT_AIRPORT && along < ab.d + AT_AIRPORT / EARTH;
    if (!nearEnd && (off > OFF_ROUTE || !between)) continue;
    // flying on towards the destination (not on the way back), unless right at it
    const turnAway = Math.abs(((track - pb.bearing + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
    if (pb.d * EARTH > AT_AIRPORT && turnAway > Math.PI * 0.6) continue;
    const done = Math.max(0, Math.min(1, along / ab.d));
    if (!best || off < best.off) best = { from: a, to: b, done, off };
  }
  return best && { from: best.from, to: best.to, done: best.done };
}

/** one route file of the standing data, as airports; null when it has fewer than two usable ones */
export function parseRoute(json: unknown): Route | null {
  const list = (json as { _airports?: unknown })?._airports;
  if (!Array.isArray(list)) return null;
  const out: Route = [];
  for (const a of list) {
    if (!a || typeof a !== 'object') return null;
    const r = a as Record<string, unknown>;
    if (typeof r.lat !== 'number' || typeof r.lon !== 'number') return null;
    const place = typeof r.location === 'string' && r.location.trim() ? r.location.trim() : typeof r.name === 'string' ? r.name.trim() : '';
    const code = typeof r.iata === 'string' && r.iata ? r.iata : typeof r.icao === 'string' ? r.icao : '';
    if (!place || !code) return null;
    out.push({ place: PLACES[place] ?? place, code: code.slice(0, 4), lat: r.lat, lon: r.lon });
  }
  return out.length >= 2 ? out : null;
}

export const ROUTES = {
  base: 'https://vrs-standing-data.adsb.lol/routes/',
  /** how long a route (or that there is none) is kept, and after a failed request (ms) */
  keep: 6 * 3_600_000,
  retry: 10 * 60_000,
  timeout: 5000,
  /** most call signs kept, and looked up at once */
  max: 3000,
  parallel: 6,
};

/** the route files, looked up once per call sign and kept for hours; nothing about the aircraft goes out but the call sign */
export function createRoutes(opts: { fetch?: typeof fetch; now?: () => number; settings?: Partial<typeof ROUTES> } = {}) {
  const s = { ...ROUTES, ...opts.settings };
  const get = opts.fetch ?? fetch;
  const now = opts.now ?? Date.now;
  const cache = new Map<string, { route: Route | null; until: number }>();
  const pending = new Map<string, Promise<void>>();

  async function load(cs: string) {
    let route: Route | null = null;
    let keep = s.keep;
    try {
      const res = await get(`${s.base}${cs.slice(0, 2)}/${cs}.json`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(s.timeout) });
      if (res.ok) route = parseRoute(await res.json());
      else if (res.status !== 404) keep = s.retry;
    } catch {
      keep = s.retry;
    }
    cache.delete(cs);
    cache.set(cs, { route, until: now() + keep });
    while (cache.size > s.max) cache.delete(cache.keys().next().value!);
  }

  return {
    /** the routes of these call signs, looked up where not known yet; waits at most `wait` ms */
    async prepare(callsigns: string[], wait: number) {
      const t = now();
      const todo = [...new Set(callsigns)].filter((cs) => !pending.has(cs) && !((cache.get(cs)?.until ?? 0) > t));
      const queue = [...todo];
      const worker = async () => {
        for (let cs = queue.shift(); cs; cs = queue.shift()) {
          const p = load(cs).finally(() => pending.delete(cs!));
          pending.set(cs, p);
          await p;
        }
      };
      const all = Promise.all(Array.from({ length: Math.min(s.parallel, queue.length) }, worker));
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([all, new Promise((r) => (timer = setTimeout(r, wait)))]);
      clearTimeout(timer);
    },
    route: (cs: string) => cache.get(cs)?.route ?? null,
    size: () => cache.size,
  };
}

/** the details of one airline flight for the pages */
export function infoOf(callsign: string, type: string, route: Route | null, lat: number, lon: number, track: number): FlightInfo {
  const leg = route && legOf(route, lat, lon, track);
  return [airlineOf(callsign), modelOf(type), leg ? [leg.from.place, leg.from.code, leg.to.place, leg.to.code, Math.round(leg.done * 100) / 100] : null];
}
