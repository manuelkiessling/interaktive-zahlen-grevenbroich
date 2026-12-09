/**
 * The light beams over the places with numbers, the signs anchored at flight height, and the 3D columns.
 * Each kind of place has its own colour AND its own shape: square beam and diamond (budget), round beam and ball
 * (people), hexagonal beam and ring (on the move), a thin calm light without any marker (Stolpersteine).
 * Signs are HTML (sharp text, minimum size, readable at any distance), placed over the canvas every frame.
 */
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

const beamGeo = (seg: number) => {
  const g = new CylinderGeometry(1, 1, 1, seg, 1, true);
  g.translate(0, 0.5, 0);
  return g;
};
const BEAM_GEO: Record<Category, BufferGeometry> = { haushalt: beamGeo(4), menschen: beamGeo(20), verkehr: beamGeo(6), erinnerung: beamGeo(12) };
const BEAM_COLOR: Record<Category, string> = { ...Object.fromEntries(Object.entries(CATEGORIES).map(([k, v]) => [k, v.color])), erinnerung: '#fff6dc' } as Record<Category, string>;

const beamMat = (color: string, base: number) =>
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
  marker: Mesh | null;
  bars: { mesh: Mesh; h: number; label: HTMLElement; pos: Vector3; lx: number }[];
  chart: Group | null;
  grow: number;
  anchor: Vector3;
  el: HTMLElement;
  shown: boolean;
  size: { w: number; h: number } | null;
};

export type Marks = {
  update: (camera: Camera, plane: { x: number; y: number; z: number }, ahead: { x: number; z: number }, dt: number, w: number, h: number, top: number) => void;
  marks: Mark[];
};

const el = (tag: string, cls: string, text?: string) => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

export function createMarks(landmarks: Landmark[], scene: Scene, layer: HTMLElement, open: (l: Landmark) => void, reduced: () => boolean): Marks {
  const group = new Group();
  scene.add(group);
  const mats = new Map<string, ShaderMaterial>();
  const markerMats = new Map<Category, MeshBasicMaterial>();
  const barMats = new Map<Category, MeshLambertMaterial>();
  const barGeo = new BoxGeometry(1, 1, 1);
  barGeo.translate(0, 0.5, 0);

  const marks: Mark[] = landmarks.map((l) => {
    const key = `${l.category}${l.quiet ? 'q' : l.small ? 's' : ''}`;
    if (!mats.has(key)) mats.set(key, beamMat(BEAM_COLOR[l.category], l.quiet ? 0.5 : l.small ? 0.42 : 0.55));
    const beam = new Mesh(BEAM_GEO[l.category], mats.get(key)!);
    beam.position.set(l.x, 0, l.z);
    beam.renderOrder = 5;
    beam.frustumCulled = false;
    group.add(beam);

    // columns
    const bars: Mark['bars'] = [];
    let chart: Group | null = null;
    if (l.chart) {
      const c = new Color(BEAM_COLOR[l.category]);
      if (!barMats.has(l.category)) barMats.set(l.category, new MeshLambertMaterial({ color: c, emissive: c.clone().multiplyScalar(0.3) }));
      chart = new Group();
      chart.position.set(l.x, 0, l.z);
      group.add(chart);
      const n = l.chart.bars.length;
      const single = n === 1;
      const w = single ? 80 : n > 6 ? 22 : 34;
      const gap = w * 1.6;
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
        bars.push({ mesh: m, h, label, pos: new Vector3(), lx });
      });
    }
    const anchor = new Vector3(l.x, l.quiet ? 40 : SIGN_Y, l.z);

    let marker: Mesh | null = null;
    const mg = markerGeo[l.category];
    if (mg && !l.quiet) {
      if (!markerMats.has(l.category)) markerMats.set(l.category, new MeshBasicMaterial({ color: BEAM_COLOR[l.category], fog: false }));
      marker = new Mesh(mg, markerMats.get(l.category)!);
      marker.position.copy(anchor).y -= 0;
      group.add(marker);
    }

    // the sign
    const sign = <HTMLButtonElement>el('button', `sign cat-${l.category}${l.quiet ? ' quiet' : ''}${l.small ? ' small' : ''}`);
    sign.type = 'button';
    sign.tabIndex = -1; // the list of places is the keyboard way in; signs follow the plane and would jump around
    const head = el('span', 'sign-head');
    const icon = el('span', 'icon');
    icon.innerHTML = ICON[l.category];
    icon.style.color = CATEGORIES[l.category].color;
    const tt = el('span', 'tt');
    tt.append(el('strong', '', l.title), el('span', 'short', l.short));
    head.append(icon, tt);
    sign.append(head);
    if (!l.quiet) {
      const more = el('span', 'more');
      for (const line of l.lines.slice(0, 3)) more.append(el('span', 'line', line));
      if (l.draft) more.append(el('span', 'draft', 'Entwurf, vom Rat noch nicht beschlossen'));
      more.append(el('span', 'tap', `${matchMedia('(pointer: coarse)').matches ? 'Antippen' : 'Anklicken'}: Quellen und mehr`));
      sign.append(more);
    }
    sign.addEventListener('click', () => open(l));
    sign.hidden = true;
    layer.append(sign);
    return { l, beam, marker, bars, chart, grow: 0, anchor, el: sign, shown: false, size: null };
  });

  const v = new Vector3();
  const toScreen = (p: Vector3, camera: Camera, w: number, h: number) => {
    v.copy(p).project(camera);
    if (v.z > 1 || v.z < -1) return null;
    return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h };
  };

  let spin = 0;
  function update(camera: Camera, plane: { x: number; y: number; z: number }, ahead: { x: number; z: number }, dt: number, w: number, h: number, top: number) {
    const cam = camera.position;
    spin += dt * 0.6;
    const ranked = marks
      .map((m) => ({ m, d: Math.hypot(m.l.x - cam.x, m.l.z - cam.z), dp: Math.hypot(m.l.x - plane.x, m.l.z - plane.z) }))
      .sort((a, b) => a.d - b.d);
    let signs = 0;
    let quiet = 0;
    const visible: { m: Mark; d: number; dp: number; x: number; y: number }[] = [];
    for (const { m, d, dp } of ranked) {
      // beams stay at least a few pixels wide however far away
      const r = Math.max(m.l.quiet ? 1.5 : m.l.small ? 4 : 7, d * (m.l.quiet ? 0.0015 : 0.0028));
      m.beam.scale.set(r, m.l.quiet ? 140 : BEAM_H, r);
      m.beam.visible = !m.l.quiet || d < 1800;
      if (m.marker) {
        const s = Math.max(9, d * 0.012) * (m.l.small ? 0.7 : 1);
        m.marker.scale.setScalar(s);
        m.marker.position.y = m.anchor.y - s * 1.8;
        if (!reduced()) m.marker.rotation.y = spin;
      }
      // columns rise as the plane comes close
      const want = dp < 2600 ? 1 : 0.03;
      m.grow = reduced() ? want : m.grow + (want - m.grow) * (1 - Math.exp(-dt * 1.4));
      if (m.chart && d < 5000) m.chart.rotation.y = Math.atan2(-(m.l.x - cam.x), -(m.l.z - cam.z));
      for (const b of m.bars) b.mesh.scale.y = Math.max(0.5, b.h * m.grow);
      // signs: the nearest ones, the quiet lights only close by
      const limit = m.l.quiet ? 650 : m.l.small ? 3000 : 9000;
      const room = m.l.quiet ? quiet < 4 : signs < 10;
      const sp = d < limit && room ? toScreen(m.anchor, camera, w, h) : null;
      const on = !!sp && sp.x > -150 && sp.x < w + 150 && sp.y > -80 && sp.y < h + 200;
      if (on) {
        if (m.l.quiet) quiet++;
        else signs++;
        visible.push({ m, d, dp, x: sp!.x, y: sp!.y });
      }
    }

    // only the place on screen that the plane is closest to opens its sign fully
    // (measured from a point ahead of the plane, so it is the place the plane is heading to)
    let focus: Mark | null = null;
    let fd = 1300;
    for (const v of visible) {
      const da = Math.hypot(v.m.l.x - ahead.x, v.m.l.z - ahead.z);
      if (!v.m.l.quiet && da < fd && v.x > w * 0.12 && v.x < w * 0.88) (fd = da), (focus = v.m);
    }
    visible.sort((a, b) => (a.m === focus ? -1 : b.m === focus ? 1 : a.d - b.d));
    // the values on the columns, for the place in focus only
    for (const m of marks) {
      const show = m === focus && m.grow > 0.9 && Math.hypot(m.l.x - cam.x, m.l.z - cam.z) < 1600;
      let right = -Infinity;
      for (const b of m.bars) {
        let s = null;
        if (show) {
          const t = m.chart!.rotation.y;
          b.pos.set(m.l.x + Math.cos(t) * b.lx, b.h * m.grow + 4, m.l.z - Math.sin(t) * b.lx);
          s = toScreen(b.pos, camera, w, h);
          // labels that would overlap the previous one wait until the plane is closer
          if (s && s.x - 32 < right) s = null;
          if (s) right = s.x + 32;
        }
        if (b.label.hidden !== !s) b.label.hidden = !s;
        if (s) b.label.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px) translate(-50%, -100%)`;
      }
    }

    // place the signs nearest first; a sign that would cover one already placed moves up, or waits
    const placed: { l: number; r: number; t: number; b: number }[] = [];
    // keep the plane itself in view
    const ps = toScreen(new Vector3(plane.x, plane.y, plane.z), camera, w, h);
    if (ps) placed.push({ l: ps.x - 100, r: ps.x + 100, t: ps.y - 45, b: ps.y + 45 });
    const shownNow = new Set<Mark>();
    for (const v of visible) {
      const m = v.m;
      const near = m === focus;
      if (m.el.classList.contains('near') !== near) (m.el.classList.toggle('near', near), (m.size = null));
      if (m.l.quiet) {
        const dot = v.d > 280;
        if (m.el.classList.contains('dot') !== dot) (m.el.classList.toggle('dot', dot), (m.size = null));
      }
      if (m.el.hidden) (m.el.hidden = false), (m.size = null);
      if (!m.size) m.size = { w: m.el.offsetWidth, h: m.el.offsetHeight };
      const scale = near ? 1 : Math.max(0.8, 1 - v.d / 12000);
      const bw = m.size.w * scale;
      const bh = m.size.h * scale + 8;
      // the sign of the place in focus stands left of its beam when columns stand to the right
      const left = near && m.bars.length > 1;
      let x0 = left ? v.x - bw + 24 : v.x - bw / 2;
      // the open sign always fits on the screen; its stem still points at the beam
      if (near) x0 = Math.max(6, Math.min(w - bw - 6, x0));
      // keep clear of the top bar and the compass
      let y = near ? Math.max(v.y, top + bh) : v.y;
      let ok = false;
      for (let tries = 0; tries < 4; tries++) {
        const box = { l: x0, r: x0 + bw, t: y - bh, b: y };
        if (box.t < top) break;
        const hit = placed.find((p) => box.l < p.r && box.r > p.l && box.t < p.b && box.b > p.t);
        if (!hit) {
          placed.push(box);
          ok = true;
          break;
        }
        y = hit.t - 2;
      }
      if (!ok && !near) continue;
      shownNow.add(m);
      if (near) {
        m.el.style.transform = `translate(${x0.toFixed(1)}px, ${(y - m.size.h).toFixed(1)}px)`;
        m.el.style.setProperty('--stem', `${Math.max(14, Math.min(bw - 14, v.x - x0)).toFixed(1)}px`);
      } else m.el.style.transform = `translate(${v.x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%) scale(${scale.toFixed(3)})`;
      m.el.style.zIndex = String(near ? 20000 : 10000 - Math.round(v.d / 10));
    }
    for (const m of marks) {
      const on = shownNow.has(m);
      if (!on && !m.el.hidden) m.el.hidden = true;
      m.shown = on;
    }
  }
  return { update, marks };
}
