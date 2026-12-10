/**
 * On foot after a landing: the stick (or the arrow keys) turns the figure and moves it forward or back, at a walk, a
 * run or a sprint. It does not walk through buildings: it slides along their walls. Pure logic, no three.js.
 */
import type { XZ } from './geo';
import type { Input } from './flight';

/** walking, running, sprinting (m/s) */
export const WALK_SPEEDS = [1.5, 4, 8];
const TURN = 1.9; // rad/s at full stick
/** how close the figure gets to a wall (m) */
const PAD = 0.6;

export type Walker = { x: number; z: number; heading: number; pace: number };

export const newWalker = (x: number, z: number, heading: number): Walker => ({ x, z, heading, pace: 0 });

/** next to the plane, on the left by the door, looking the way the plane looks */
export function stepOut(plane: { x: number; z: number; heading: number }): Walker {
  return newWalker(plane.x - Math.cos(plane.heading) * 4.5, plane.z - Math.sin(plane.heading) * 4.5, plane.heading);
}

export function walkStep(w: Walker, input: Input, dt: number, blocked: (x: number, z: number) => boolean, bounds: { cx: number; cz: number; radius: number }) {
  dt = Math.min(dt, 0.1);
  w.heading = (w.heading + input.x * TURN * dt + Math.PI * 2) % (Math.PI * 2);
  // backwards at half the pace
  const v = (input.y < 0 ? input.y * 0.5 : input.y) * WALK_SPEEDS[w.pace];
  const dx = Math.sin(w.heading) * v * dt;
  const dz = -Math.cos(w.heading) * v * dt;
  const free = (x: number, z: number) => !blocked(x, z) && Math.hypot(x - bounds.cx, z - bounds.cz) <= bounds.radius;
  // straight on, else along the wall
  if (free(w.x + dx, w.z + dz)) (w.x += dx), (w.z += dz);
  else if (free(w.x + dx, w.z)) w.x += dx;
  else if (free(w.x, w.z + dz)) w.z += dz;
}

/** a quick test whether a point is inside (or within PAD of) a building: the buildings sorted into 50 m cells */
export function buildingTest(buildings: readonly { pts: readonly XZ[] }[]) {
  const CELL = 50;
  const cells = new Map<number, number[]>();
  const key = (i: number, j: number) => i * 100003 + j;
  buildings.forEach((b, n) => {
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (const [x, z] of b.pts) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    for (let i = Math.floor((x0 - PAD) / CELL); i <= Math.floor((x1 + PAD) / CELL); i++)
      for (let j = Math.floor((z0 - PAD) / CELL); j <= Math.floor((z1 + PAD) / CELL); j++) {
        const k = key(i, j);
        const list = cells.get(k);
        if (list) list.push(n);
        else cells.set(k, [n]);
      }
  });
  return (x: number, z: number) => {
    const list = cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!list) return false;
    for (const n of list) if (insideOrNear(x, z, buildings[n].pts)) return true;
    return false;
  };
}

function insideOrNear(x: number, z: number, pts: readonly XZ[]) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i];
    const [xj, zj] = pts[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    // distance to the wall from j to i
    const ex = xi - xj;
    const ez = zi - zj;
    const len = ex * ex + ez * ez;
    const t = len ? Math.max(0, Math.min(1, ((x - xj) * ex + (z - zj) * ez) / len)) : 0;
    if (Math.hypot(x - (xj + t * ex), z - (zj + t * ez)) < PAD) return true;
  }
  return inside;
}
