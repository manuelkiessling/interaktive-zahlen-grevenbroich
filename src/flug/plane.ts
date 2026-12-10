/**
 * The little plane: a high-wing toy aeroplane of simple shapes, cream with a coral wing, nose along -z.
 * Its own design, no real type and no cockpit.
 */
import { BoxGeometry, CylinderGeometry, Group, LatheGeometry, Mesh, MeshLambertMaterial, SphereGeometry, Vector2 } from 'three';

export function makePlane() {
  const body = new MeshLambertMaterial({ color: '#f6f0e4', flatShading: true });
  const accent = new MeshLambertMaterial({ color: '#e0644a', flatShading: true });
  const dark = new MeshLambertMaterial({ color: '#3b4a52', flatShading: true });
  const glass = new MeshLambertMaterial({ color: '#8fc3de', flatShading: true });

  const plane = new Group();
  /** shown only with the landing gear down */
  const wheels: Mesh[] = [];
  // fuselage: a lathe along y, turned to lie along z
  const prof = [[0, -4.6], [0.55, -4.4], [0.95, -3.6], [1.05, -1.5], [0.95, 0.5], [0.6, 2.6], [0.28, 4.2], [0, 4.4]].map(([r, y]) => new Vector2(r, y));
  const fus = new Mesh(new LatheGeometry(prof, 10), body);
  fus.rotation.x = Math.PI / 2; // lathe y → z (+y becomes +z, the tail)
  plane.add(fus);

  const wing = new Mesh(new BoxGeometry(12, 0.22, 1.7), accent);
  wing.position.set(0, 1.05, -1.2);
  plane.add(wing);
  for (const s of [-1, 1]) {
    const tip = new Mesh(new BoxGeometry(0.5, 0.24, 1.7), body);
    tip.position.set(s * 6.1, 1.05, -1.2);
    // wing strut: from under the wing (x ±2.6, y 0.94) inwards and down to the side of the fuselage (x ±0.75, y −0.6)
    const strut = new Mesh(new BoxGeometry(0.12, 2.41, 0.12), dark);
    strut.position.set(s * 1.675, 0.17, -1.1);
    strut.rotation.z = -s * 0.876;
    const wheel = new Mesh(new CylinderGeometry(0.35, 0.35, 0.25, 8), dark);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(s * 0.9, -1.15, -0.5);
    const leg = new Mesh(new BoxGeometry(0.1, 0.75, 0.1), dark);
    leg.position.set(s * 0.8, -0.8, -0.5);
    leg.rotation.z = s * 0.35;
    wheels.push(wheel, leg);
    plane.add(tip, strut, wheel, leg);
  }
  const canopy = new Mesh(new SphereGeometry(0.75, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), glass);
  canopy.scale.set(1, 0.7, 1.6);
  canopy.position.set(0, 0.75, -1.8);
  plane.add(canopy);

  const tailplane = new Mesh(new BoxGeometry(4.2, 0.14, 1.0), accent);
  tailplane.position.set(0, 0.2, 3.9);
  const fin = new Mesh(new BoxGeometry(0.14, 1.7, 1.2), accent);
  fin.position.set(0, 1.0, 3.9);
  fin.rotation.x = -0.25;
  plane.add(tailplane, fin);

  const spinner = new Mesh(new SphereGeometry(0.38, 8, 6), accent);
  spinner.position.set(0, 0, -4.65);
  const prop = new Group();
  prop.position.set(0, 0, -4.75);
  const blade = new Mesh(new BoxGeometry(0.22, 3.2, 0.08), dark);
  prop.add(blade);
  plane.add(spinner, prop);

  // a bit larger than life, so it reads well against the town from the chase camera
  plane.scale.setScalar(1.25);
  // and the nose wheel (its bottom level with the main wheels: the plane stands straight)
  const noseWheel = new Mesh(new CylinderGeometry(0.3, 0.3, 0.2, 8), dark);
  noseWheel.rotation.z = Math.PI / 2;
  noseWheel.position.set(0, -1.2, -3.3);
  const noseLeg = new Mesh(new BoxGeometry(0.1, 0.5, 0.1), dark);
  noseLeg.position.set(0, -0.9, -3.3);
  wheels.push(noseWheel, noseLeg);
  plane.add(noseWheel, noseLeg);
  for (const w of wheels) w.visible = false;
  return { plane, prop, wheels };
}
