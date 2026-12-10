/**
 * Checks a landing strip against the city model: the strip lies on open fields, and nothing stands in the way of the
 * planes that come down to it or climb away from it. Used by tools/flug/find-runways.ts (to find strips) and by the
 * tests (to keep the strips in airfield.ts clear when the city model changes). Not part of the page.
 *
 * The model is drawn into a raster of 10 m cells: the highest obstacle in each cell (buildings, tall structures with a
 * margin, power lines, woods and parks with their trees) and whether the ground is an open field (farmland, meadow)
 * without roads, rails or water crossing it.
 */
import { A, L, type City } from './city-format';
import type { XZ } from './geo';
import { APPROACH, type Runway, runwayEnds } from './airfield';

export const CELL = 10;
/** what counts as the height of trees (the cones in world.ts are up to 15 × 1.35 m) */
const TREES = 22;
/** power lines between pylons */
const WIRES = 45;

export type Raster = { x0: number; z0: number; nx: number; nz: number; top: Float32Array; open: Uint8Array };

/** the whole model, or only a window of it (faster, for checking one strip) */
export function rasterize(city: City, win?: { x0: number; z0: number; x1: number; z1: number }): Raster {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  if (win) ({ x0: minX, x1: maxX, z0: minZ, z1: maxZ } = win);
  else
    for (const a of city.areas)
      for (const [x, z] of a.rings[0]) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minZ = Math.min(minZ, z);
        maxZ = Math.max(maxZ, z);
      }
  const pad = win ? 0 : 3000;
  const x0 = Math.floor(minX / CELL) * CELL - pad;
  const z0 = Math.floor(minZ / CELL) * CELL - pad;
  const nx = Math.ceil((maxX - x0 + pad) / CELL);
  const nz = Math.ceil((maxZ - z0 + pad) / CELL);
  const top = new Float32Array(nx * nz);
  const open = new Uint8Array(nx * nz);
  const r: Raster = { x0, z0, nx, nz, top, open };

  const fill = (ring: readonly XZ[], put: (i: number) => void) => {
    let bx0 = Infinity;
    let bx1 = -Infinity;
    let bz0 = Infinity;
    let bz1 = -Infinity;
    for (const [x, z] of ring) {
      bx0 = Math.min(bx0, x);
      bx1 = Math.max(bx1, x);
      bz0 = Math.min(bz0, z);
      bz1 = Math.max(bz1, z);
    }
    const i0 = Math.max(0, Math.floor((bx0 - x0) / CELL));
    const i1 = Math.min(nx - 1, Math.floor((bx1 - x0) / CELL));
    const j0 = Math.max(0, Math.floor((bz0 - z0) / CELL));
    const j1 = Math.min(nz - 1, Math.floor((bz1 - z0) / CELL));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        // a cell counts when any of its corners or its middle is inside (small buildings are not missed)
        const cx = x0 + i * CELL;
        const cz = z0 + j * CELL;
        if ([[0.5, 0.5], [0, 0], [1, 0], [0, 1], [1, 1]].some(([u, v]) => inRing(cx + u * CELL, cz + v * CELL, ring))) put(j * nx + i);
      }
  };
  const raise = (h: number) => (i: number) => (top[i] = Math.max(top[i], h));
  const disc = (x: number, z: number, rad: number, put: (i: number) => void) => {
    const i0 = Math.floor((x - rad - x0) / CELL);
    const j0 = Math.floor((z - rad - z0) / CELL);
    for (let j = j0; j <= Math.floor((z + rad - z0) / CELL); j++)
      for (let i = i0; i <= Math.floor((x + rad - x0) / CELL); i++)
        if (i >= 0 && j >= 0 && i < nx && j < nz && Math.hypot(x0 + (i + 0.5) * CELL - x, z0 + (j + 0.5) * CELL - z) <= rad + CELL * 0.71) put(j * nx + i);
  };
  const along = (pts: readonly XZ[], half: number, put: (i: number) => void) => {
    for (let k = 1; k < pts.length; k++) {
      const [ax, az] = pts[k - 1];
      const [bx, bz] = pts[k];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / (CELL / 2)));
      for (let s = 0; s <= n; s++) disc(ax + ((bx - ax) * s) / n, az + ((bz - az) * s) / n, half, put);
    }
  };

  // open fields first, then everything that is in the way or not a field
  for (const a of city.areas) if (a.kind === A.farmland || a.kind === A.meadow) fill(a.rings[0], (i) => (open[i] = 1));
  for (const a of city.areas) {
    if (a.kind === A.farmland || a.kind === A.meadow) {
      for (const hole of a.rings.slice(1)) fill(hole, (i) => (open[i] = 0));
      continue;
    }
    fill(a.rings[0], (i) => (open[i] = 0));
    if (a.kind === A.forest || a.kind === A.park || a.kind === A.orchard || a.kind === A.scrub || a.kind === A.cemetery) fill(a.rings[0], raise(TREES));
  }
  for (const b of city.buildings) fill(b.pts, (i) => ((open[i] = 0), raise(b.height)(i)));
  for (const s of city.structures) disc(s.x, s.z, s.radius + 15, (i) => ((open[i] = 0), raise(s.height + 5)(i)));
  for (const l of city.lines) {
    if (l.kind === L.power) along(l.pts, 15, (i) => ((open[i] = 0), raise(WIRES)(i)));
    else if (l.kind !== L.path && l.kind !== L.track) along(l.pts, Math.max(4, l.width), (i) => (open[i] = 0));
  }
  return r;
}

function inRing(x: number, z: number, ring: readonly XZ[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

const cellOf = (r: Raster, x: number, z: number) => {
  const i = Math.floor((x - r.x0) / CELL);
  const j = Math.floor((z - r.z0) / CELL);
  return i < 0 || j < 0 || i >= r.nx || j >= r.nz ? -1 : j * r.nx + i;
};

export type Problem = { at: XZ; what: string };

/**
 * Everything wrong with a strip: ground that is not an open field under the strip and its margin, anything standing
 * there, and any obstacle that reaches into the approach (and climb-out) surface at either end, with a margin.
 * Empty when the strip is fine. `first` stops at the first problem (for the search).
 */
export function checkRunway(r: Raster, rw: Runway, first = false): Problem[] {
  const out: Problem[] = [];
  const fx = Math.sin(rw.heading);
  const fz = -Math.cos(rw.heading);
  const at = (along: number, side: number): XZ => [rw.x + fx * along - fz * side, rw.z + fz * along + fx * side];
  const half = rw.length / 2;
  // the strip and a margin on both sides for the wings: open field, nothing standing
  for (let a = -half; a <= half; a += CELL / 2)
    for (let s = -APPROACH.margin; s <= APPROACH.margin; s += CELL / 2) {
      const p = at(a, s);
      const c = cellOf(r, p[0], p[1]);
      if (c < 0 || !r.open[c] || r.top[c] > 0) {
        out.push({ at: p, what: c < 0 ? 'outside' : !r.open[c] ? 'no open field' : `obstacle ${r.top[c].toFixed(0)} m` });
        if (first) return out;
      }
    }
  // the approach surface beyond each end: the glide path, minus the clearance, must stay above everything
  for (const end of runwayEnds(rw)) {
    for (let d = CELL / 2; d <= APPROACH.length; d += CELL / 2) {
      // a little wider than the corridor: a wing tip may reach over its edge
      const w = APPROACH.halfWidth(d) + 15;
      const allowed = APPROACH.glide(d) - APPROACH.clearance;
      for (let s = -w; s <= w; s += CELL / 2) {
        const x = end.x - end.dx * d - end.dz * -s;
        const z = end.z - end.dz * d + end.dx * -s;
        const c = cellOf(r, x, z);
        if (c < 0) continue;
        if (r.top[c] > 0 && r.top[c] > allowed) {
          out.push({ at: [x, z], what: `obstacle ${r.top[c].toFixed(0)} m, ${d.toFixed(0)} m before the strip (allowed ${allowed.toFixed(0)} m)` });
          if (first) return out;
        }
      }
    }
  }
  return out;
}
