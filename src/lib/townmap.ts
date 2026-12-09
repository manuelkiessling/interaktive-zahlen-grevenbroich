/**
 * A plain SVG outline map of the nine Stadtteile, without tiles and without any library: an equirectangular
 * projection with the east-west scale shrunk by cos(latitude), which at town scale is indistinguishable from a
 * proper map projection. Used where a story only needs to show where points lie, not the streets around them.
 */
import { STADTTEILE } from '../data';

export type TownMap = {
  w: number;
  h: number;
  /** SVG x for a longitude */
  x: (lon: number) => number;
  /** SVG y for a latitude */
  y: (lat: number) => number;
  areas: { nr: number; name: string; d: string; cx: number; cy: number }[];
};

const rings = STADTTEILE.map((s) => s.geometry.coordinates[0] as [number, number][]);
const lons = rings.flat().map((p) => p[0]);
const lats = rings.flat().map((p) => p[1]);
const BOUNDS = { w: Math.min(...lons), e: Math.max(...lons), s: Math.min(...lats), n: Math.max(...lats) };
const K = Math.cos((((BOUNDS.n + BOUNDS.s) / 2) * Math.PI) / 180);

/** Area centroid of a ring (shoelace), in projected units */
const centroid = (pts: [number, number][]) => {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    const f = x0 * y1 - x1 * y0;
    a += f;
    cx += (x0 + x1) * f;
    cy += (y0 + y1) * f;
  }
  return [cx / (3 * a), cy / (3 * a)] as const;
};

/** The town fitted into a box `w` wide (plus `pad` on every side); the height follows from the town's shape */
export function townMap(w: number, pad = 0): TownMap {
  const inner = w - 2 * pad;
  const s = inner / ((BOUNDS.e - BOUNDS.w) * K);
  const h = Math.round((BOUNDS.n - BOUNDS.s) * s + 2 * pad);
  const x = (lon: number) => pad + (lon - BOUNDS.w) * K * s;
  const y = (lat: number) => pad + (BOUNDS.n - lat) * s;
  const areas = STADTTEILE.map((t, i) => {
    const pts = rings[i].map(([lon, lat]) => [x(lon), y(lat)] as [number, number]);
    const [cx, cy] = centroid(pts);
    return { nr: t.nr, name: t.name, d: 'M' + pts.map((p) => p.map((v) => v.toFixed(1)).join(',')).join('L') + 'Z', cx, cy };
  });
  return { w, h, x, y, areas };
}

/** Ray casting in projected units: is (x, y) inside the area's path points? */
const inPts = (x: number, y: number, pts: [number, number][]) => {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

/**
 * Where to put each Stadtteil name so that it covers as few of the given points as possible: among spots whose
 * label box (about `charW` per letter, `lineH` high) lies inside the area, the one farthest from every point;
 * ties go to the spot nearest the centroid.
 */
export function labelSpots(m: TownMap, points: { x: number; y: number }[], charW = 7, lineH = 14) {
  return m.areas.map((a, i) => {
    const pts = rings[i].map(([lon, lat]) => [m.x(lon), m.y(lat)] as [number, number]);
    const hw = (a.name.length * charW) / 2;
    const hh = lineH / 2;
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    let best = { x: a.cx, y: a.cy, score: -Infinity };
    for (let x = Math.min(...xs) + hw; x <= Math.max(...xs) - hw; x += 3) {
      for (let y = Math.min(...ys) + hh; y <= Math.max(...ys) - hh; y += 3) {
        const corners = [
          [x - hw, y - hh],
          [x + hw, y - hh],
          [x - hw, y + hh],
          [x + hw, y + hh],
          [x, y],
        ];
        if (!corners.every(([cx, cy]) => inPts(cx, cy, pts))) continue;
        // distance from the label box to the nearest point
        let near = Infinity;
        for (const p of points) {
          const dx = Math.max(Math.abs(p.x - x) - hw, 0);
          const dy = Math.max(Math.abs(p.y - y) - hh, 0);
          near = Math.min(near, Math.hypot(dx, dy));
        }
        // beyond a comfortable margin, being central matters more than being even emptier
        const score = Math.min(near, 9) - Math.hypot(x - a.cx, y - a.cy) * 0.02;
        if (score > best.score) best = { x, y, score };
      }
    }
    return { name: a.name, x: best.x, y: best.y };
  });
}

/** Is the point inside the ring? (ray casting; ring in lon/lat) */
const inRing = (lon: number, lat: number, ring: [number, number][]) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

/**
 * The Stadtteil a point lies in. The outlines are simplified, so a point right on a border can fall between two of
 * them; it then goes to the Stadtteil with the nearest outline point.
 */
export function stadtteilAt(lon: number, lat: number): string {
  const hit = STADTTEILE.find((_, i) => inRing(lon, lat, rings[i]));
  if (hit) return hit.name;
  let best = { name: '', d: Infinity };
  STADTTEILE.forEach((t, i) => {
    for (const [a, b] of rings[i]) {
      const d = ((a - lon) * K) ** 2 + (b - lat) ** 2;
      if (d < best.d) best = { name: t.name, d };
    }
  });
  return best.name;
}
