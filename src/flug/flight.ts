/**
 * A forgiving, arcade-like flight model. The stick banks the plane (and the bank turns it) and raises or lowers the
 * nose; speed comes in a few steps. Nothing can crash: near the ground and the tall buildings the nose is lifted
 * gently, above the ceiling it is lowered, and beyond the edge of the map the plane turns back on its own.
 * Pure logic, no three.js: tests/flug.test.ts flies it.
 */
export const SPEEDS = [35, 60, 100, 160]; // m/s
export const START_ALT = 190;
export const MIN_AGL = 45; // metres above ground or the highest structure nearby
/** high enough to meet approaches to Düsseldorf passing by (real air traffic, traffic.ts) */
export const CEILING = 2000;
export const MAX_BANK = 0.75; // rad
export const MAX_PITCH = 0.38; // rad
const TURN = 0.6; // rad/s at full bank

export type Input = { x: number; y: number };
export type Flight = {
  x: number;
  y: number;
  z: number;
  /** 0 = north (-z), clockwise */
  heading: number;
  pitch: number;
  bank: number;
  speed: number;
  gear: number;
  /** a heading the plane steers to on its own (autopilot towards a light beam, or back into the map) */
  target: { x: number; z: number } | null;
  /** 'edge' when the plane turns back at the edge of the map */
  assist: 'edge' | 'course' | null;
};

export const newFlight = (x = 0, z = 600, heading = 0): Flight => ({ x, y: START_ALT, z, heading, pitch: 0, bank: 0, speed: SPEEDS[1], gear: 1, target: null, assist: null });

export const forward = (f: Flight) => ({ x: Math.sin(f.heading) * Math.cos(f.pitch), y: Math.sin(f.pitch), z: -Math.cos(f.heading) * Math.cos(f.pitch) });

/** angle from a to b in (-π, π] */
export const angleDiff = (a: number, b: number) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};
export const headingTo = (fx: number, fz: number, tx: number, tz: number) => Math.atan2(tx - fx, -(tz - fz));

const ease = (dt: number, rate: number) => 1 - Math.exp(-dt * rate);

export type Bounds = { cx: number; cz: number; radius: number };

export function step(f: Flight, input: Input, dt: number, ground: (x: number, z: number) => number, bounds: Bounds) {
  dt = Math.min(dt, 0.1);
  const steering = Math.abs(input.x) > 0.15 || Math.abs(input.y) > 0.15;
  if (steering && f.assist === 'course') {
    f.target = null;
    f.assist = null;
  }

  // edge of the map: turn back towards the middle
  const dist = Math.hypot(f.x - bounds.cx, f.z - bounds.cz);
  let ix = input.x;
  let iy = input.y;
  if (dist > bounds.radius) {
    f.assist = 'edge';
    const want = headingTo(f.x, f.z, bounds.cx, bounds.cz);
    ix = Math.max(-1, Math.min(1, angleDiff(f.heading, want) * 1.6));
  } else if (f.assist === 'edge') {
    f.assist = f.target ? 'course' : null;
  }
  if (f.assist === 'course' && f.target) {
    const want = headingTo(f.x, f.z, f.target.x, f.target.z);
    ix = Math.max(-1, Math.min(1, angleDiff(f.heading, want) * 1.6));
    // level off around the height of the signs
    iy = Math.max(-1, Math.min(1, (START_ALT - f.y) / 120));
    if (Math.hypot(f.target.x - f.x, f.target.z - f.z) < 450) {
      f.target = null;
      f.assist = null;
    }
  }

  f.bank += (ix * MAX_BANK - f.bank) * ease(dt, 2.6);
  f.heading = (f.heading + dt * TURN * (f.bank / MAX_BANK)) % (Math.PI * 2);

  let pitchTarget = iy * MAX_PITCH;
  const floor = Math.max(MIN_AGL, ground(f.x, f.z) + 30, ground(f.x + forward(f).x * 150, f.z + forward(f).z * 150) + 30);
  if (f.y < floor + 50) pitchTarget = Math.max(pitchTarget, ((floor + 50 - f.y) / 50) * MAX_PITCH * 0.8);
  if (f.y > CEILING - 150) pitchTarget = Math.min(pitchTarget, (-(f.y - (CEILING - 150)) / 150) * MAX_PITCH);
  f.pitch += (pitchTarget - f.pitch) * ease(dt, 2.2);

  f.speed += (SPEEDS[f.gear] - f.speed) * ease(dt, 0.9);
  const fw = forward(f);
  f.x += fw.x * f.speed * dt;
  f.y += fw.y * f.speed * dt;
  f.z += fw.z * f.speed * dt;
  if (f.y < floor) f.y += (floor - f.y) * ease(dt, 4);
  if (f.y > CEILING) f.y = CEILING;
}

export function setGear(f: Flight, gear: number) {
  f.gear = Math.max(0, Math.min(SPEEDS.length - 1, gear));
}

/** puts the plane some way before a place, heading towards it (from where it is now) */
export function jumpTo(f: Flight, tx: number, tz: number, distance = 750, heading?: number) {
  let h = heading ?? headingTo(f.x, f.z, tx, tz);
  if (heading === undefined && Math.hypot(tx - f.x, tz - f.z) < 1) h = 0;
  f.x = tx - Math.sin(h) * distance;
  f.z = tz + Math.cos(h) * distance;
  f.y = START_ALT;
  f.heading = h;
  f.pitch = 0;
  f.bank = 0;
  f.target = null;
  f.assist = null;
}
