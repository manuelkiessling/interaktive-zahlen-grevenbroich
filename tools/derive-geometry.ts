/**
 * The Stadtteil outlines from the portal carry ~6,000 points with 15 decimal places (the raw file is ~400 kB).
 * For a town map at street scale far less is enough: this simplifies each ring (Douglas-Peucker, tolerance ~3 m)
 * and rounds to 5 decimal places (~1 m). Result: src/generated/stadtteile.json, used by the page instead of the
 * raw file; tests/data.test.ts checks that it still matches the raw outlines.
 *
 *   npm run derive   (also part of npm run fetch-data)
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

export const TOLERANCE = 0.00003; // degrees, about 3 m in latitude, 2 m in longitude here
type Pt = [number, number];

const perp = (p: Pt, a: Pt, b: Pt) => {
  const [x, y] = p;
  const [x1, y1] = a;
  const [x2, y2] = b;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  return len === 0 ? Math.hypot(x - x1, y - y1) : Math.abs(dy * x - dx * y + x2 * y1 - y2 * x1) / len;
};
const simplify = (pts: Pt[]): Pt[] => {
  if (pts.length < 3) return pts;
  let max = 0;
  let idx = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = perp(pts[i], pts[0], pts[pts.length - 1]);
    if (d > max) [max, idx] = [d, i];
  }
  if (max <= TOLERANCE) return [pts[0], pts[pts.length - 1]];
  return [...simplify(pts.slice(0, idx + 1)).slice(0, -1), ...simplify(pts.slice(idx))];
};
const round = (p: Pt): Pt => [Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5];

const raw = JSON.parse(readFileSync('data/raw/stadtteile_grevenbroich.json', 'utf8')) as {
  stadtteil: string;
  stadtteil_nr: string;
  geo_shape: { geometry: { type: 'Polygon'; coordinates: Pt[][] } };
}[];
const out = raw.map((s) => ({
  stadtteil: s.stadtteil,
  stadtteil_nr: s.stadtteil_nr,
  geometry: { type: 'Polygon' as const, coordinates: s.geo_shape.geometry.coordinates.map((ring) => simplify(ring).map(round)) },
}));
mkdirSync('src/generated', { recursive: true });
writeFileSync('src/generated/stadtteile.json', JSON.stringify(out) + '\n');
const n = (g: Pt[][][]) => g.reduce((s, p) => s + p.reduce((t, r) => t + r.length, 0), 0);
console.log(`Stadtteile: ${n(raw.map((s) => s.geo_shape.geometry.coordinates))} → ${n(out.map((s) => s.geometry.coordinates))} Punkte`);
