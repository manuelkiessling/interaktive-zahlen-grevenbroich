/**
 * The town as three.js meshes, built once from the compact city model (city-format.ts): ground, land use, roads,
 * rails and water as flat layers drawn in a fixed order (no depth needed, nothing can z-fight), buildings extruded from
 * their footprints in 1 km tiles (so the camera only draws what it sees), tall structures (chimneys, cooling towers,
 * wind turbines, pylons) and trees in the woods. Flat colours, soft light, haze. Once the aerial photograph
 * (luftbild.ts) covers the ground, the flat colours and lines stay underneath (fallback, and they show through when
 * the reader makes the photograph transparent); setPhoto() thins out the trees.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  LatheGeometry,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  SphereGeometry,
  Quaternion,
  ShapeUtils,
  Vector2,
  Vector3,
  BoxGeometry,
  Object3D,
} from 'three';
import { A, B, L, S, type City } from './city-format';
import type { XZ } from './geo';

export const TILE = 1000;
/** share of the trees left standing over the aerial photograph */
export const PHOTO_TREES = 0.05;
/** how much of the flat map's lines and trees shows at a photograph opacity (0–1): all at 0, little at 20 %, none from 25 % */
export const flatShare = (o: number) => (o >= FLAT_UNTIL ? 0 : (1 - Math.max(0, o) / FLAT_UNTIL) ** 2);
const FLAT_UNTIL = 0.25;

const AREA_COLOR: Record<number, string> = {
  [A.residential]: '#e8e2d4',
  [A.commercial]: '#e7dccf',
  [A.industrial]: '#dad6d0',
  [A.farmland]: '#d6d3a2',
  [A.meadow]: '#bcd59c',
  [A.farmyard]: '#d9cdb0',
  [A.orchard]: '#b2cf92',
  [A.scrub]: '#a3c38a',
  [A.forest]: '#86b27c',
  [A.park]: '#aed192',
  [A.cemetery]: '#a9c79b',
  [A.pitch]: '#a3d18c',
  [A.parking]: '#d4d0c8',
  [A.water]: '#86bddb',
};
/** fields get slightly different tones, so the patchwork of the farmland stays visible from above */
const FIELD_TONES = ['#d9d3a4', '#ccd49d', '#c3cc93', '#dfd3a0', '#c9cf97', '#d4cd98', '#bfcf98', '#ddd6aa'];

const LINE_COLOR: Record<number, string> = {
  [L.stream]: '#7fb7d8',
  [L.river]: '#6aaed6',
  [L.disused]: '#bdb5aa',
  [L.rail]: '#8d8882',
  [L.track]: '#cfc4a3',
  [L.service]: '#f4f0e8',
  [L.path]: '#efe9de',
  [L.minor]: '#fbf9f4',
  [L.tertiary]: '#fffaf0',
  [L.secondary]: '#fff4dc',
  [L.primary]: '#ffeec8',
  [L.motorway]: '#ffe4b0',
};

const BUILDING_COLOR: Record<number, string> = {
  [B.house]: '#f3ece1',
  [B.apartments]: '#ece5dc',
  [B.commercial]: '#eee0d0',
  [B.industrial]: '#d9dadc',
  [B.public]: '#f4dcc6',
  [B.religious]: '#eadbc6',
  [B.small]: '#ddd7cd',
  [B.farm]: '#e6d6bc',
  [B.plant]: '#cfd2d6',
  [B.greenhouse]: '#e4f1ec',
};

export const SKY = { horizon: new Color('#dfe9ee'), zenith: new Color('#9cc3de') };
export const GROUND = '#d3d1a8';

/** deterministic pseudo random from a number */
const hash = (n: number) => {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
};

// ------------------------------------------------------------------ geometry helpers

class Buf {
  pos: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  get n() {
    return this.pos.length / 3;
  }
  geometry() {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('color', new BufferAttribute(new Uint8Array(this.col), 3, true));
    const n = this.n;
    g.setIndex(new BufferAttribute(n > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}
const rgb = (c: Color, k = 1) => [Math.min(255, Math.round(c.r * 255 * k)), Math.min(255, Math.round(c.g * 255 * k)), Math.min(255, Math.round(c.b * 255 * k))];

/** triangulates a polygon with holes into the buffer, flat at height y */
function fillPolygon(buf: Buf, rings: XZ[][], color: number[], y: number) {
  const contour = rings[0].map(([x, z]) => new Vector2(x, z));
  const holes = rings.slice(1).map((r) => r.map(([x, z]) => new Vector2(x, z)));
  let tris: number[][];
  try {
    tris = ShapeUtils.triangulateShape(contour, holes);
  } catch {
    return;
  }
  const base = buf.n;
  for (const r of [contour, ...holes]) for (const p of r) buf.pos.push(p.x, y, p.y), buf.col.push(...color);
  for (const [a, b, c] of tris) {
    // face up (+y): seen from above the triangle must run counter-clockwise in (x, -z)
    const pa = buf.pos;
    const ax = pa[(base + a) * 3], az = pa[(base + a) * 3 + 2];
    const bx = pa[(base + b) * 3], bz = pa[(base + b) * 3 + 2];
    const cx = pa[(base + c) * 3], cz = pa[(base + c) * 3 + 2];
    const up = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    if (up >= 0) buf.idx.push(base + a, base + b, base + c);
    else buf.idx.push(base + a, base + c, base + b);
  }
}

/** a flat ribbon along a polyline */
function ribbon(buf: Buf, pts: XZ[], width: number, color: number[], y: number) {
  const h = width / 2;
  const base = buf.n;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    let dx = b[0] - a[0];
    let dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    // miter: scale the offset at sharp corners, but not beyond 2×
    let k = 1;
    if (i > 0 && i < pts.length - 1) {
      const ux = p[0] - a[0], uz = p[1] - a[1];
      const ul = Math.hypot(ux, uz) || 1;
      const cos = (ux / ul) * dx + (uz / ul) * dz;
      k = Math.min(2, 1 / Math.max(0.5, cos));
    }
    const nx = -dz * h * k;
    const nz = dx * h * k;
    buf.pos.push(p[0] + nx, y, p[1] + nz, p[0] - nx, y, p[1] - nz);
    buf.col.push(...color, ...color);
    if (i > 0) {
      const v = base + i * 2;
      buf.idx.push(v - 2, v - 1, v + 1, v - 2, v + 1, v);
    }
  }
}

// ------------------------------------------------------------------ the world

export type World = {
  group: Group;
  tiles: Mesh[];
  rotors: Object3D[];
  /** highest structure per 100 m cell, for the soft floor of the flight */
  heightAt: (x: number, z: number) => number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  counts: { buildings: number; trees: number; vertices: number };
  /** how much the aerial photograph covers the ground (0–1): it shows the woods itself, so fewer cones stand */
  setPhoto: (amount: number) => void;
};

export function buildWorld(city: City, outlines: XZ[][]): World {
  const group = new Group();
  let vertices = 0;

  // ground plane, far beyond the town, fading into the haze
  const ground = new Mesh(new PlaneGeometry(80000, 80000), new MeshBasicMaterial({ color: GROUND, depthWrite: false, depthTest: false }));
  ground.rotation.x = -Math.PI / 2;
  ground.renderOrder = -30;
  group.add(ground);

  // land use, one mesh, drawn in the order of the kinds (water last)
  const areas = new Buf();
  const forestTris: XZ[][] = [];
  for (let i = 0; i < city.areas.length; i++) {
    const a = city.areas[i];
    const c = new Color(a.kind === A.farmland ? FIELD_TONES[Math.floor(hash(i) * FIELD_TONES.length)] : AREA_COLOR[a.kind]);
    const before = buf3(areas);
    fillPolygon(areas, a.rings, rgb(c, 0.98 + hash(i + 7) * 0.04), 0);
    if (a.kind === A.forest || a.kind === A.park) {
      for (let t = before; t < areas.idx.length; t += 3) {
        const tri = [0, 1, 2].map((k) => [areas.pos[areas.idx[t + k] * 3], areas.pos[areas.idx[t + k] * 3 + 2]] as XZ);
        forestTris.push(a.kind === A.park ? [...tri, [0, 0]] : tri);
      }
    }
  }
  const areaMesh = new Mesh(areas.geometry(), new MeshBasicMaterial({ vertexColors: true, depthWrite: false, depthTest: false }));
  areaMesh.renderOrder = -20;
  areaMesh.frustumCulled = false;
  group.add(areaMesh);
  vertices += areas.n;

  // Stadtteil borders: a faint light line
  const borders = new Buf();
  for (const r of outlines) ribbon(borders, [...r, r[0]], 6, [255, 255, 255], 0);
  // depth test against the buildings (nothing on the ground writes depth): the line stays visible over the
  // aerial photograph, which is drawn in the same transparent pass, and goes behind houses
  const borderMesh = new Mesh(borders.geometry(), new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.45, depthWrite: false }));
  borderMesh.renderOrder = -15;
  borderMesh.frustumCulled = false;
  group.add(borderMesh);

  // roads, rails, rivers in drawing order (the model is sorted by kind)
  const lines = new Buf();
  const powerSegs: number[] = [];
  const pylonH = new Map<string, number>();
  for (const s of city.structures) if (s.kind === S.pylon) pylonH.set(`${Math.round(s.x / 2)},${Math.round(s.z / 2)}`, s.height);
  const pyl = (p: XZ) => {
    for (const dx of [-1, 0, 1]) for (const dz of [-1, 0, 1]) {
      const h = pylonH.get(`${Math.round(p[0] / 2) + dx},${Math.round(p[1] / 2) + dz}`);
      if (h) return h * 0.95;
    }
    return 30;
  };
  for (const l of city.lines) {
    if (l.kind === L.power) {
      for (let i = 1; i < l.pts.length; i++) {
        const a = l.pts[i - 1];
        const b = l.pts[i];
        powerSegs.push(a[0], pyl(a), a[1], b[0], pyl(b), b[1]);
      }
      continue;
    }
    const c = new Color(LINE_COLOR[l.kind]);
    if (l.kind === L.rail) ribbon(lines, l.pts, l.width + 3, rgb(new Color('#c9c2b6')), 0);
    ribbon(lines, l.pts, l.width, rgb(c), 0);
  }
  // drawn after the aerial photograph (transparent pass, depth-tested against the buildings, nothing on the ground
  // writes depth): they fade in as the reader makes the photograph see-through (setPhoto)
  const lineMat = new MeshBasicMaterial({ vertexColors: true, depthWrite: false, transparent: true, side: DoubleSide });
  const lineMesh = new Mesh(lines.geometry(), lineMat);
  lineMesh.renderOrder = -10;
  lineMesh.frustumCulled = false;
  group.add(lineMesh);
  vertices += lines.n;

  const power = new BufferGeometry();
  power.setAttribute('position', new BufferAttribute(new Float32Array(powerSegs), 3));
  group.add(new LineSegments(power, new LineBasicMaterial({ color: '#7d8287', transparent: true, opacity: 0.55 })));

  // buildings, by 1 km tile
  const tileBufs = new Map<string, Buf>();
  const cells = new Map<number, number>();
  const cellKey = (x: number, z: number) => Math.floor(x / 100) * 100000 + Math.floor(z / 100);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let bi = 0; bi < city.buildings.length; bi++) {
    const b = city.buildings[bi];
    const p = b.pts;
    const n = p.length;
    const key = `${Math.floor(p[0][0] / TILE)},${Math.floor(p[0][1] / TILE)}`;
    let buf = tileBufs.get(key);
    if (!buf) tileBufs.set(key, (buf = new Buf()));
    const h = b.height;
    const tone = 0.95 + hash(bi) * 0.08;
    const c = new Color(BUILDING_COLOR[b.kind] ?? BUILDING_COLOR[B.house]);
    const top = rgb(c, tone);
    const bottom = rgb(c, tone * 0.8);
    const base = buf.n;
    for (const [x, z] of p) {
      buf.pos.push(x, 0, z);
      buf.col.push(...bottom);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
      const ck = cellKey(x, z);
      cells.set(ck, Math.max(cells.get(ck) ?? 0, h));
    }
    for (const [x, z] of p) buf.pos.push(x, h, z), buf.col.push(...top);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      // ring runs counter-clockwise on the map: (a, b, b') faces outwards
      buf.idx.push(base + i, base + j, base + n + j, base + i, base + n + j, base + n + i);
    }
    const roof = ShapeUtils.triangulateShape(p.map(([x, z]) => new Vector2(x, z)), []);
    for (const [a, bb, cc] of roof) {
      const up = (p[bb][1] - p[a][1]) * (p[cc][0] - p[a][0]) - (p[bb][0] - p[a][0]) * (p[cc][1] - p[a][1]);
      if (up >= 0) buf.idx.push(base + n + a, base + n + bb, base + n + cc);
      else buf.idx.push(base + n + a, base + n + cc, base + n + bb);
    }
  }
  const buildingMat = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const tiles: Mesh[] = [];
  for (const buf of tileBufs.values()) {
    const m = new Mesh(buf.geometry(), buildingMat);
    vertices += buf.n;
    tiles.push(m);
    group.add(m);
  }

  // tall structures
  const rotors: Object3D[] = [];
  const concrete = new MeshLambertMaterial({ color: '#e4e1db', side: DoubleSide });
  const chimneyMat = new MeshLambertMaterial({ color: '#d8d6d2' });
  const bandMat = new MeshLambertMaterial({ color: '#b9564a' });
  const white = new MeshLambertMaterial({ color: '#f4f4f2' });
  const pylons: { x: number; z: number; h: number }[] = [];
  for (const s of city.structures) {
    const ck = cellKey(s.x, s.z);
    cells.set(ck, Math.max(cells.get(ck) ?? 0, s.kind === S.wind ? s.height + s.radius : s.height));
    if (s.kind === S.chimney) {
      const r = Math.min(8, Math.max(2.5, s.radius));
      const m = new Mesh(new CylinderGeometry(r * 0.7, r, s.height, 16), chimneyMat);
      m.position.set(s.x, s.height / 2, s.z);
      const band = new Mesh(new CylinderGeometry(r * 0.72, r * 0.74, s.height * 0.06, 16), bandMat);
      band.position.set(s.x, s.height * 0.93, s.z);
      group.add(m, band);
    } else if (s.kind === S.cooling) {
      const R = s.radius;
      const h = s.height;
      const prof = [[1, 0], [0.88, 0.18], [0.76, 0.42], [0.68, 0.66], [0.66, 0.8], [0.68, 0.92], [0.7, 1]].map(([r, y]) => new Vector2(r * R, y * h));
      const m = new Mesh(new LatheGeometry(prof, 28), concrete);
      m.position.set(s.x, 0, s.z);
      group.add(m);
    } else if (s.kind === S.wind) {
      const tower = new Mesh(new CylinderGeometry(1.3, 2.6, s.height, 10), white);
      tower.position.set(s.x, s.height / 2, s.z);
      const head = new Group();
      head.position.set(s.x, s.height, s.z);
      head.rotation.y = Math.PI * 0.25 + hash(Math.round(s.x)) * 0.2; // facing roughly south-west, the usual wind
      const nacelle = new Mesh(new BoxGeometry(3.4, 3.4, 10), white);
      nacelle.position.z = -2;
      const rotor = new Group();
      rotor.position.z = 3.5;
      const bladeGeo = new BoxGeometry(1.6, s.radius, 0.4);
      bladeGeo.translate(0, s.radius / 2, 0);
      for (let k = 0; k < 3; k++) {
        const bl = new Mesh(bladeGeo, white);
        bl.rotation.z = (k * Math.PI * 2) / 3;
        rotor.add(bl);
      }
      rotor.rotation.z = hash(Math.round(s.z)) * Math.PI;
      head.add(nacelle, rotor);
      rotors.push(rotor);
      group.add(tower, head);
    } else if (s.kind === S.pylon) pylons.push({ x: s.x, z: s.z, h: s.height });
  }
  if (pylons.length) {
    const g = new CylinderGeometry(0.5, 3.2, 1, 4);
    g.translate(0, 0.5, 0);
    const im = new InstancedMesh(g, new MeshLambertMaterial({ color: '#9aa0a6' }), pylons.length);
    const m4 = new Matrix4();
    pylons.forEach((p, i) => im.setMatrixAt(i, m4.compose(new Vector3(p.x, 0, p.z), new Quaternion(), new Vector3(1, p.h, 1))));
    im.computeBoundingSphere();
    group.add(im);
  }

  // trees: scattered in woods (dense) and parks (sparse), deterministic
  const spots: { x: number; z: number; s: number; c: number }[] = [];
  let seed = 1;
  for (const tri of forestTris) {
    const park = tri.length === 4;
    const [a, b, c] = tri;
    const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
    let n = area / (park ? 900 : 260);
    while (n > 0 && spots.length < 40000) {
      if (n < 1 && hash(seed++) > n) break;
      n--;
      let u = hash(seed++);
      let v = hash(seed++);
      if (u + v > 1) (u = 1 - u), (v = 1 - v);
      spots.push({ x: a[0] + u * (b[0] - a[0]) + v * (c[0] - a[0]), z: a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]), s: 0.75 + hash(seed++) * 0.6, c: hash(seed++) });
    }
  }
  // mixed (deterministically), so that the first part of the list is an even sample of all woods
  for (let i = spots.length - 1; i > 0; i--) {
    const j = Math.floor(hash(seed++) * (i + 1));
    [spots[i], spots[j]] = [spots[j], spots[i]];
  }
  let trees: InstancedMesh | null = null;
  if (spots.length) {
    const g = new ConeGeometry(4.5, 15, 6);
    g.translate(0, 9, 0);
    const im = new InstancedMesh(g, new MeshLambertMaterial({ color: '#ffffff', flatShading: true }), spots.length);
    const m4 = new Matrix4();
    const tones = ['#5f9a5e', '#6ea566', '#548f58', '#7aab6a'].map((c) => new Color(c));
    spots.forEach((t, i) => {
      im.setMatrixAt(i, m4.compose(new Vector3(t.x, 0, t.z), new Quaternion(), new Vector3(t.s, t.s, t.s)));
      im.setColorAt(i, tones[Math.floor(t.c * tones.length)]);
    });
    im.computeBoundingSphere();
    group.add(im);
    trees = im;
    vertices += spots.length * 8;
  }

  const heightAt = (x: number, z: number) => {
    let h = 0;
    for (const dx of [-100, 0, 100]) for (const dz of [-100, 0, 100]) h = Math.max(h, cells.get(cellKey(x + dx, z + dz)) ?? 0);
    return h;
  };
  // roads, rivers and the trees come back as the photograph gets see-through, but only towards the end of the
  // slider (flatShare); the trees are mixed, so any count is an even sample, and a few always keep a sense of height
  const setPhoto = (amount: number) => {
    const back = flatShare(amount);
    lineMat.opacity = back;
    lineMesh.visible = back > 0.01;
    if (trees) trees.count = Math.round(spots.length * (PHOTO_TREES + (1 - PHOTO_TREES) * back));
  };
  return { group, tiles, rotors, heightAt, bounds: { minX, maxX, minZ, maxZ }, counts: { buildings: city.buildings.length, trees: spots.length, vertices }, setPhoto };
}

/** current index count, to find the triangles a polygon just added */
const buf3 = (b: Buf) => b.idx.length;

/** a dome around the camera, light at the horizon and bluer above */
export function skyDome() {
  const g = new SphereGeometry(20000, 24, 12);
  const pos = g.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  const c = new Color();
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, Math.min(1, (pos.getY(i) + 800) / 12000));
    c.copy(SKY.horizon).lerp(SKY.zenith, Math.pow(t, 0.8));
    c.toArray(col, i * 3);
  }
  g.setAttribute('color', new BufferAttribute(col, 3));
  const m = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, fog: false, depthWrite: false }));
  m.renderOrder = -40;
  return m;
}
