/**
 * Landing strips. Everywhere else the soft floor of the flight (flight.ts) keeps the plane well above the roofs; with
 * the landing gear down, and only inside the approach corridor of a strip, it may come lower, down to the grass.
 * The corridor follows a glide path that tools/flug/find-runways.ts and the tests check against the city model
 * (airfield-check.ts): nothing below it reaches higher than the glide path minus a clearance, so flying through it
 * never touches a roof, a tree, a pylon or a wire.
 * The strips are made up for the flight; they lie on open fields and exist nowhere else. Pure logic, no three.js.
 */
export type Runway = {
  id: string;
  /** shown in the compass, the hint and the help */
  name: string;
  /** middle of the strip */
  x: number;
  z: number;
  /** direction of the strip (0 = north, clockwise); it can be used both ways */
  heading: number;
  length: number;
  width: number;
};

/** the approach surface at each end of a strip, the same for all strips */
export const APPROACH = {
  /** how far out from the end of the strip the corridor reaches (m) */
  length: 2000,
  /** height of the glide path at a distance d before the strip: about 5 degrees */
  glide: (d: number) => d * 0.09,
  /** everything below the corridor stays at least this much under the glide path (m) */
  clearance: 22,
  /** how far below the glide path the plane may go (m): it stays above everything by clearance − below */
  below: 16,
  /** half the width of the corridor at a distance d before the strip (m) */
  halfWidth: (d: number) => 45 + d * 0.08,
  /** half the width of the open field along the strip (wing tips and some leeway) */
  margin: 45,
};

/** height of the plane's middle when its wheels stand on the ground (plane.ts: 1,5 m, scaled by 1,25) */
export const ON_GROUND = 1.9;

/** the two ends of a strip: where the wheels touch down, and the direction of the landing (into the strip) */
export function runwayEnds(rw: Runway) {
  const dx = Math.sin(rw.heading);
  const dz = -Math.cos(rw.heading);
  const h = rw.length / 2;
  return [
    { x: rw.x - dx * h, z: rw.z - dz * h, dx, dz, heading: rw.heading },
    { x: rw.x + dx * h, z: rw.z + dz * h, dx: -dx, dz: -dz, heading: (rw.heading + Math.PI) % (Math.PI * 2) },
  ];
}
export type RunwayEnd = ReturnType<typeof runwayEnds>[number];

/** the runway designator of an end, as painted on it: the heading in tens of degrees (09, 27 …) */
export const designator = (heading: number) => {
  const n = Math.round(((((heading * 180) / Math.PI) % 360) + 360) % 360 / 10) || 36;
  return String(n).padStart(2, '0');
};

/** where a point lies relative to an end: d metres before it (negative: on or past it), s metres to the side */
export function relative(end: RunwayEnd, x: number, z: number) {
  const ux = x - end.x;
  const uz = z - end.z;
  return { d: -(ux * end.dx + uz * end.dz), s: ux * -end.dz + uz * end.dx };
}

export type Zone = { kind: 'approach'; d: number; s: number; end: RunwayEnd } | { kind: 'strip'; d: number; s: number; end: RunwayEnd };

/** the zone of a strip a point is in: above the strip, in an approach corridor, or none */
export function zoneAt(runways: readonly Runway[], x: number, z: number): (Zone & { rw: Runway }) | null {
  let best: (Zone & { rw: Runway }) | null = null;
  for (const rw of runways) {
    for (const end of runwayEnds(rw)) {
      const { d, s } = relative(end, x, z);
      if (d <= 0 && -d <= rw.length && Math.abs(s) <= APPROACH.margin) return { kind: 'strip', d, s, end, rw };
      if (d > 0 && d <= APPROACH.length && Math.abs(s) <= APPROACH.halfWidth(d)) best ??= { kind: 'approach', d, s, end, rw };
    }
  }
  return best;
}

/** the lowest the plane may fly at a point with the gear down, or null outside every corridor */
export function corridorFloor(runways: readonly Runway[], x: number, z: number): number | null {
  const zn = zoneAt(runways, x, z);
  if (!zn) return null;
  if (zn.kind === 'strip') return ON_GROUND;
  return Math.max(ON_GROUND, APPROACH.glide(zn.d) - APPROACH.below);
}

/** the end to land on from where the plane is: the one whose approach is the shortest way, turning counts */
export function chooseEnd(runways: readonly Runway[], x: number, z: number, heading: number) {
  let best: { rw: Runway; end: RunwayEnd } | null = null;
  let bs = Infinity;
  for (const rw of runways)
    for (const end of runwayEnds(rw)) {
      const ex = end.x - end.dx * ENTRY;
      const ez = end.z - end.dz * ENTRY;
      const dist = Math.hypot(ex - x, ez - z);
      // a turn of 180 degrees costs about as much as 1,5 km
      let turn = Math.abs(((end.heading - heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      const { d } = relative(end, x, z);
      if (d < ENTRY * 0.6) turn += 1; // past the entry: back out first
      const score = dist + turn * 480;
      if (score < bs) (bs = score), (best = { rw, end });
    }
  return best;
}

/** where the guided approach joins the centre line (m before the strip) */
export const ENTRY = 1700;

/**
 * East of the town centre, on the fields towards Wevelinghoven (found by tools/flug/find-runways.ts): from the west
 * the approach comes in over the town.
 */
export const RUNWAYS: Runway[] = [{ id: 'ost', name: 'Landebahn Ost', x: 2600, z: -650, heading: Math.PI / 2, length: 700, width: 30 }];
