/**
 * A forgiving, arcade-like flight model. The stick banks the plane (and the bank turns it) and raises or lowers the
 * nose; speed comes in a few steps. Nothing can crash: near the ground and the tall buildings the nose is lifted
 * gently, above the ceiling it is lowered, and beyond the edge of the map the plane turns back on its own.
 * With the landing gear down the plane may come lower inside the approach corridor of a landing strip (airfield.ts),
 * touch down there, roll out and take off again.
 * Pure logic, no three.js: tests/flug.test.ts flies it.
 */
import { APPROACH, ENTRY, ON_GROUND, RUNWAYS, chooseEnd, corridorFloor, relative, runwayEnds, zoneAt, type Runway, type RunwayEnd } from './airfield';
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
  /** 'edge' when the plane turns back at the edge of the map; 'landing' while it flies the approach on its own */
  assist: 'edge' | 'course' | 'landing' | null;
  /** the landing gear is down */
  wheels: boolean;
  /** in the air, rolling or standing on a strip, or rolling to take off */
  mode: 'air' | 'ground' | 'takeoff';
  /** the strip of the guided approach, and whether the plane has joined its centre line yet */
  land: { rw: Runway; end: RunwayEnd; joined: boolean } | null;
  /** just took off: the plane climbs to the height of the signs, and the gear comes up on the way */
  climbing: boolean;
};

export const newFlight = (x = 0, z = 600, heading = 0): Flight => ({
  x,
  y: START_ALT,
  z,
  heading,
  pitch: 0,
  bank: 0,
  speed: SPEEDS[1],
  gear: 1,
  target: null,
  assist: null,
  wheels: false,
  mode: 'air',
  land: null,
  climbing: false,
});

/** braking on the ground and speeding up for the take-off (m/s²), and the speed at which the plane lifts off */
export const BRAKE = 7;
export const ROLL = 6;
export const LIFT_OFF = 30;
/** the gear comes up by itself this high after a take-off */
const GEAR_UP = 110;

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

export function step(f: Flight, input: Input, dt: number, ground: (x: number, z: number) => number, bounds: Bounds, runways: readonly Runway[] = RUNWAYS) {
  dt = Math.min(dt, 0.1);
  if (f.mode === 'ground') return roll(f, dt, runways);
  if (f.mode === 'takeoff') return takeOff(f, dt);
  const steering = Math.abs(input.x) > 0.15 || Math.abs(input.y) > 0.15;
  if (steering && (f.assist === 'course' || f.assist === 'landing')) {
    f.target = null;
    f.assist = null;
    f.land = null;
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
  if (f.assist === 'landing' && f.land) {
    [ix, iy] = guide(f, f.land);
    // quicker on the way to the corridor, slowest from where it joins the centre line
    f.gear = f.land.joined ? 0 : Math.max(f.gear, 1);
  }
  // after a take-off the plane keeps climbing until the gear is up, unless the reader steers up or down
  if (f.climbing && Math.abs(input.y) < 0.15) iy = Math.max(iy, 0.55);

  f.bank += (ix * MAX_BANK - f.bank) * ease(dt, 2.6);
  f.heading = (f.heading + dt * TURN * (f.bank / MAX_BANK)) % (Math.PI * 2);

  let pitchTarget = iy * MAX_PITCH;
  // the lowest the plane may be here and a little ahead: above the roofs, or with the gear down in a corridor lower
  const floorAt = (x: number, z: number) => (f.wheels ? corridorFloor(runways, x, z) : null) ?? Math.max(MIN_AGL, ground(x, z) + 30);
  const ahead = forward(f);
  const floor = Math.max(floorAt(f.x, f.z), floorAt(f.x + ahead.x * 150, f.z + ahead.z * 150));
  // the nose is lifted when the plane comes close to it; in a corridor only shortly before, above the strip not at all
  const zone = f.wheels ? zoneAt(runways, f.x, f.z) : null;
  const band = zone?.kind === 'strip' ? 0 : zone ? 12 : 50;
  if (band && f.y < floor + band) pitchTarget = Math.max(pitchTarget, ((floor + band - f.y) / band) * MAX_PITCH * 0.8);
  if (f.y > CEILING - 150) pitchTarget = Math.min(pitchTarget, (-(f.y - (CEILING - 150)) / 150) * MAX_PITCH);
  f.pitch += (pitchTarget - f.pitch) * ease(dt, 2.2);

  f.speed += (SPEEDS[f.gear] - f.speed) * ease(dt, 0.9);
  const fw = forward(f);
  f.x += fw.x * f.speed * dt;
  f.y += fw.y * f.speed * dt;
  f.z += fw.z * f.speed * dt;
  if (f.y < floor) f.y += (floor - f.y) * ease(dt, 4);
  if (f.y > CEILING) f.y = CEILING;
  if (f.climbing && f.y > GEAR_UP) f.wheels = false;
  if (f.climbing && f.y > START_ALT - 10) f.climbing = false;
  // wheels on the strip: touch down
  if (f.wheels && f.y <= ON_GROUND + 0.4 && zoneAt(runways, f.x, f.z)?.kind === 'strip') {
    f.mode = 'ground';
    f.y = ON_GROUND;
    f.target = null;
    f.assist = null;
    f.land = null;
  }
}

/** the end of a strip the plane rolls along: the one whose direction is closest to the heading */
function rollEnd(f: Flight, runways: readonly Runway[]) {
  const zn = zoneAt(runways, f.x, f.z);
  const rw = zn?.rw ?? runways[0];
  const ends = runwayEnds(rw);
  const off = (e: RunwayEnd) => Math.abs(angleDiff(f.heading, e.heading));
  return { rw, end: off(ends[0]) <= off(ends[1]) ? ends[0] : ends[1] };
}

/** on the ground: wings level, nose straight along the strip, braking to a stop before its end */
function roll(f: Flight, dt: number, runways: readonly Runway[]) {
  const { rw, end } = rollEnd(f, runways);
  f.bank += (0 - f.bank) * ease(dt, 6);
  f.pitch += (0 - f.pitch) * ease(dt, 6);
  f.heading = (f.heading + angleDiff(f.heading, end.heading) * ease(dt, 2) + Math.PI * 2) % (Math.PI * 2);
  const { d, s } = relative(end, f.x, f.z);
  const left = rw.length + d;
  // brake harder when the end comes close
  const brake = Math.max(BRAKE, (f.speed * f.speed) / Math.max(1, 2 * (left - 25)));
  f.speed = Math.max(0, f.speed - brake * dt);
  if (left < 20) f.speed = 0;
  f.x += Math.sin(f.heading) * f.speed * dt;
  f.z += -Math.cos(f.heading) * f.speed * dt;
  // and back towards the middle of the strip
  const back = -s * ease(dt, 1.2);
  f.x += -end.dz * back;
  f.z += end.dx * back;
  f.y = ON_GROUND;
}

function takeOff(f: Flight, dt: number) {
  f.bank += (0 - f.bank) * ease(dt, 6);
  f.speed = Math.min(SPEEDS[1], f.speed + ROLL * dt);
  if (f.speed >= LIFT_OFF) f.pitch += (0.22 - f.pitch) * ease(dt, 1.5);
  const fw = forward(f);
  f.x += fw.x * f.speed * dt;
  f.z += fw.z * f.speed * dt;
  f.y = Math.max(ON_GROUND, f.y + fw.y * f.speed * dt);
  if (f.y > 25) {
    f.mode = 'air';
    f.climbing = true;
    f.gear = 1;
  }
}

/** the stick of the guided approach: to where it joins the centre line, then down the glide path to the strip */
function guide(f: Flight, land: NonNullable<Flight['land']>): [number, number] {
  const { end } = land;
  const { d, s } = relative(end, f.x, f.z);
  // too high over the strip, or out of the corridor: round again, from where the approach joins the centre line
  if (land.joined && ((d < 0 && f.y > 20) || (d > 0 && Math.abs(s) > APPROACH.halfWidth(d)))) land.joined = false;
  const steer = (tx: number, tz: number) => Math.max(-1, Math.min(1, angleDiff(f.heading, headingTo(f.x, f.z, tx, tz)) * 1.6));
  if (!land.joined) {
    const ex = end.x - end.dx * ENTRY;
    const ez = end.z - end.dz * ENTRY;
    if (Math.hypot(ex - f.x, ez - f.z) < 220) land.joined = true;
    else return [steer(ex, ez), Math.max(-1, Math.min(1, (APPROACH.glide(ENTRY) - f.y) / 120))];
  }
  // a point on the centre line a little ahead, so the plane eases onto it
  const a = Math.max(-400, d - 260);
  const want = d > 0 ? APPROACH.glide(d) : 0;
  return [steer(end.x - end.dx * a, end.z - end.dz * a), Math.max(-1, Math.min(1, (want - f.y) / 30 - 0.15))];
}

/** gear down (the plane slows to the slowest step) or up */
export function setWheels(f: Flight, down: boolean) {
  if (f.mode !== 'air') return;
  f.wheels = down;
  f.climbing = false;
  if (down) f.gear = 0;
  else if (f.assist === 'landing') {
    f.assist = null;
    f.land = null;
  }
}

/** the guided approach to the strip that is the shortest way from here; null without strips */
export function startLanding(f: Flight, runways: readonly Runway[] = RUNWAYS) {
  if (f.mode !== 'air') return null;
  const pick = chooseEnd(runways, f.x, f.z, f.heading);
  if (!pick) return null;
  setWheels(f, true);
  f.target = null;
  f.assist = 'landing';
  // already on the centre line, below the entry and facing the strip: straight down; else round to the entry first
  const { d, s } = relative(pick.end, f.x, f.z);
  f.land = { ...pick, joined: d > 0 && d < ENTRY && Math.abs(s) < 60 && Math.abs(angleDiff(f.heading, pick.end.heading)) < 0.5 };
  return pick;
}

/** standing on a strip: off along it (turned round first if too little of it is left ahead) */
export function startTakeoff(f: Flight, runways: readonly Runway[] = RUNWAYS) {
  if (f.mode !== 'ground' || f.speed > 1) return;
  const { rw, end } = rollEnd(f, runways);
  const left = rw.length + relative(end, f.x, f.z).d;
  f.heading = left < 260 ? (end.heading + Math.PI) % (Math.PI * 2) : end.heading;
  f.mode = 'takeoff';
  f.pitch = 0;
  f.speed = 0;
  f.gear = 1;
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
  f.mode = 'air';
  f.wheels = false;
  f.land = null;
  f.climbing = false;
  f.speed = Math.max(f.speed, SPEEDS[0]);
}
