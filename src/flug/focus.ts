/**
 * Which place the docked card shows: the one the course is set to, else the nearest one ahead of the plane. A place
 * keeps the card until another one is clearly closer (hysteresis), so the card does not flicker between neighbours.
 * Pure logic for tests/flug.test.ts.
 */
import type { Landmark } from './landmarks';

export const CARD_RANGE = 1500; // m: a place enters the card within this distance
export const CARD_KEEP = 1900; // m: and keeps it up to this distance
const QUIET_RANGE = 220; // Stolpersteine only when right below

type Pos = { x: number; z: number; heading: number };

/** distance, made longer for places to the side or behind (up to 2.6× straight behind) */
export function score(l: Landmark, p: Pos) {
  const dx = (l.focus ?? l).x - p.x;
  const dz = (l.focus ?? l).z - p.z;
  const d = Math.hypot(dx, dz);
  if (d < 1) return 0;
  const cos = (dx * Math.sin(p.heading) - dz * Math.cos(p.heading)) / d;
  return d * (1 + 0.8 * (1 - cos));
}

export function pickFocus(list: readonly Landmark[], p: Pos, current: Landmark | null, course: Landmark | null): Landmark | null {
  if (course) return course;
  let best: Landmark | null = null;
  let bs = Infinity;
  for (const l of list) {
    const d = Math.hypot((l.focus ?? l).x - p.x, (l.focus ?? l).z - p.z);
    if (d > (l.quiet ? QUIET_RANGE : CARD_RANGE)) continue;
    const s = score(l, p);
    if (s < bs) (bs = s), (best = l);
  }
  if (current) {
    const d = Math.hypot((current.focus ?? current).x - p.x, (current.focus ?? current).z - p.z);
    const keep = d <= (current.quiet ? QUIET_RANGE * 1.3 : CARD_KEEP);
    if (keep && (!best || best === current || score(current, p) <= bs * 1.35)) return current;
  }
  return best;
}
