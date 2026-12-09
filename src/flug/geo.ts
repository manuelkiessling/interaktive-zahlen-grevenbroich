/**
 * The flat world of "Grevenbroich von oben": metres on a plane tangent to the earth at the old town hall (Am Markt).
 * x grows to the east, z to the south (three.js looks down -z, so north is "ahead" at the start), y is the height.
 * At town scale (about 15 km across) the flat approximation is off by well under a metre.
 */
export const ORIGIN = { lat: 51.0892, lon: 6.5899 };

const R = Math.PI / 180;
/** metres per degree at the origin */
export const KX = 111320 * Math.cos(ORIGIN.lat * R);
export const KY = 110574;

export type XZ = [x: number, z: number];

export const project = (lat: number, lon: number): XZ => [(lon - ORIGIN.lon) * KX, -(lat - ORIGIN.lat) * KY];
export const unproject = (x: number, z: number) => ({ lat: ORIGIN.lat - z / KY, lon: ORIGIN.lon + x / KX });

/** area of a closed ring (no repeated last point), positive when the points run counter-clockwise seen from above */
export function ringArea(pts: readonly XZ[]) {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  // z points south, so the usual formula flips its sign
  return -a / 2;
}

/** centroid of a ring (area-weighted); falls back to the mean of the points for degenerate rings */
export function ringCentroid(pts: readonly XZ[]): XZ {
  let a = 0;
  let cx = 0;
  let cz = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const f = pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
    a += f;
    cx += (pts[j][0] + pts[i][0]) * f;
    cz += (pts[j][1] + pts[i][1]) * f;
  }
  if (Math.abs(a) < 1e-9) return [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
  return [cx / (3 * a), cz / (3 * a)];
}

/** point in ring (ray casting) */
export function inRingXZ(x: number, z: number, ring: readonly XZ[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Douglas–Peucker simplification of an open polyline (keeps first and last point) */
export function simplify(pts: XZ[], tol: number): XZ[] {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  const t2 = tol * tol;
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, az] = pts[a];
    const dx = pts[b][0] - ax;
    const dz = pts[b][1] - az;
    const len2 = dx * dx + dz * dz;
    let best = -1;
    let bi = -1;
    for (let i = a + 1; i < b; i++) {
      let px = pts[i][0] - ax;
      let pz = pts[i][1] - az;
      if (len2 > 0) {
        const t = Math.max(0, Math.min(1, (px * dx + pz * dz) / len2));
        px -= t * dx;
        pz -= t * dz;
      }
      const d = px * px + pz * pz;
      if (d > best) {
        best = d;
        bi = i;
      }
    }
    if (best > t2) {
      keep[bi] = 1;
      stack.push([a, bi], [bi, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/** simplification of a closed ring: split at the point farthest from the first one, simplify both halves */
export function simplifyRing(ring: XZ[], tol: number): XZ[] {
  if (ring.length < 5) return ring;
  let far = 0;
  let best = -1;
  for (let i = 1; i < ring.length; i++) {
    const d = (ring[i][0] - ring[0][0]) ** 2 + (ring[i][1] - ring[0][1]) ** 2;
    if (d > best) {
      best = d;
      far = i;
    }
  }
  const a = simplify(ring.slice(0, far + 1), tol);
  const b = simplify([...ring.slice(far), ring[0]], tol);
  return [...a, ...b.slice(1, -1)];
}
