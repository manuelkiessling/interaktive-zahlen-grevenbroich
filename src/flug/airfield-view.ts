/**
 * What the landing strips look like: a grey strip with the usual white markings on the field, and, while the gear is
 * down, a beam above the strip to find it and a row of frames along the glide path of the approach. Flying through
 * the frames brings the plane down to the strip; below them the corridor ends, and the plane is lifted again.
 * Also the figure for walking about after a landing.
 */
import { BoxGeometry, CanvasTexture, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, SphereGeometry, type Scene } from 'three';
import { APPROACH, designator, runwayEnds, type Runway, type RunwayEnd } from './airfield';

/** where the frames stand (m before the strip), and how far they reach above and to the side of the glide path */
export const GATES = [1500, 1200, 950, 720, 520, 340, 180];
const GATE_UP = 18;
const GATE_HALF = 32;
const CORAL = '#e0644a';

function stripMesh(rw: Runway) {
  const g = new Group();
  g.position.set(rw.x, 0, rw.z);
  g.rotation.y = -rw.heading;
  // drawn in the transparent pass after the aerial photograph, like the roads (world.ts)
  const flat = (w: number, l: number, color: string, order: number, opacity = 1) => {
    const m = new Mesh(new PlaneGeometry(w, l), new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.renderOrder = order;
    return m;
  };
  const strip = flat(rw.width, rw.length, '#6c7377', -8);
  strip.position.y = 0.2;
  g.add(strip);
  const paint = (w: number, l: number, along: number, side: number) => {
    const m = flat(w, l, '#f4f2ec', -7, 0.92);
    // local -z is the direction of the strip
    m.position.set(side, 0.25, -along);
    g.add(m);
  };
  const half = rw.length / 2;
  // centre line
  for (let a = -half + 60; a < half - 60; a += 36) paint(0.9, 20, a + 10, 0);
  for (const sign of [-1, 1]) {
    // threshold stripes at both ends
    for (let i = 0; i < 6; i++) paint(1.6, 26, sign * (half - 18), (i - 2.5) * 3.6 + Math.sign(i - 2.5) * 1.5);
    // edge lines
    paint(0.6, rw.length - 8, 0, sign * (rw.width / 2 - 1));
  }
  // the numbers of the two ends, readable for a plane coming in over them
  for (const end of runwayEnds(rw)) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 160;
    const x = c.getContext('2d')!;
    x.fillStyle = '#f4f2ec';
    x.font = '700 120px "Instrument Sans Variable", sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(designator(end.heading), 64, 86);
    const m = new Mesh(new PlaneGeometry(9, 12), new MeshBasicMaterial({ map: new CanvasTexture(c), transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.renderOrder = -7;
    const first = end.heading === rw.heading;
    // just past the threshold stripes, upright for the plane landing in that direction
    m.position.set(0, 0.25, first ? half - 52 : -(half - 52));
    if (!first) m.rotation.z = Math.PI;
    g.add(m);
  }
  return g;
}

function gateMesh(mat: MeshBasicMaterial) {
  const g = new Group();
  const h = APPROACH.below + GATE_UP;
  const bar = (w: number, hh: number, x: number, y: number) => {
    const m = new Mesh(new BoxGeometry(w, hh, 1.2), mat);
    m.position.set(x, y, 0);
    g.add(m);
  };
  // the frame from the floor of the corridor (glide path − below) to GATE_UP above the glide path
  bar(GATE_HALF * 2 + 1.6, 1.6, 0, -APPROACH.below);
  bar(GATE_HALF * 2 + 1.6, 1.6, 0, GATE_UP);
  bar(1.6, h, -GATE_HALF, (GATE_UP - APPROACH.below) / 2);
  bar(1.6, h, GATE_HALF, (GATE_UP - APPROACH.below) / 2);
  return g;
}

export function createAirfields(scene: Scene, runways: readonly Runway[]) {
  const group = new Group();
  group.name = 'airfields';
  for (const rw of runways) group.add(stripMesh(rw));
  scene.add(group);

  const gateMat = new MeshBasicMaterial({ color: CORAL, transparent: true, opacity: 0.88 });
  const gates = new Group();
  const frames = GATES.map(() => {
    const m = gateMesh(gateMat);
    gates.add(m);
    return m;
  });
  gates.visible = false;
  scene.add(gates);
  // a beam above each strip, to find it from afar while the gear is down
  const beamMat = new MeshBasicMaterial({ color: CORAL, transparent: true, opacity: 0.32, depthWrite: false });
  const beams = runways.map((rw) => {
    const b = new Mesh(new CylinderGeometry(3.5, 3.5, 420, 10, 1, true), beamMat);
    b.position.set(rw.x, 210, rw.z);
    b.visible = false;
    scene.add(b);
    return b;
  });

  let shown: RunwayEnd | null = null;
  /** frames along the approach to `end` (null hides them) */
  function show(end: RunwayEnd | null, beam: boolean) {
    for (const b of beams) b.visible = beam;
    gates.visible = !!end;
    if (!end || end === shown) return;
    shown = end;
    frames.forEach((f, i) => {
      const d = GATES[i];
      f.position.set(end.x - end.dx * d, APPROACH.glide(d), end.z - end.dz * d);
      f.rotation.y = -end.heading;
    });
  }
  return { show };
}

/** a person of simple shapes, about 1,8 m tall, facing -z */
export function makeFigure() {
  const g = new Group();
  const jacket = new MeshLambertMaterial({ color: '#2f7f86', flatShading: true });
  const trousers = new MeshLambertMaterial({ color: '#34404a', flatShading: true });
  const skin = new MeshLambertMaterial({ color: '#e4bd98', flatShading: true });
  const add = (m: Mesh, x: number, y: number, z = 0) => (m.position.set(x, y, z), g.add(m));
  for (const s of [-1, 1]) {
    add(new Mesh(new BoxGeometry(0.2, 0.86, 0.24), trousers), s * 0.12, 0.43);
    add(new Mesh(new BoxGeometry(0.14, 0.62, 0.16), jacket), s * 0.33, 1.12);
  }
  add(new Mesh(new BoxGeometry(0.48, 0.66, 0.28), jacket), 0, 1.19);
  add(new Mesh(new SphereGeometry(0.14, 10, 8), skin), 0, 1.66);
  add(new Mesh(new SphereGeometry(0.145, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), trousers), 0, 1.69);
  g.visible = false;
  return g;
}
