/**
 * The compact city model: what tools/flug/build-city.ts writes and the page reads. A plain binary layout (little
 * endian), coordinates in world metres (see geo.ts) quantised to QUANTUM and stored as differences to the previous
 * point, which keeps the numbers small and the file well compressible. Delivered base64-encoded inside a JS module,
 * because the page may not fetch anything at run time.
 *
 *   header   "GVF1", u32 version
 *   buildings  u32 n; per building u8 points, u16 height (dm), u8 kind; then all points
 *   lines      u32 n; per line u16 points, u8 kind, u8 width (0.5 m); then all points
 *   areas      u32 n; per area u8 kind, u8 rings; u16 points per ring; then all points
 *   structures u32 n; per structure u8 kind, i32 x, i32 z (dm), u16 height (dm), u16 radius (dm)
 */
import type { XZ } from './geo';

export const MAGIC = 0x31465647; // "GVF1"
export const VERSION = 1;
export const QUANTUM = 0.5;

/** building kinds (low 4 bits); bit 7 is set when the height is an estimate (no height/levels tag in OSM) */
export const B = { house: 0, apartments: 1, commercial: 2, industrial: 3, public: 4, religious: 5, small: 6, farm: 7, plant: 8, greenhouse: 9 } as const;
export const B_ESTIMATED = 0x80;

/** line kinds, in drawing order (later ones on top) */
export const L = { stream: 0, river: 1, disused: 2, rail: 3, track: 4, service: 5, path: 6, minor: 7, tertiary: 8, secondary: 9, primary: 10, motorway: 11, power: 12 } as const;

/** area kinds, in drawing order (later ones on top) */
export const A = { residential: 0, commercial: 1, industrial: 2, farmland: 3, meadow: 4, farmyard: 5, orchard: 6, scrub: 7, forest: 8, park: 9, cemetery: 10, pitch: 11, parking: 12, water: 13 } as const;

/** tall structures drawn with their own shapes */
export const S = { chimney: 0, cooling: 1, wind: 2, pylon: 3 } as const;

export type Building = { pts: XZ[]; height: number; kind: number; estimated: boolean };
export type Line = { pts: XZ[]; kind: number; width: number };
export type Area = { rings: XZ[][]; kind: number };
export type Structure = { kind: number; x: number; z: number; height: number; radius: number };
export type City = { buildings: Building[]; lines: Line[]; areas: Area[]; structures: Structure[] };

class Writer {
  buf = new DataView(new ArrayBuffer(1 << 20));
  o = 0;
  private need(n: number) {
    if (this.o + n <= this.buf.byteLength) return;
    const next = new DataView(new ArrayBuffer(Math.max(this.buf.byteLength * 2, this.o + n)));
    new Uint8Array(next.buffer).set(new Uint8Array(this.buf.buffer, 0, this.o));
    this.buf = next;
  }
  u8(v: number) {
    this.need(1);
    this.buf.setUint8(this.o, v);
    this.o += 1;
  }
  u16(v: number) {
    this.need(2);
    this.buf.setUint16(this.o, v, true);
    this.o += 2;
  }
  i16(v: number) {
    this.need(2);
    this.buf.setInt16(this.o, v, true);
    this.o += 2;
  }
  u32(v: number) {
    this.need(4);
    this.buf.setUint32(this.o, v, true);
    this.o += 4;
  }
  i32(v: number) {
    this.need(4);
    this.buf.setInt32(this.o, v, true);
    this.o += 4;
  }
  bytes() {
    return new Uint8Array(this.buf.buffer, 0, this.o);
  }
}

/** writes points as quantised differences; `prev` carries the last point across features */
function writePts(w: Writer, pts: readonly XZ[], prev: { x: number; z: number }) {
  for (const [x, z] of pts) {
    const qx = Math.round(x / QUANTUM);
    const qz = Math.round(z / QUANTUM);
    const dx = qx - prev.x;
    const dz = qz - prev.z;
    if (Math.abs(dx) > 32767 || Math.abs(dz) > 32767) throw new Error(`Sprung zu groß: ${dx}, ${dz}`);
    w.i16(dx);
    w.i16(dz);
    prev.x = qx;
    prev.z = qz;
  }
}

const clamp16 = (v: number) => Math.max(0, Math.min(65535, Math.round(v)));

export function encodeCity(c: City): Uint8Array {
  const w = new Writer();
  w.u32(MAGIC);
  w.u32(VERSION);
  const prev = { x: 0, z: 0 };

  w.u32(c.buildings.length);
  for (const b of c.buildings) {
    if (b.pts.length > 255) throw new Error('Gebäude mit mehr als 255 Punkten');
    w.u8(b.pts.length);
    w.u16(clamp16(b.height * 10));
    w.u8(b.kind | (b.estimated ? B_ESTIMATED : 0));
  }
  for (const b of c.buildings) writePts(w, b.pts, prev);

  w.u32(c.lines.length);
  for (const l of c.lines) {
    w.u16(l.pts.length);
    w.u8(l.kind);
    w.u8(Math.min(255, Math.round(l.width * 2)));
  }
  for (const l of c.lines) writePts(w, l.pts, prev);

  w.u32(c.areas.length);
  for (const a of c.areas) {
    w.u8(a.kind);
    w.u8(a.rings.length);
  }
  for (const a of c.areas) for (const r of a.rings) w.u16(r.length);
  for (const a of c.areas) for (const r of a.rings) writePts(w, r, prev);

  w.u32(c.structures.length);
  for (const s of c.structures) {
    w.u8(s.kind);
    w.i32(Math.round(s.x * 10));
    w.i32(Math.round(s.z * 10));
    w.u16(clamp16(s.height * 10));
    w.u16(clamp16(s.radius * 10));
  }
  return w.bytes();
}

export function decodeCity(bytes: Uint8Array): City {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let o = 0;
  const u8 = () => v.getUint8(o++);
  const u16 = () => ((o += 2), v.getUint16(o - 2, true));
  const i16 = () => ((o += 2), v.getInt16(o - 2, true));
  const u32 = () => ((o += 4), v.getUint32(o - 4, true));
  const i32 = () => ((o += 4), v.getInt32(o - 4, true));
  if (u32() !== MAGIC) throw new Error('kein Stadtmodell');
  if (u32() !== VERSION) throw new Error('falsche Version des Stadtmodells');
  let px = 0;
  let pz = 0;
  const pts = (n: number) => {
    const out: XZ[] = new Array(n);
    for (let i = 0; i < n; i++) {
      px += i16();
      pz += i16();
      out[i] = [px * QUANTUM, pz * QUANTUM];
    }
    return out;
  };

  const nb = u32();
  const buildings: Building[] = new Array(nb);
  const bn: number[] = new Array(nb);
  for (let i = 0; i < nb; i++) {
    bn[i] = u8();
    const height = u16() / 10;
    const k = u8();
    buildings[i] = { pts: [], height, kind: k & 0x0f, estimated: (k & B_ESTIMATED) !== 0 };
  }
  for (let i = 0; i < nb; i++) buildings[i].pts = pts(bn[i]);

  const nl = u32();
  const lines: Line[] = new Array(nl);
  const ln: number[] = new Array(nl);
  for (let i = 0; i < nl; i++) {
    ln[i] = u16();
    lines[i] = { pts: [], kind: u8(), width: u8() / 2 };
  }
  for (let i = 0; i < nl; i++) lines[i].pts = pts(ln[i]);

  const na = u32();
  const areas: Area[] = new Array(na);
  const ar: number[] = new Array(na);
  for (let i = 0; i < na; i++) {
    areas[i] = { kind: u8(), rings: [] };
    ar[i] = u8();
  }
  const rn: number[][] = areas.map((_, i) => Array.from({ length: ar[i] }, () => u16()));
  for (let i = 0; i < na; i++) areas[i].rings = rn[i].map((n) => pts(n));

  const ns = u32();
  const structures: Structure[] = new Array(ns);
  for (let i = 0; i < ns; i++) structures[i] = { kind: u8(), x: i32() / 10, z: i32() / 10, height: u16() / 10, radius: u16() / 10 };
  if (o !== bytes.byteLength) throw new Error('Stadtmodell: Restbytes');
  return { buildings, lines, areas, structures };
}

/** base64 → bytes, in the browser and in node */
export function fromBase64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
