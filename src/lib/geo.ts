/**
 * Plain helpers for the Leaflet town maps (src/lib/Ortskarte.svelte). No Leaflet in here, so data modules and tests can
 * use them: escaping for popup HTML, distances, the nearest points to a position, and the Stadtteil a point lies in.
 */
import { STADTTEILE } from '../data';

export type LatLon = { lat: number; lon: number };

/** escapes text for the HTML of Leaflet popups and marker labels */
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** straight-line distance in metres */
export const metres = (a: LatLon, b: LatLon) => {
  const R = 6371000;
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

/** the n points nearest to a position, with their distance, nearest first */
export const nearestTo = <T extends LatLon>(list: readonly T[], here: LatLon, n: number) =>
  list
    .map((d) => ({ d, m: metres(here, d) }))
    .sort((a, b) => a.m - b.m)
    .slice(0, n);

/** ray casting on one ring of [lon, lat] points */
export const inRing = (p: LatLon, ring: readonly (readonly number[])[]) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > p.lat !== yj > p.lat && p.lon < ((xj - xi) * (p.lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

/** distance in metres from a point to the edge of a ring (flat approximation, fine at town scale) */
export const toRing = (p: LatLon, ring: readonly (readonly number[])[]) => {
  const kx = 111320 * Math.cos((p.lat * Math.PI) / 180);
  const ky = 110540;
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const ax = (ring[j][0] - p.lon) * kx;
    const ay = (ring[j][1] - p.lat) * ky;
    const dx = (ring[i][0] - p.lon) * kx - ax;
    const dy = (ring[i][1] - p.lat) * ky - ay;
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
};

/** a point this close outside the town outline (a coordinate set just across a border road, say) still counts */
export const EDGE_TOLERANCE_M = 250;

/**
 * The Stadtteil (one of the nine official ones) a point lies in, by its outline. A point just outside the town
 * (up to EDGE_TOLERANCE_M) goes to the nearest Stadtteil, with `outside` set to its distance; further out: null.
 */
export const stadtteilOf = (p: LatLon) => {
  const inside = STADTTEILE.find((s) => inRing(p, s.geometry.coordinates[0]));
  if (inside) return { ...inside, outside: 0 };
  const near = STADTTEILE.map((s) => ({ ...s, outside: toRing(p, s.geometry.coordinates[0]) })).sort((a, b) => a.outside - b.outside)[0];
  return near.outside <= EDGE_TOLERANCE_M ? near : null;
};
