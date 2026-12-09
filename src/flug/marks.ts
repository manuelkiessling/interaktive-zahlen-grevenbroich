/**
 * The light beams over the places with numbers, the signs anchored at flight height, and the 3D columns.
 * Each kind of place has its own colour AND its own shape: square beam and diamond (budget), round beam and ball
 * (people), hexagonal beam and ring (on the move), a thin calm light without any marker (Stolpersteine).
 * The marks are small HTML pills (symbol, name, one figure), placed over the canvas every frame; they get paler with
 * distance and only a few show at a time. The details are in the docked card (main.ts), not in the scene.
 */
import type { Cover } from './installation';
import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  OctahedronGeometry,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type Camera,
  type Scene,
  type BufferGeometry,
} from 'three';
import { CATEGORIES, type Category, type Landmark } from './landmarks';
import { START_ALT } from './flight';

export const SIGN_Y = START_ALT + 25;
const BEAM_H = 1600;
/** 3D columns beside the beams; off: the numbers are in the docked card as a plain chart */
export const CHARTS_3D = false;

const beamGeo = (seg: number) => {
  const g = new CylinderGeometry(1, 1, 1, seg, 1, true);
  g.translate(0, 0.5, 0);
  return g;
};
const BEAM_GEO: Record<Category, BufferGeometry> = { haushalt: beamGeo(4), menschen: beamGeo(20), verkehr: beamGeo(6), erinnerung: beamGeo(12) };
const BEAM_COLOR: Record<Category, string> = { ...Object.fromEntries(Object.entries(CATEGORIES).map(([k, v]) => [k, v.color])), erinnerung: '#fff6dc' } as Record<Category, string>;

const beamMatOf = (color: string, base: number) =>
  new ShaderMaterial({
    uniforms: { color: { value: new Color(color) }, opacity: { value: base } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader:
      'uniform vec3 color; uniform float opacity; varying vec2 vUv; void main(){ float a = opacity * (0.25 + 0.75 * pow(1.0 - vUv.y, 1.6)); gl_FragColor = vec4(color, a); }',
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });

const markerGeo: Partial<Record<Category, BufferGeometry>> = {
  haushalt: new OctahedronGeometry(1, 0),
  menschen: new SphereGeometry(0.8, 16, 10),
  verkehr: new TorusGeometry(0.8, 0.28, 8, 6),
};

/** inline icons for the signs: shape and symbol differ per kind, not just the colour */
export const ICON: Record<Category, string> = {
  haushalt: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1 19 10 10 19 1 10Z" fill="currentColor"/><text x="10" y="14" text-anchor="middle" font-size="10" font-weight="700" fill="#fff">€</text></svg>',
  menschen: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" fill="currentColor"/><circle cx="10" cy="7.5" r="2.6" fill="#fff"/><path d="M5 15.5c.6-3 2.6-4.5 5-4.5s4.4 1.5 5 4.5Z" fill="#fff"/></svg>',
  verkehr: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1 18 5.5v9L10 19 2 14.5v-9Z" fill="currentColor"/><circle cx="10" cy="10" r="3.6" fill="none" stroke="#fff" stroke-width="2"/></svg>',
  erinnerung: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="3" width="14" height="14" rx="1.5" fill="currentColor"/><rect x="6" y="6" width="8" height="8" fill="none" stroke="#fff" stroke-width="1.2"/></svg>',
};

type Mark = {
  l: Landmark;
  beam: Mesh;
  beamMat: ShaderMaterial;
  beamBase: number;
  marker: Mesh | null;
  bars: { mesh: Mesh; h: number; label: HTMLElement; pos: Vector3; lx: number; extreme: boolean }[];
  chart: Group | null;
  grow: number;
  anchor: Vector3;
  el: HTMLElement;
  fig: HTMLElement | null;
  /** current and wanted opacity of the mark (fades, no jumps) */
  alpha: number;
  chosen: boolean;
  withFigure: boolean;
  size: { w: number; h: number } | null;
};

export type Marks = {
  update: (camera: Camera, plane: { x: number; y: number; z: number }, focus: Landmark | null, dt: number, w: number, h: number, top: number, covers?: readonly Cover[]) => void;
  marks: Mark[];
};

/** distances (m, from the camera) of the small marks at the beams */
export const MARK = { full: 600, fade: 3000, gone: 3500, figureIn: 900, figureOut: 1150, max: 5, quiet: 320, maxQuiet: 2 };

const el = (tag: string, cls: string, text?: string) => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

/** opacity of a mark by distance: full when near, paler further out, gone far away */
export function markAlpha(d: number) {
  if (d <= MARK.full) return 0.95;
  if (d <= MARK.fade) return 0.95 - ((d - MARK.full) / (MARK.fade - MARK.full)) * 0.55;
  if (d <= MARK.gone) return 0.4 * (1 - (d - MARK.fade) / (MARK.gone - MARK.fade));
  return 0;
}

export function createMarks(landmarks: Landmark[], scene: Scene, layer: HTMLElement, open: (l: Landmark) => void, reduced: () => boolean): Marks {
  const group = new Group();
  scene.add(group);
  const markerMats = new Map<Category, MeshBasicMaterial>();
  const barMats = new Map<Category, MeshLambertMaterial>();
  const barGeo = new BoxGeometry(1, 1, 1);
  barGeo.translate(0, 0.5, 0);

  const marks: Mark[] = landmarks.map((l) => {
    const beamBase = l.quiet ? 0.45 : l.small ? 0.4 : 0.52;
    const beamMat = beamMatOf(BEAM_COLOR[l.category], beamBase);
    const beam = new Mesh(BEAM_GEO[l.category], beamMat);
    beam.position.set(l.x, 0, l.z);
    beam.renderOrder = 5;
    beam.frustumCulled = false;
    group.add(beam);

    // columns
    const bars: Mark['bars'] = [];
    let chart: Group | null = null;
    if (l.chart && CHARTS_3D) {
      const c = new Color(BEAM_COLOR[l.category]);
      if (!barMats.has(l.category)) barMats.set(l.category, new MeshLambertMaterial({ color: c, emissive: c.clone().multiplyScalar(0.3) }));
      chart = new Group();
      chart.position.set(l.x, 0, l.z);
      group.add(chart);
      const n = l.chart.bars.length;
      const single = n === 1;
      const w = single ? 80 : n > 6 ? 22 : 34;
      const gap = w * 1.6;
      const values = l.chart.bars.map((b) => b.value);
      const hi = Math.max(...values);
      const lo = Math.min(...values);
      l.chart.bars.forEach((b, i) => {
        const h = Math.max(1.5, b.value * l.chart!.scale);
        const m = new Mesh(barGeo, barMats.get(l.category)!);
        // a row beside the beam, turned towards the camera (a single column stands right under the beam)
        const lx = single ? 0 : 45 + w / 2 + i * gap;
        m.position.set(lx, 0, 0);
        m.scale.set(w, h, w);
        chart!.add(m);
        const label = el('div', 'barlabel');
        label.append(el('b', '', b.text), el('span', '', b.label));
        label.hidden = true;
        layer.append(label);
        bars.push({ mesh: m, h, label, pos: new Vector3(), lx, extreme: single || b.value === hi || b.value === lo || i === n - 1 });
      });
    }
    const anchor = new Vector3(l.x, l.quiet ? 40 : SIGN_Y, l.z);

    let marker: Mesh | null = null;
    const mg = markerGeo[l.category];
    if (mg && !l.quiet) {
      if (!markerMats.has(l.category)) markerMats.set(l.category, new MeshBasicMaterial({ color: BEAM_COLOR[l.category], fog: false }));
      marker = new Mesh(mg, markerMats.get(l.category)!);
      marker.position.copy(anchor);
      group.add(marker);
    }

    // the small mark at the beam: symbol, name, one figure
    const sign = <HTMLButtonElement>el('button', `sign cat-${l.category}${l.quiet ? ' quiet' : ''}`);
    sign.type = 'button';
    sign.tabIndex = -1; // the list of places is the keyboard way in; marks follow the plane and would jump around
    const icon = el('span', 'icon');
    icon.innerHTML = ICON[l.category];
    icon.style.color = CATEGORIES[l.category].color;
    sign.append(icon, el('span', 'st', l.title));
    let fig: HTMLElement | null = null;
    if (l.figure) {
      fig = el('span', 'sf', ` · ${l.figure}${l.draft ? ' (Entwurf)' : ''}`);
      sign.append(fig);
    }
    sign.addEventListener('click', () => open(l));
    sign.hidden = true;
    sign.style.opacity = '0';
    layer.append(sign);
    return { l, beam, beamMat, beamBase, marker, bars, chart, grow: 0, anchor, el: sign, fig, alpha: 0, chosen: false, withFigure: true, size: null };
  });

  const v = new Vector3();
  const toScreen = (p: Vector3, camera: Camera, w: number, h: number) => {
    v.copy(p).project(camera);
    if (v.z > 1 || v.z < -1) return null;
    return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h };
  };
  const planeV = new Vector3();

  let spin = 0;
  function update(camera: Camera, plane: { x: number; y: number; z: number }, focus: Landmark | null, dt: number, w: number, h: number, top: number, covers: readonly Cover[] = []) {
    const cam = camera.position;
    spin += dt * 0.6;
    const fadeK = 1 - Math.exp(-dt * 5);
    const rows = marks.map((m) => ({ m, d: Math.hypot(m.l.x - cam.x, m.l.z - cam.z), dp: Math.hypot(m.l.x - plane.x, m.l.z - plane.z), s: null as null | { x: number; y: number } }));

    for (const r of rows) {
      const { m, d, dp } = r;
      // beams: at least a few pixels wide however far away, but paler with distance
      const rad = Math.max(m.l.quiet ? 1.5 : m.l.small ? 3.5 : 6, d * (m.l.quiet ? 0.0012 : 0.0019));
      m.beam.scale.set(rad, m.l.quiet ? 140 : BEAM_H, rad);
      m.beam.visible = !m.l.quiet || d < 1500;
      const fade = d < 1500 ? 1 : Math.max(0.28, 1 - (d - 1500) / 8000);
      m.beamMat.uniforms.opacity.value = m.beamBase * fade * (m.l.quiet ? Math.max(0, 1 - d / 1500) : 1);
      if (m.marker) {
        const sc = Math.max(6, d * 0.0075) * (m.l.small ? 0.7 : 1);
        m.marker.scale.setScalar(sc);
        m.marker.position.y = m.anchor.y - sc * 1.6;
        if (!reduced()) m.marker.rotation.y = spin;
      }
      // columns rise as the plane comes close
      const want = dp < 2600 ? 1 : 0.03;
      m.grow = reduced() ? want : m.grow + (want - m.grow) * (1 - Math.exp(-dt * 1.4));
      if (m.chart && d < 5000) m.chart.rotation.y = Math.atan2(-(m.l.x - cam.x), -(m.l.z - cam.z));
      for (const b of m.bars) b.mesh.scale.y = Math.max(0.5, b.h * m.grow);
      r.s = d < (m.l.quiet ? MARK.quiet : MARK.gone) ? toScreen(m.anchor, camera, w, h) : null;
      if (r.s && (r.s.x < -100 || r.s.x > w + 100 || r.s.y < top - 20 || r.s.y > h + 50)) r.s = null;
    }

    // only a few marks at a time: the focus place, then the nearest; marks already shown win close calls
    const order = rows.filter((r) => r.s).sort((a, b) => (a.m.l === focus ? -1 : b.m.l === focus ? 1 : a.d * (a.m.chosen ? 0.8 : 1) - b.d * (b.m.chosen ? 0.8 : 1)));
    const placed: { l: number; r: number; t: number; b: number }[] = [];
    // keep the plane itself in view
    planeV.set(plane.x, plane.y, plane.z);
    const ps = toScreen(planeV, camera, w, h);
    if (ps) placed.push({ l: ps.x - 90, r: ps.x + 90, t: ps.y - 40, b: ps.y + 40 });
    let n = 0;
    let q = 0;
    const chosen = new Set<Mark>();
    for (const r of order) {
      const m = r.m;
      if (m.l.quiet ? q >= MARK.maxQuiet : n >= MARK.max) continue;
      // the figure shows near by (with a margin against flicker) and for the focus place
      const wantFig = m.l === focus || r.d < (m.withFigure ? MARK.figureOut : MARK.figureIn);
      if (m.fig && wantFig !== m.withFigure) (m.fig.hidden = !wantFig), (m.size = null);
      m.withFigure = wantFig;
      if (m.el.hidden) (m.el.hidden = false), (m.size = null);
      if (!m.size) m.size = { w: m.el.offsetWidth, h: m.el.offsetHeight };
      const scale = r.d <= MARK.full || m.l === focus ? 1 : Math.max(0.82, 1 - ((r.d - MARK.full) / (MARK.fade - MARK.full)) * 0.18);
      const bw = m.size.w * scale;
      const bh = m.size.h * scale + 6;
      let y = r.s!.y;
      let ok = false;
      // things in the scene nearer than the beam (signs of the installation) stay readable: the mark moves above them
      const front = covers.filter((c) => c.d < r.d);
      for (let tries = 0; tries < 4; tries++) {
        const box = { l: r.s!.x - bw / 2, r: r.s!.x + bw / 2, t: y - bh, b: y };
        if (box.t < top) break;
        const hit = placed.find((p) => box.l < p.r && box.r > p.l && box.t < p.b && box.b > p.t) ?? front.find((p) => box.l < p.r && box.r > p.l && box.t < p.b && box.b > p.t);
        if (!hit) {
          placed.push(box);
          ok = true;
          break;
        }
        y = hit.t - 2;
      }
      if (!ok) continue;
      chosen.add(m);
      if (m.l.quiet) q++;
      else n++;
      m.el.style.transform = `translate(${r.s!.x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%) scale(${scale.toFixed(3)})`;
      m.el.style.zIndex = String(m.l === focus ? 20000 : 10000 - Math.round(r.d / 10));
    }
    for (const r of rows) {
      const m = r.m;
      m.chosen = chosen.has(m);
      const target = m.chosen ? (m.l === focus ? 0.95 : m.l.quiet ? 0.75 : markAlpha(r.d)) : 0;
      m.alpha += (target - m.alpha) * fadeK;
      if (!m.chosen && m.alpha < 0.03) {
        if (!m.el.hidden) m.el.hidden = true;
        m.alpha = 0;
      }
      if (!m.el.hidden) m.el.style.opacity = m.alpha.toFixed(3);
      m.el.style.pointerEvents = m.alpha > 0.3 ? 'auto' : 'none';
    }

    // values on the columns: only for the focus place, only the extremes (and the latest year), all of them close up
    for (const r of rows) {
      const m = r.m;
      const show = m.l === focus && m.grow > 0.9 && r.d < 1600;
      let right = -Infinity;
      for (const b of m.bars) {
        let s = null;
        if (show && (b.extreme || r.d < 450)) {
          const t = m.chart!.rotation.y;
          b.pos.set(m.l.x + Math.cos(t) * b.lx, b.h * m.grow + 4, m.l.z - Math.sin(t) * b.lx);
          s = toScreen(b.pos, camera, w, h);
          // labels that would overlap the previous one wait until the plane is closer
          if (s && s.x - 30 < right) s = null;
          if (s) right = s.x + 30;
        }
        if (b.label.hidden !== !s) b.label.hidden = !s;
        if (s) b.label.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px) translate(-50%, -100%)`;
      }
    }
  }
  return { update, marks };
}
