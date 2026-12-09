/**
 * Round flights: while only a few people fly together (fewer than BOTS.below), the server flies BOTS.count planes
 * of its own over the town, so the sky is not empty. They are marked as such (bot: true in the messages, names
 * like "Kapellener Rundflug", not from the name lists of people) and are not counted as people flying along.
 *
 * Each flies like a small plane on a sightseeing tour: from one place of the flight page to another a few
 * kilometres off (WAYPOINTS: the beams of the page, thinned out), turning at most about 7° a second and banking
 * for it, between 400 and 900 m high (above the highest chimney and cooling tower of the area), at 110 to 160 km/h,
 * now and then a little higher or lower, faster or slower. No dependencies, nothing stored.
 */
import type { Pose } from './protocol.ts';

export const BOTS = {
  /** how many round flights */
  count: 5,
  /** they fly only while fewer people than this fly together (and at least one) */
  below: 3,
  /** m/s */
  minSpeed: 30,
  maxSpeed: 45,
  /** metres */
  minAlt: 400,
  maxAlt: 900,
  /** rad/s, the steepest turn (about 7° a second) */
  turnRate: 0.12,
  /** metres to a place before heading for the next */
  arrive: 450,
  /** metres to the next place: not too close, not across the whole map */
  minLeg: 1500,
  maxLeg: 6000,
};

/** places to fly between: the places of the flight page, at least 500 m apart (metres, x east, z south of the
 *  town hall; from src/flug/landmarks.ts, see pickWaypoints; a test keeps both in step) */
export const WAYPOINTS: [x: number, z: number][] = [
  [2300, -1380], [990, 1120], [420, 450], [-300, 280], [6280, -3130], [1270, -500], [-970, 5000], [380, 5600],
  [2040, -4140], [-1520, 2180], [150, 1920], [-1460, -390], [-550, -1740], [6640, -3550], [300, -200],
  [1030, -1070], [1950, 1110], [-1200, -1260], [2930, -1900], [2300, -4600], [-2640, 1960], [590, 2710],
  [480, -5130], [-1800, 2790], [-540, -580], [4870, -3950], [80, -3730], [1590, -1050], [2050, -1930],
];

/** the places for WAYPOINTS: rounded to 10 m, each at least 500 m from those before it */
export function pickWaypoints(points: readonly { x: number; z: number }[]): [number, number][] {
  const kept: [number, number][] = [];
  for (const p of points) {
    const x = Math.round(p.x / 10) * 10;
    const z = Math.round(p.z / 10) * 10;
    if (kept.every(([a, b]) => Math.hypot(a - x, b - z) >= 500)) kept.push([x, z]);
  }
  return kept;
}

/** names of the round flights: clearly no person's (the people's names come from names.ts) */
const PLACES = ['Grevenbroicher', 'Kapellener', 'Wevelinghovener', 'Hemmerdener', 'Gustorfer', 'Neuenhausener', 'Frimmersdorfer', 'Neukirchener', 'Elsener'];
export const botName = (i: number) => `${PLACES[i % PLACES.length]} Rundflug`;

export type Bot = {
  id: number;
  name: string;
  x: number;
  y: number;
  z: number;
  heading: number;
  pitch: number;
  bank: number;
  speed: number;
  /** index in WAYPOINTS */
  target: number;
  /** the last places, not to be chosen again at once */
  recent: number[];
  alt: number;
  pace: number;
  /** seconds until the next change of height or pace, and on the way to the current place */
  change: number;
  onLeg: number;
};

const wrap = (d: number) => {
  d %= Math.PI * 2;
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d;
};
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const between = (rnd: () => number, a: number, b: number) => a + (b - a) * rnd();

function nextTarget(b: { x: number; z: number; recent: number[] }, rnd: () => number, places = WAYPOINTS) {
  const free = places.map((_, i) => i).filter((i) => !b.recent.includes(i));
  const fit = free.filter((i) => {
    const d = Math.hypot(places[i][0] - b.x, places[i][1] - b.z);
    return d >= BOTS.minLeg && d <= BOTS.maxLeg;
  });
  const from = fit.length ? fit : free;
  return from[Math.floor(rnd() * from.length)];
}

/** a new round flight somewhere over the town, already under way */
export function createBot(id: number, index: number, rnd: () => number = Math.random, places = WAYPOINTS): Bot {
  const [px, pz] = places[Math.floor(rnd() * places.length)];
  const a = rnd() * Math.PI * 2;
  const r = between(rnd, 300, 1500);
  const b: Bot = {
    id,
    name: botName(index),
    x: px + Math.sin(a) * r,
    y: between(rnd, BOTS.minAlt, BOTS.maxAlt),
    z: pz - Math.cos(a) * r,
    heading: rnd() * Math.PI * 2,
    pitch: 0,
    bank: 0,
    speed: between(rnd, BOTS.minSpeed, BOTS.maxSpeed),
    target: 0,
    recent: [],
    alt: 0,
    pace: 0,
    change: between(rnd, 10, 40),
    onLeg: 0,
  };
  b.alt = b.y;
  b.pace = b.speed;
  b.target = nextTarget(b, rnd, places);
  return b;
}

/** the round flight `dt` seconds on */
export function stepBot(b: Bot, dt: number, rnd: () => number = Math.random, places = WAYPOINTS) {
  const [tx, tz] = places[b.target];
  b.onLeg += dt;
  // there (or circling too long): on to the next place
  if (Math.hypot(tx - b.x, tz - b.z) < BOTS.arrive || b.onLeg > 300) {
    b.recent = [b.target, ...b.recent].slice(0, 3);
    b.target = nextTarget(b, rnd, places);
    b.onLeg = 0;
  }
  const [nx, nz] = places[b.target];
  // now and then a little higher or lower, faster or slower
  b.change -= dt;
  if (b.change <= 0) {
    b.alt = between(rnd, BOTS.minAlt, BOTS.maxAlt);
    b.pace = between(rnd, BOTS.minSpeed, BOTS.maxSpeed);
    b.change = between(rnd, 20, 60);
  }
  // turn towards the place, gently, and bank for it like a real plane (tan bank = speed · turn rate / g)
  const want = Math.atan2(nx - b.x, -(nz - b.z));
  const rate = clamp(wrap(want - b.heading) * 0.4, -BOTS.turnRate, BOTS.turnRate);
  b.heading = (((b.heading + rate * dt) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const k = 1 - Math.exp(-dt / 1.2);
  b.bank += (Math.atan((b.speed * rate) / 9.81) - b.bank) * k;
  b.speed += (b.pace - b.speed) * (1 - Math.exp(-dt / 8));
  // climb or sink at most 2.5 m/s, the nose a little up or down for it
  const climb = clamp((b.alt - b.y) * 0.05, -2.5, 2.5);
  b.pitch += (Math.asin(climb / b.speed) - b.pitch) * k;
  const c = Math.cos(b.pitch);
  b.x += Math.sin(b.heading) * c * b.speed * dt;
  b.y += Math.sin(b.pitch) * b.speed * dt;
  b.z += -Math.cos(b.heading) * c * b.speed * dt;
}

export const botPose = (b: Bot): Pose => [b.x, b.y, b.z, b.heading, b.pitch, b.bank, b.speed];
