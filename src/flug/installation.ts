/**
 * "Haushalt 2027 im Überblick": the key figures of the whole draft as a quiet installation on a field at the edge of
 * town (place and figures: landmarks.ts, INSTALLATION). Three groups on low plinths, each with one scale written on
 * its sign: income and expenses 2027 side by side (the part of the expenses not covered stands as a glass block on
 * the income), the Minus of each planned year as glass columns, and the largest investments of 2027.
 *
 * Few draw calls: all solid parts in one mesh, the glass in one more (plus its edges), four signs on one small canvas
 * texture. The values at the columns are sprites of a fixed size on screen (readable from afar, depth-tested), near by only.
 */
import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  EdgesGeometry,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  Vector3,
  type PerspectiveCamera,
} from 'three';
import { MONEY, type InstColumn, type InstGroup } from './landmarks';
import { project } from './geo';

/** colours: those of the budget site (MONEY); plinths light stone, posts grey */
export const LOOK = { in: MONEY.in, out: MONEY.out, invest: MONEY.invest, minus: MONEY.gap, plinth: '#ece6d6', post: '#9aa0a6' } as const;
/** words on the signs in the ink of their money colour */
const INKED: Record<string, string> = { Einnahmen: MONEY.inInk, Ausgaben: MONEY.outInk, Minus: MONEY.gapInk, Investitionen: MONEY.investInk };
const MARGIN = 10;
const GROUP_GAP = 40;
const PLINTH_H = 1.5;
/** the values at the columns show up from this distance on (metres, 3D) */
const LABELS_UNTIL = 1400;

export type Placed = { look: InstColumn['look']; x: number; w: number; y0: number; h: number; name: string; text: string; labelY: number };
export type Laid = {
  groups: { x0: number; x1: number; top: number; sign: { x: number; y: number }; cols: Placed[] }[];
  board: { x: number; y: number };
  /** local extent (x along the row, z towards the viewer) */
  bounds: { x0: number; x1: number; z0: number; z1: number };
  top: number;
};

/** half the width of the main sign (two short lines, see the signs below), metres */
const BOARD_HALF = 90;
const BOARD_X = BOARD_HALF + 25;

/**
 * Where everything stands, in metres, in the installation's own frame: the origin is the place's light beam, the row
 * runs along +x to its right (seen from the town), +z faces the town. The main sign stands between beam and row.
 */
export function layout(groups: InstGroup[]): Laid {
  const dims = groups.map((g) => (g.slots.length <= 2 ? { w: 55, pitch: 78 } : { w: 26, pitch: 52 }));
  const spans = groups.map((g, i) => (g.slots.length - 1) * dims[i].pitch + dims[i].w + 2 * MARGIN);
  let x = BOARD_X + BOARD_HALF + GROUP_GAP;
  const out: Laid['groups'] = [];
  let top = 0;
  groups.forEach((g, gi) => {
    const { w, pitch } = dims[gi];
    const x0 = x;
    const cols: Placed[] = [];
    let gTop = 0;
    g.slots.forEach((slot, si) => {
      const cx = x0 + MARGIN + w / 2 + si * pitch;
      for (const c of slot) {
        const y0 = PLINTH_H + (c.base ?? 0) / g.perMetre;
        const h = Math.max(0.5, c.value / g.perMetre);
        // the tall blocks carry their label half-way up, the others at their top
        const labelY = (c.look === 'in' || c.look === 'out') && h > 60 ? y0 + h / 2 : y0 + h;
        cols.push({ look: c.look, x: cx, w, y0, h, name: c.name, text: c.text, labelY });
        gTop = Math.max(gTop, y0 + h);
      }
    });
    x += spans[gi];
    out.push({ x0, x1: x, top: gTop, sign: { x: (x0 + x) / 2, y: gTop + 65 }, cols });
    top = Math.max(top, gTop);
    x += GROUP_GAP;
  });
  const depth = Math.max(...dims.map((d) => d.w)) / 2 + MARGIN;
  const board = { x: BOARD_X, y: 30 };
  return { groups: out, board, bounds: { x0: -30, x1: x - GROUP_GAP, z0: -depth, z1: depth }, top };
}

// ------------------------------------------------------------------ signs on one canvas

type Sign = { lines: { text: string; font: string; size: number; color: string }[] };
const PX = 3.2; // canvas pixels per metre (about what the screen shows from 250 m)
const PAD = 5; // metres

function drawSigns(signs: Sign[]) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  const sizes = signs.map((s) => {
    let w = 0;
    let h = PAD;
    for (const l of s.lines) {
      g.font = `${l.font.replace('{px}', String(l.size * PX))}`;
      w = Math.max(w, g.measureText(l.text).width / PX);
      h += l.size * 1.25;
    }
    return { w: w + 2 * PAD + 3, h: h + PAD * 0.6 };
  });
  // one sign per row: few signs, simple and still small
  c.width = Math.ceil(Math.max(...sizes.map((s) => s.w)) * PX);
  c.height = Math.ceil(sizes.reduce((a, s) => a + s.h * PX + 4, 0));
  let y = 0;
  const rects = signs.map((s, i) => {
    const { w, h } = sizes[i];
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.roundRect(0, y, w * PX, h * PX, 3 * PX);
    g.fill();
    // a band in the budget colour on the left: the kind of place, like the marks
    g.fillStyle = LOOK.in;
    g.fillRect(0, y + 2 * PX, 1.6 * PX, (h - 4) * PX);
    let ty = y + PAD * PX;
    for (const l of s.lines) {
      g.font = l.font.replace('{px}', String(l.size * PX));
      g.textBaseline = 'top';
      // word by word, so the money words carry their colour
      let tx = (PAD + 2) * PX;
      for (const [k, word] of l.text.split(' ').entries()) {
        const t = k ? ` ${word}` : word;
        g.fillStyle = l.color === INK ? (INKED[word.replace(/[,.:]$/, '')] ?? l.color) : l.color;
        g.fillText(t, tx, ty);
        tx += g.measureText(t).width;
      }
      ty += l.size * 1.25 * PX;
    }
    const r = { u0: 0, v0: y / c.height, u1: (w * PX) / c.width, v1: (y + h * PX) / c.height, w, h };
    y += h * PX + 4;
    return r;
  });
  return { canvas: c, rects };
}

/** a text in two lines of about equal length, broken at a space (or after a comma) */
export function splitTwo(t: string): string[] {
  const words = t.split(' ');
  let best = [t];
  let diff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ');
    const b = words.slice(i).join(' ');
    const d = Math.abs(a.length - b.length) - (a.endsWith(',') ? 6 : 0);
    if (d < diff) [best, diff] = [[a, b], d];
  }
  return best;
}

/** the column labels: name above, amount below in its ink; sizes in screen pixels */
const INK_OF: Record<InstColumn['look'], string> = { in: MONEY.inInk, out: MONEY.outInk, invest: MONEY.investInk, minus: MONEY.gapInk };
function drawLabels(items: { name: string; text: string; ink: string }[]) {
  const k = Math.min(2, Math.max(1, Math.round(globalThis.devicePixelRatio || 1)));
  const NAME = `500 ${12 * k}px "Instrument Sans Variable", "Instrument Sans", system-ui, sans-serif`;
  const VALUE = `700 ${14 * k}px "Instrument Sans Variable", "Instrument Sans", system-ui, sans-serif`;
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  const sizes = items.map((it) => {
    g.font = NAME;
    const a = g.measureText(it.name).width;
    g.font = VALUE;
    const b = g.measureText(it.text).width;
    return { w: Math.ceil(Math.max(a, b) / k) + 14, h: 37 };
  });
  c.width = Math.max(...sizes.map((s) => s.w)) * k;
  c.height = sizes.reduce((a, s) => a + s.h + 2, 0) * k;
  let y = 0;
  const rects = items.map((it, i) => {
    const { w, h } = sizes[i];
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.roundRect(0, y * k, w * k, h * k, 5 * k);
    g.fill();
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.font = NAME;
    g.fillStyle = MUTED;
    g.fillText(it.name, (w / 2) * k, (y + 15) * k);
    g.font = VALUE;
    g.fillStyle = it.ink;
    g.fillText(it.text, (w / 2) * k, (y + 31) * k);
    const r = { u0: 0, u1: (w * k) / c.width, v0: (y * k) / c.height, v1: ((y + h) * k) / c.height, w, h };
    y += h + 2;
    return r;
  });
  return { canvas: c, rects };
}

const DISPLAY = '650 {px}px "Bricolage Grotesque Variable", "Bricolage Grotesque", system-ui, sans-serif';
const TEXT = '500 {px}px "Instrument Sans Variable", "Instrument Sans", system-ui, sans-serif';
const INK = '#17262b';
const MUTED = '#52646a';

// ------------------------------------------------------------------ building it

function box(w: number, h: number, d: number, x: number, y: number, z: number) {
  const g = new BoxGeometry(w, h, d).toNonIndexed();
  g.translate(x, y + h / 2, z);
  return g;
}

/** many geometries in one, coloured per part */
function merge(parts: { g: BufferGeometry; color: string }[]) {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const c = new Color();
  for (const { g, color } of parts) {
    c.set(color);
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      col.push(c.r, c.g, c.b);
    }
    g.dispose();
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new Float32BufferAttribute(col, 3));
  return out;
}

export type Cover = { l: number; r: number; t: number; b: number; d: number };
export type Installation = {
  group: Group;
  update: (camera: PerspectiveCamera, w: number, h: number) => void;
  /** screen boxes of the signs and labels shown in the last update, with their distance (m, on the ground) */
  covers: Cover[];
  /** the middle of the row, the heading to look at it from the town, half its width */
  view: { x: number; z: number; heading: number; half: number };
  /** height to keep clear of, for the soft floor of the flight */
  heightAt: (x: number, z: number) => number;
};

export function createInstallation(spec: { title: string; note: string; groups: InstGroup[] }, at: { lat: number; lon: number }, toward: { x: number; z: number }, anisotropy: number): Installation {
  const [cx, cz] = project(at.lat, at.lon);
  const L = layout(spec.groups);
  const group = new Group();
  group.name = 'installation';
  group.position.set(cx, 0, cz);
  // +z of the installation faces the town
  const turn = Math.atan2(toward.x - cx, toward.z - cz);
  group.rotation.y = turn;
  group.updateMatrixWorld();

  // plinths, solid columns, sign posts: one mesh
  const solid: { g: BufferGeometry; color: string }[] = [];
  const glass: BufferGeometry[] = [];
  for (const gr of L.groups) {
    solid.push({ g: box(gr.x1 - gr.x0, PLINTH_H, L.bounds.z1 - L.bounds.z0, (gr.x0 + gr.x1) / 2, 0, 0), color: LOOK.plinth });
    for (const c of gr.cols) {
      const g = box(c.w, c.h, c.w, c.x, c.y0, 0);
      if (c.look === 'minus') glass.push(g);
      else solid.push({ g, color: LOOK[c.look] });
    }
    // the sign's post, at the back edge of the plinth
    const post = new CylinderGeometry(0.8, 0.8, gr.sign.y, 6).toNonIndexed();
    post.translate(gr.sign.x, gr.sign.y / 2, L.bounds.z0 + 2);
    solid.push({ g: post, color: LOOK.post });
  }
  for (const dx of [-BOARD_HALF * 0.55, BOARD_HALF * 0.55]) {
    const post = new CylinderGeometry(0.8, 0.8, L.board.y, 6).toNonIndexed();
    post.translate(L.board.x + dx, L.board.y / 2, 0);
    solid.push({ g: post, color: LOOK.post });
  }
  const solidMesh = new Mesh(merge(solid), new MeshLambertMaterial({ vertexColors: true }));
  group.add(solidMesh);
  // the Minus: glass, see-through, with dark edges so it reads as a volume
  if (glass.length) {
    const gm = merge(glass.map((g) => ({ g: g.clone(), color: '#ffffff' })));
    group.add(new Mesh(gm, new MeshLambertMaterial({ color: LOOK.minus, emissive: LOOK.minus, emissiveIntensity: 0.25, transparent: true, opacity: 0.5, depthWrite: false })));
    const edges = glass.map((g) => {
      const e = new EdgesGeometry(g);
      g.dispose();
      return e;
    });
    const ep: number[] = [];
    for (const e of edges) {
      const p = e.getAttribute('position');
      for (let i = 0; i < p.count; i++) ep.push(p.getX(i), p.getY(i), p.getZ(i));
      e.dispose();
    }
    const eg = new BufferGeometry();
    eg.setAttribute('position', new Float32BufferAttribute(ep, 3));
    group.add(new LineSegments(eg, new LineBasicMaterial({ color: LOOK.minus })));
  }

  // signs: the main one and one per group, on one canvas
  const signs: Sign[] = [
    {
      lines: [
        // two short lines each, so the sign stays narrow (BOARD_HALF)
        ...splitTwo(spec.title).map((text) => ({ text, font: DISPLAY, size: 26, color: INK })),
        ...splitTwo(spec.note).map((text) => ({ text, font: TEXT, size: 14, color: MUTED })),
      ],
    },
    ...spec.groups.map((g) => {
      const [scale, ...rest] = g.scale.split(' · ');
      return {
        lines: [
          ...splitTwo(g.title).map((text) => ({ text, font: DISPLAY, size: 21, color: INK })),
          ...[scale, ...rest].map((text) => ({ text, font: TEXT, size: 15, color: MUTED })),
        ],
      };
    }),
  ];
  const { canvas, rects } = drawSigns(signs);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = anisotropy;
  // opaque (the rounded corners cut by alphaTest), so the depth order with the light beams is right
  const signMat = new MeshBasicMaterial({ map: tex, alphaTest: 0.5 });
  const boards: Mesh[] = rects.map((r, i) => {
    const g = new PlaneGeometry(r.w, r.h);
    const uv = g.getAttribute('uv');
    for (let k = 0; k < uv.count; k++) uv.setXY(k, r.u0 + uv.getX(k) * (r.u1 - r.u0), 1 - (r.v0 + (1 - uv.getY(k)) * (r.v1 - r.v0)));
    const m = new Mesh(g, signMat);
    const at = i === 0 ? L.board : L.groups[i - 1].sign;
    // never wider than the room it has (the main sign: BOARD_HALF; a group's: its plinth and the gaps)
    const room = i === 0 ? 2 * BOARD_HALF : L.groups[i - 1].x1 - L.groups[i - 1].x0 + GROUP_GAP * 0.7;
    const k = Math.min(1, room / r.w);
    m.scale.setScalar(k);
    r.h *= k;
    // the board hangs from its post top: its lower edge at the post's top
    m.position.set(at.x, at.y + r.h / 2, i === 0 ? 0 : L.bounds.z0 + 2);
    group.add(m);
    return m;
  });

  // values at the columns: small labels of a fixed size on screen, but in the scene (sprites with depth test), so
  // beams, columns and buildings in front cover them; drawn once on a small canvas
  const items = L.groups.flatMap((gr) => gr.cols);
  const lab = drawLabels(items.map((c) => ({ name: c.name, text: c.text, ink: INK_OF[c.look] })));
  const labTex = new CanvasTexture(lab.canvas);
  labTex.colorSpace = SRGBColorSpace;
  labTex.generateMipmaps = false;
  labTex.minFilter = LinearFilter;
  // a stalk for a label moved up one row: one grey pixel, stretched
  const stalkMat = new SpriteMaterial({ color: '#52646a', sizeAttenuation: false, fog: false });
  const labels = items.map((c, i) => {
    const r = lab.rects[i];
    const t = labTex.clone();
    t.offset.set(r.u0, 1 - r.v1);
    t.repeat.set(r.u1 - r.u0, r.v1 - r.v0);
    const sprite = new Sprite(new SpriteMaterial({ map: t, alphaTest: 0.5, sizeAttenuation: false, fog: false }));
    const stalk = new Sprite(stalkMat);
    stalk.center.set(0.5, 0);
    // a little in front of the column's face, so the column does not cut into the label hanging inside it
    const local = new Vector3(c.x, c.labelY + 2, c.w / 2 + 3);
    for (const o of [sprite, stalk]) {
      o.position.copy(local);
      o.visible = false;
      group.add(o);
    }
    return { sprite, stalk, w: r.w, h: r.h, world: local.clone().applyMatrix4(group.matrixWorld), foot: new Vector3(c.x, c.y0, c.w / 2).applyMatrix4(group.matrixWorld) };
  });

  const v = new Vector3();
  /** what the installation shows on screen (signs, labels), with the distance: the marks of the beams keep clear */
  const covers: Cover[] = [];
  const mid = new Vector3((L.bounds.x0 + L.bounds.x1) / 2, L.top / 2, 0).applyMatrix4(group.matrixWorld);
  function update(camera: PerspectiveCamera, w: number, h: number) {
    const cam = camera.position;
    // distance to the middle of the row, in 3D: from high up the labels would only clutter the view
    const d = cam.distanceTo(mid);
    // the signs turn to the viewer around their post (and lean back a little when seen from above)
    for (const b of boards) {
      b.getWorldPosition(v);
      const yaw = Math.atan2(cam.x - v.x, cam.z - v.z) - turn;
      const lean = Math.min(0.6, Math.max(0, Math.atan2(cam.y - v.y, Math.hypot(cam.x - v.x, cam.z - v.z))));
      b.rotation.set(-lean, yaw, 0, 'YXZ');
    }
    // labels near by only, with room between them: on top of the column, else hanging inside its top end, else one
    // row higher with a stalk, else not now
    const near = d < LABELS_UNTIL;
    const placed: { l: number; r: number; t: number; b: number }[] = [];
    covers.length = 0;
    // the signs come first: a label never covers one
    for (const b of boards) {
        b.updateMatrixWorld();
        const box = { l: Infinity, r: -Infinity, t: Infinity, b: -Infinity };
        const { width: bw, height: bh } = (b.geometry as PlaneGeometry).parameters;
        let behind = false;
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          v.set((sx * bw) / 2, (sy * bh) / 2, 0).applyMatrix4(b.matrixWorld).project(camera);
          if (v.z > 1) behind = true;
          const px = ((v.x + 1) / 2) * w;
          const py = ((1 - v.y) / 2) * h;
          box.l = Math.min(box.l, px);
          box.r = Math.max(box.r, px);
          box.t = Math.min(box.t, py);
          box.b = Math.max(box.b, py);
        }
        if (behind) continue;
        placed.push(box);
        b.getWorldPosition(v);
        covers.push({ ...box, d: Math.hypot(v.x - cam.x, v.z - cam.z) });
      }
    // sprite scale for a size in screen pixels (sizeAttenuation off: the scale is a share of the view)
    const P = camera.projectionMatrix.elements;
    for (const l of labels) {
      let k = -1;
      let s: { x: number; y: number } | null = null;
      const bw = l.w;
      const bh = l.h;
      const shift = [0, -(bh + 6), bh + 8];
      if (near) {
        v.copy(l.world).project(camera);
        if (v.z < 1 && v.z > -1) s = { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h };
        if (s) {
          // where the column stands on screen: room inside it for the label?
          v.copy(l.foot).project(camera);
          const footY = ((1 - v.y) / 2) * h;
          for (const n of [0, 1, 2]) {
            if (n === 1 && footY - s.y < bh + 16) continue;
            const y = s.y - shift[n];
            const r = { l: s.x - bw / 2 - 2, r: s.x + bw / 2 + 2, t: y - bh, b: y };
            if (!placed.some((p) => r.l < p.r && r.r > p.l && r.t < p.b && r.b > p.t)) {
              placed.push(r);
              if (n === 2) placed.push({ l: s.x - 1, r: s.x + 1, t: y, b: s.y });
              k = n;
              break;
            }
          }
        }
      }
      l.sprite.visible = k >= 0;
      l.stalk.visible = k === 2;
      if (k < 0) continue;
      const last = placed[placed.length - (k === 2 ? 2 : 1)];
      covers.push({ ...last, d: Math.hypot(l.world.x - cam.x, l.world.z - cam.z) });
      l.sprite.scale.set((bw * 2) / (P[0] * w), (bh * 2) / (P[5] * h), 1);
      // along the line of sight towards the camera (same place on screen): the label is a flat card facing the
      // camera and taller in the scene than it looks, so its own column would cut into it
      const dist = cam.distanceTo(l.world);
      const tall = (bh * 2 * dist) / (P[5] * h);
      v.copy(cam).sub(l.world).setLength(Math.min(dist * 0.5, tall * 1.3 + 4)).add(l.world);
      group.worldToLocal(v);
      l.sprite.position.copy(v);
      l.stalk.position.copy(v);
      // the anchor is the column top; move the label by its own height (center.y in label heights)
      l.sprite.center.set(0.5, -shift[k] / bh);
      if (k === 2) l.stalk.scale.set(2 / (P[0] * w), ((bh + 8) * 2) / (P[5] * h), 1);
    }
  }

  // the soft floor: over each group its tallest part including the sign
  const inv = group.matrixWorld.clone().invert();
  const p = new Vector3();
  const heightAt = (x: number, z: number) => {
    p.set(x, 0, z).applyMatrix4(inv);
    if (p.z < L.bounds.z0 - 60 || p.z > L.bounds.z1 + 60) return 0;
    let top = 0;
    for (const [i, gr] of L.groups.entries()) if (p.x > gr.x0 - 60 && p.x < gr.x1 + 60) top = Math.max(top, gr.sign.y + rects[i + 1].h);
    if (Math.abs(p.x - L.board.x) < BOARD_HALF + 60) top = Math.max(top, L.board.y + rects[0].h);
    return top;
  };

  const centre = new Vector3((L.bounds.x0 + L.bounds.x1) / 2, 0, 0).applyMatrix4(group.matrixWorld);
  // looking along -z of the installation: heading h faces (sin h, -cos h)
  const view = { x: centre.x, z: centre.z, heading: -turn, half: (L.bounds.x1 - L.bounds.x0) / 2 };
  return { group, update, heightAt, view, covers };
}
