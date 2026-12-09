/**
 * The messages between the flight page and the server, and the limits both sides keep. Small JSON, no
 * dependencies, no TypeScript-only syntax (used as it is by Node and by the browser).
 *
 * Browser → server
 *   {"t":"h","n":[a,p,n]}           hello, once, first: the three list numbers of the name (names.ts);
 *                                    with "r":1 also the real air traffic (traffic.ts)
 *   [x,y,z,heading,pitch,bank,speed,t] the own position, about 8 times a second (metres, radians, m/s), and t,
 *                                    the browser's own clock (ms) when it was taken: the others move along
 *                                    that clock, so that neither the server's rhythm nor the network shakes them
 * Server → browser
 *   {"t":"w","id":7,"name":"…","players":[[id,"name"],…]}   welcome, with everybody already there ([id,"name",1]:
 *                                                              a round flight of the server, bots.ts)
 *   {"t":"j","id":8,"name":"…"} / {"t":"l","id":8}           somebody joins / leaves ("bot":true: a round flight)
 *   {"t":"s","n":3,"p":[[id,t,x,y,z,h,p,b,s],…]}             snapshot, 10 times a second, with the positions
 *                                                              that are new since the last one (t: sender's clock)
 *   {"t":"r","s":0,"a":800,"p":[[id,lat,lon,alt,track,speed,climb,turn,kind,"EWG9AB"],…]}
 *                                                              real air traffic (only with "r":1), once a minute and
 *                                                              at the hello: a = age of the list (ms), s = state
 *                                                              of the source (traffic.ts)
 *   {"t":"full"}                                               no room (then the server closes)
 * Anything else, too large, too often or implausible ends the connection (code 1008).
 */

import type { Aircraft, TrafficState } from './traffic.ts';

export const LIMITS = {
  /** people flying at the same time */
  maxPlayers: 50,
  /** connections from one address at the same time (counted in memory only) */
  maxPerAddress: 3,
  /** bytes of one message from the browser */
  maxMessage: 160,
  /** messages a second on average, and the burst allowed on top */
  rate: 12,
  burst: 24,
  /** seconds without a message before the server drops someone */
  idle: 10,
  /** snapshots a second from the server, positions a second from the browser */
  snapshotHz: 10,
  sendHz: 8,
};

/**
 * Where a plane can be: the map of the flight with room to spare (the town reaches about −4 to 8 km east and
 * −6.5 to 7.5 km south of the town hall; the flight turns back 1.5 km beyond). Metres, x east, z south.
 */
export const AREA = { minX: -12000, maxX: 16000, minZ: -14000, maxZ: 15000, minY: -10, maxY: 2500, maxSpeed: 250, maxAngle: 1.7 };

export type Pose = [x: number, y: number, z: number, heading: number, pitch: number, bank: number, speed: number];

const r1 = (v: number) => Math.round(v * 10) / 10;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const TAU = Math.PI * 2;

/** a position from the browser, checked and rounded, or null when it is no plausible position */
export function parsePose(v: unknown): Pose | null {
  if (!Array.isArray(v) || v.length !== 7 || !v.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  const [x, y, z, h, p, b, s] = v as number[];
  if (x < AREA.minX || x > AREA.maxX || z < AREA.minZ || z > AREA.maxZ || y < AREA.minY || y > AREA.maxY) return null;
  if (s < 0 || s > AREA.maxSpeed || Math.abs(p) > AREA.maxAngle || Math.abs(b) > AREA.maxAngle || Math.abs(h) > 100) return null;
  return [r1(x), r1(y), r1(z), r3(((h % TAU) + TAU) % TAU), r3(p), r3(b), r1(s)];
}

/** the latest a sender's clock may say (ms; about 31 years, far beyond any page that stays open) */
export const MAX_CLOCK = 1e12;

/** a position with the sender's clock from the browser, checked and rounded, or null when it is implausible */
export function parseMove(v: unknown): { t: number; pose: Pose } | null {
  if (!Array.isArray(v) || v.length !== 8) return null;
  const t = v[7];
  if (typeof t !== 'number' || !Number.isInteger(t) || t < 0 || t > MAX_CLOCK) return null;
  const pose = parsePose(v.slice(0, 7));
  return pose && { t, pose };
}

/** the own position as the browser sends it, with the time it was taken (the browser's own clock, ms) */
export const encodeMove = (p: Pose, t: number) => JSON.stringify([r1(p[0]), r1(p[1]), r1(p[2]), r3(p[3]), r3(p[4]), r3(p[5]), r1(p[6]), Math.round(t)]);

export type ServerMessage =
  | { t: 'w'; id: number; name: string; players: [id: number, name: string, bot?: 1][] }
  | { t: 'j'; id: number; name: string; bot?: true }
  | { t: 'l'; id: number }
  | { t: 's'; n: number; p: [id: number, t: number, ...pose: Pose][] }
  | { t: 'r'; s: TrafficState; a: number; p: Aircraft[] }
  | { t: 'full' };

/** the production address of the server (the only one the page's Content-Security-Policy allows) */
export const SERVER_URL = 'wss://grevenbroich-flug.manuel.kiessling.net';
