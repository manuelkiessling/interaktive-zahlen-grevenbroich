/**
 * Real air traffic in the sky (prototype): the aircraft around Grevenbroich as the server passes them on from
 * adsb.lol (server/src/traffic.ts), only while flying together. A new list comes about once a minute; in
 * between every aircraft flies on with its speed, climb and turn rate (on a circle while it turns), and when the
 * next list says something different, the difference fades out over a few seconds instead of jumping.
 *
 * Three kinds, each one draw call: airliners, small aircraft (the toy plane in grey) and helicopters, life size up
 * close and never smaller than a few pixels far off. Airliners at cruising height are often 10 to 30 km away:
 * they are not hidden by the haze over the town, and what lies beyond the camera's range is drawn in the same
 * direction a little closer (angle and size on screen stay the same). Name tags show the call sign of airline
 * flights at every distance (with the height above ground when near) and open their details when tapped; other
 * aircraft get a tag only up close.
 */
import { BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, Euler, Float32BufferAttribute, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, SphereGeometry, Vector3, type Camera, type Scene } from 'three';
import { drawScale, planeGeometries } from './multiplayer';
import { project } from './geo';
import type { Aircraft, TrafficState } from '../../server/src/traffic.ts';
import type { FlightInfo } from '../../server/src/flights.ts';

/** time constant of a correction (ms), and the largest difference that still glides (m; beyond: a jump) */
export const SETTLE_REAL = 3000;
const GLIDE_MAX = 6000;
/** how long an aircraft flies on without news, and how long of that on its curve (s) */
const FLY_ON = 150;
const TURN_ON = 30;
/** the camera reaches 30 km: farther aircraft are drawn this far off, in their direction */
const NEAR_FAR = 28000;
/** name tags: fully visible up to, gone beyond (m) */
const TAG_FULL = 9000;
const TAG_GONE = 16000;

const KINDS = [
  { span: 15, minPx: 10, name: 'Kleinflugzeug' },
  { span: 34, minPx: 12, name: 'Flugzeug' },
  { span: 11, minPx: 10, name: 'Hubschrauber' },
] as const;

/** where an aircraft is t seconds after the moment of its list: on its circle while it turns (for TURN_ON
 *  seconds), then straight on; height with its climb, never below 20 m. Returns x, y, z (m) and heading. */
export function predict(a: { x: number; y: number; z: number; track: number; speed: number; climb: number; turn: number }, t: number): [number, number, number, number] {
  const s = Math.max(0, Math.min(t, FLY_ON));
  const arc = Math.min(s, TURN_ON);
  let x = a.x;
  let z = a.z;
  let h = a.track;
  if (Math.abs(a.turn) > 1e-4) {
    const r = a.speed / a.turn;
    const h1 = a.track + a.turn * arc;
    x += r * (Math.cos(a.track) - Math.cos(h1));
    z -= r * (Math.sin(h1) - Math.sin(a.track));
    h = h1;
  } else {
    x += Math.sin(h) * a.speed * arc;
    z -= Math.cos(h) * a.speed * arc;
  }
  const rest = s - arc;
  x += Math.sin(h) * a.speed * rest;
  z -= Math.cos(h) * a.speed * rest;
  return [x, Math.max(20, a.y + a.climb * s), z, h];
}

const wrap = (d: number) => {
  d %= Math.PI * 2;
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d;
};

type Base = { x: number; y: number; z: number; track: number; speed: number; climb: number; turn: number; t0: number };
/** one real aircraft: its last report (base), the fading correction and its name tag */
export type Real = { id: number; kind: 0 | 1 | 2; label: string; info: FlightInfo | null; base: Base; err: [number, number, number, number]; errAt: number; tag: HTMLButtonElement | null };

/** where to show an aircraft at `now` (own clock, ms): its curve plus what is left of the correction */
export function shownAt(r: Real, now: number): [number, number, number, number] {
  const p = predict(r.base, (now - r.base.t0) / 1000);
  const f = Math.exp(-Math.max(0, now - r.errAt) / SETTLE_REAL);
  return [p[0] + r.err[0] * f, p[1] + r.err[1] * f, p[2] + r.err[2] * f, p[3] + r.err[3] * f];
}

/** a new list for the aircraft known so far: moved bases, corrections that glide, gone ones removed. Returns the
 *  ids that came and went (for the name tags). */
export function applyList(known: Map<number, Real>, list: readonly Aircraft[], age: number, now: number) {
  const t0 = now - age;
  const seen = new Set<number>();
  const added: Real[] = [];
  for (const [id, lat, lon, alt, track, speed, climb, turn, kind, label, info = null] of list) {
    seen.add(id);
    const [x, z] = project(lat, lon);
    const base: Base = { x, y: alt, z, track, speed, climb, turn, t0 };
    const r = known.get(id);
    if (!r) {
      const n: Real = { id, kind, label, info, base, err: [0, 0, 0, 0], errAt: now, tag: null };
      known.set(id, n);
      added.push(n);
      continue;
    }
    const was = shownAt(r, now);
    r.base = base;
    const p = predict(base, (now - t0) / 1000);
    const err: [number, number, number, number] = [was[0] - p[0], was[1] - p[1], was[2] - p[2], wrap(was[3] - p[3])];
    r.err = Math.hypot(err[0], err[1], err[2]) > GLIDE_MAX ? [0, 0, 0, 0] : err;
    r.errAt = now;
    r.kind = kind;
    r.label = label;
    r.info = info;
  }
  const removed: Real[] = [];
  for (const [id, r] of known)
    if (!seen.has(id)) {
      known.delete(id);
      removed.push(r);
    }
  return { added, removed };
}

// ------------------------------------------------------------------ shapes

type Part = { g: BufferGeometry; at?: Matrix4; color: string };
const M = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz)), new Vector3(sx, sy, sz));

/** simple parts in one geometry with a colour per vertex (nose along -z, y up, metres) */
function merge(parts: Part[]) {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const c = new Color();
  for (const p of parts) {
    const g = p.g.index ? p.g.toNonIndexed() : p.g;
    if (p.at) g.applyMatrix4(p.at);
    g.computeVertexNormals();
    const a = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const own = g.getAttribute('color');
    if (p.color) c.set(p.color);
    for (let i = 0; i < a.count; i++) {
      pos.push(a.getX(i), a.getY(i), a.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      if (own && !p.color) col.push(own.getX(i), own.getY(i), own.getZ(i));
      else col.push(c.r, c.g, c.b);
    }
    g.dispose();
    if (g !== p.g) p.g.dispose();
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new Float32BufferAttribute(col, 3));
  return out;
}

const WHITE = '#eef1f3';
const WING = '#c3ccd2';
const DARKGREY = '#55636b';
const TAIL = '#3f6273';

/** an airliner of about 38 m, 34 m span: round fuselage, swept wings with two engines, tailplane and fin */
function airliner() {
  const parts: Part[] = [
    { g: new CylinderGeometry(2, 2, 28, 12), at: M(0, 0, 0, Math.PI / 2), color: WHITE },
    { g: new SphereGeometry(2, 12, 8), at: M(0, 0, -14, 0, 0, 0, 1, 1, 2), color: WHITE },
    { g: new ConeGeometry(2, 9, 12), at: M(0, 0.4, 18.5, Math.PI / 2, 0, 0, 1, 1, 0.8), color: WHITE },
  ];
  for (const s of [-1, 1]) {
    parts.push(
      // swept back: the tips lie behind the roots
      { g: new BoxGeometry(16, 0.5, 5), at: M(s * 9, -1, 2.5, 0, -s * 0.45, 0), color: WING },
      { g: new CylinderGeometry(1.1, 1.0, 4.2, 10), at: M(s * 6.5, -2.2, -1.5, Math.PI / 2), color: DARKGREY },
      { g: new BoxGeometry(6, 0.35, 2.6), at: M(s * 3.5, 0.6, 18.5, 0, -s * 0.5, 0), color: WING },
    );
  }
  parts.push({ g: new BoxGeometry(0.35, 6, 3.4), at: M(0, 4.0, 18.2, -0.5, 0, 0), color: TAIL });
  return merge(parts);
}

/** a helicopter of about 12 m: cabin, tail boom with fin, skids, a rotor of 11 m (standing still) */
function helicopter() {
  const parts: Part[] = [
    { g: new SphereGeometry(1.4, 10, 8), at: M(0, 0, -0.8, 0, 0, 0, 1, 1, 1.7), color: '#d7dde0' },
    { g: new BoxGeometry(0.45, 0.45, 6), at: M(0, 0.3, 4.2), color: '#d7dde0' },
    { g: new BoxGeometry(0.2, 1.6, 0.9), at: M(0, 0.9, 7.1), color: TAIL },
    { g: new BoxGeometry(11, 0.06, 0.35), at: M(0, 1.7, -0.6, 0, 0.6, 0), color: DARKGREY },
    { g: new BoxGeometry(11, 0.06, 0.35), at: M(0, 1.7, -0.6, 0, -0.97, 0), color: DARKGREY },
    { g: new CylinderGeometry(0.15, 0.15, 0.7, 6), at: M(0, 1.35, -0.6), color: DARKGREY },
  ];
  for (const s of [-1, 1]) parts.push({ g: new BoxGeometry(0.14, 0.14, 3.6), at: M(s * 0.95, -1.55, -0.6), color: DARKGREY });
  return merge(parts);
}

/** the toy plane of plane.ts in greys: so it does not pass for one of the people flying along */
function smallPlane() {
  const g = planeGeometries();
  const prop = g.prop.clone().applyMatrix4(g.propAt);
  const out = merge([
    { g: g.base, color: '' },
    { g: g.accent, color: '#8a979e' },
    { g: prop, color: '' },
  ]);
  g.prop.dispose();
  return out;
}

// ------------------------------------------------------------------ the view

const int = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });

export type TrafficView = ReturnType<typeof createTrafficView>;

export function createTrafficView(opts: { scene: Scene; layer: HTMLElement; cap?: number; onPick?: (id: number) => void }) {
  const cap = opts.cap ?? 60;
  const meshes = [smallPlane(), airliner(), helicopter()].map((g) => {
    // not in the haze over the town: aircraft high up are seen from far away
    const m = new InstancedMesh(g, new MeshLambertMaterial({ vertexColors: true, flatShading: true, fog: false }), cap);
    m.count = 0;
    m.frustumCulled = false;
    opts.scene.add(m);
    return m;
  });
  const known = new Map<number, Real>();
  let state: TrafficState = 0;
  let seenAny = false;

  /** the aircraft whose details are open (its tag stands out) */
  let picked = -1;
  const tagFor = (r: Real) => {
    const t = document.createElement('button');
    t.type = 'button';
    t.className = 'mp-tag real';
    t.tabIndex = -1;
    t.hidden = true;
    t.addEventListener('click', () => r.label && opts.onPick?.(r.id));
    opts.layer.append(t);
    return t;
  };

  function set(list: readonly Aircraft[], age: number, s: TrafficState, now: number) {
    state = s;
    if (list.length) seenAny = true;
    const { added, removed } = applyList(known, list, age, now);
    for (const r of removed) r.tag?.remove();
    for (const r of added) r.tag = tagFor(r);
  }

  function clear() {
    for (const r of known.values()) r.tag?.remove();
    known.clear();
    for (const m of meshes) m.count = 0;
  }

  const m4 = new Matrix4();
  const q = new Quaternion();
  const e = new Euler();
  const pos = new Vector3();
  const dir = new Vector3();
  const size = new Vector3();
  const v = new Vector3();
  const counts = [0, 0, 0];

  function update(camera: Camera, w: number, h: number, now: number) {
    const fov = (camera as Camera & { fov?: number }).fov ?? 60;
    counts[0] = counts[1] = counts[2] = 0;
    for (const r of known.values()) {
      const tag = r.tag!;
      if ((now - r.base.t0) / 1000 > FLY_ON) {
        tag.hidden = true;
        continue;
      }
      const [x, y, z, heading] = shownAt(r, now);
      pos.set(x, y, z);
      let d = camera.position.distanceTo(pos);
      // beyond the camera's range: the same direction, closer, the same size on screen
      let k = 1;
      if (d > NEAR_FAR) {
        k = NEAR_FAR / d;
        // the direction first: pos is overwritten after
        dir.subVectors(pos, camera.position).multiplyScalar(k);
        pos.copy(camera.position).add(dir);
      }
      const kind = KINDS[r.kind];
      const scale = drawScale(d, h, fov, kind.span, kind.minPx, 60) * k;
      const b = r.base;
      const pitch = Math.atan2(b.climb, Math.max(30, b.speed));
      const bank = Math.max(-0.5, Math.min(0.5, Math.atan((b.speed * b.turn) / 9.81)));
      q.setFromEuler(e.set(pitch, -heading, -bank, 'YXZ'));
      m4.compose(pos, q, size.setScalar(scale));
      const mesh = meshes[r.kind];
      if (counts[r.kind] < cap) mesh.setMatrixAt(counts[r.kind]++, m4);
      // the name tag: call sign of airline flights at every distance (tap: details), else the kind up close; the
      // height while near
      const a = r.label ? 1 : d <= TAG_FULL ? 1 : Math.max(0, 1 - (d - TAG_FULL) / (TAG_GONE - TAG_FULL));
      v.set(pos.x, pos.y + 6 * scale, pos.z).project(camera);
      const show = a > 0.05 && v.z < 1 && v.z > -1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2;
      if (tag.hidden === show) tag.hidden = !show;
      if (show) {
        const name = r.label || kind.name;
        const text = d <= TAG_GONE ? `${name} · ${int.format(Math.round(y / 50) * 50)} m` : name;
        if (tag.textContent !== text) tag.textContent = text;
        const pick = !!r.label;
        if (tag.classList.contains('pick') !== pick) tag.classList.toggle('pick', pick);
        if (tag.classList.contains('on') !== (r.id === picked)) tag.classList.toggle('on', r.id === picked);
        if (pick && tag.getAttribute('aria-label') !== `Flug ${r.label}: Einzelheiten`) tag.setAttribute('aria-label', `Flug ${r.label}: Einzelheiten`);
        tag.style.transform = `translate(${(((v.x + 1) / 2) * w).toFixed(1)}px, ${(((1 - v.y) / 2) * h).toFixed(1)}px) translate(-50%, -100%)`;
        tag.style.opacity = a.toFixed(2);
      }
    }
    meshes.forEach((m, i) => {
      m.count = counts[i];
      m.instanceMatrix.needsUpdate = true;
    });
  }

  return {
    set,
    clear,
    update,
    /** the drawn instances of one kind (checks) */
    meshes,
    count: () => known.size,
    /** one aircraft now, for its details: where it is (x, y, z, heading), its last report, call sign and details */
    get(id: number, now = performance.now()) {
      const r = known.get(id);
      if (!r || (now - r.base.t0) / 1000 > FLY_ON) return null;
      return { label: r.label, info: r.info, kind: r.kind, at: shownAt(r, now), speed: r.base.speed, climb: r.base.climb };
    },
    /** marks the aircraft whose details are open (-1: none) */
    pick(id: number) {
      picked = id;
    },
    state: () => state,
    seenAny: () => seenAny,
    /** where the aircraft are now (for checks in the browser console) */
    where: (now = performance.now()) => [...known.values()].map((r) => ({ id: r.id, label: r.label, kind: r.kind, at: shownAt(r, now).map(Math.round) })),
  };
}
