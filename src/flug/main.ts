/**
 * "Grevenbroich von oben": a small flight over a 3D model of the town. Light beams mark places with numbers; signs at
 * flight height show them, some as 3D columns. Everything is bundled: no request leaves the page at run time.
 */
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/instrument-sans';
import './flug.css';
import { Color, DirectionalLight, Fog, HemisphereLight, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { CATEGORIES, LANDMARKS, DRAFT_NOTE, OSM_SRC, EUR_SCALE, PEOPLE_SCALE, type Category, type Landmark } from './landmarks';
import { SPEEDS, angleDiff, headingTo, jumpTo, newFlight, setGear, step, forward } from './flight';
import { createControls } from './controls';
import { makePlane } from './plane';
import { createMarks, ICON } from './marks';
import { SKY, buildWorld, skyDome } from './world';
import { decodeCity, fromBase64 } from './city-format';
import { project, type XZ } from './geo';
import stadtteile from '../generated/stadtteile.json';
import stats from './generated/city-stats.json';
import osmMeta from '../../data/flug/osm-meta.json';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');
const reduced = () => reducedQuery.matches;
const int = (n: number) => new Intl.NumberFormat('de-DE').format(n);
const km = (m: number) => (m < 950 ? `${Math.round(m / 10) * 10} m` : `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(m / 1000)} km`);

/** builds DOM without innerHTML for text that comes from data */
function h(tag: string, attrs: Record<string, string> | null, ...kids: (Node | string | null | false)[]) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) if (v !== '') e.setAttribute(k, v);
  for (const k of kids) if (k) e.append(k);
  return e;
}

// ------------------------------------------------------------------ panels

const panels = { detail: $('panel-detail'), list: $('panel-list'), help: $('panel-help') };
let lastFocus: HTMLElement | null = null;
function openPanel(p: HTMLElement) {
  for (const q of Object.values(panels)) if (q !== p) q.hidden = true;
  if (p.hidden) lastFocus = document.activeElement as HTMLElement;
  p.hidden = false;
  (p.querySelector('h2') as HTMLElement | null)?.focus();
}
function closePanels() {
  const was = Object.values(panels).some((p) => !p.hidden);
  for (const p of Object.values(panels)) p.hidden = true;
  if (was) lastFocus?.focus?.();
}
const paused = () => Object.values(panels).some((p) => !p.hidden);
for (const p of Object.values(panels)) p.querySelector('.close')!.addEventListener('click', closePanels);

/** the full content of a place: for the detail sheet and for the list */
function placeContent(l: Landmark, headingTag = 'h2', withFly = true) {
  const cat = CATEGORIES[l.category];
  const icon = h('span', { class: 'icon', style: `color:${cat.color}` });
  icon.innerHTML = ICON[l.category];
  const title = h(headingTag, { id: headingTag === 'h2' ? 'detail-title' : '', tabindex: '-1' }, icon, l.title);
  const box = h('div', { class: 'place' }, headingTag === 'h2' && h('p', { class: 'kicker' }, cat.label), title);
  for (const line of l.lines) box.append(h('p', null, line));
  if (l.draft) box.append(h('p', { class: 'draft' }, DRAFT_NOTE));
  if (l.detail?.length) {
    const d = h('div', { class: l.quiet ? 'inscriptions' : 'notes' });
    for (const t of l.detail) d.append(h('p', null, t));
    // notes on contradictions and open questions: folded, they are long
    box.append(l.quiet ? d : h('details', { class: 'notes-box' }, h('summary', null, 'Hinweise zu diesen Zahlen'), d));
  }
  if (l.chart && l.chart.bars.length > 1) {
    const unit = l.chart.unit === 'ct' ? 'Betrag' : l.chart.unit;
    const tb = h('tbody', null);
    for (const b of l.chart.bars) tb.append(h('tr', null, h('th', { scope: 'row' }, b.label), h('td', null, b.text)));
    box.append(h('table', { class: 'data' }, h('caption', null, l.chart.caption), h('thead', null, h('tr', null, h('th', { scope: 'col' }, ''), h('th', { scope: 'col' }, unit))), tb));
  }
  const src = h('ul', { class: 'sources' });
  for (const s of l.sources) src.append(h('li', null, h('a', { href: s.url }, s.label)));
  box.append(h('p', { class: 'where' }, h('strong', null, 'Ort: '), l.place), h('p', { class: 'src-h' }, 'Quellen'), src);
  if (withFly) {
    const b = h('button', { type: 'button', class: 'btn primary' }, 'Hinfliegen') as HTMLButtonElement;
    b.addEventListener('click', () => {
      flyTo(l);
      closePanels();
    });
    box.append(b);
  }
  return box;
}

function showDetail(l: Landmark) {
  const c = panels.detail.querySelector('.content')!;
  c.replaceChildren(placeContent(l, 'h2', false));
  openPanel(panels.detail);
}

function buildList() {
  const c = panels.list.querySelector('.content')!;
  const wrap = h('div', null, h('h2', { id: 'list-title', tabindex: '-1' }, 'Orte und Zahlen'), h('p', { class: 'lead' }, 'Alles, was die Lichtstrahlen zeigen, steht auch hier. „Hinfliegen“ setzt das Flugzeug vor den Ort.'));
  const order: Category[] = ['haushalt', 'menschen', 'verkehr', 'erinnerung'];
  for (const cat of order) {
    const items = LANDMARKS.filter((l) => l.category === cat);
    const icon = h('span', { class: 'icon', style: `color:${CATEGORIES[cat].color}` });
    icon.innerHTML = ICON[cat];
    const sec = h('section', { class: 'group' }, h('h3', null, icon, CATEGORIES[cat].label));
    if (cat === 'haushalt') sec.append(h('p', { class: 'draft' }, DRAFT_NOTE));
    if (cat === 'erinnerung') {
      const steine = items.reduce((a, l) => a + (l.detail?.length ?? 0), 0);
      sec.append(h('p', null, `Stolpersteine erinnern an Menschen, die in der NS-Zeit verfolgt und ermordet wurden. In Grevenbroich liegen ${int(steine)} Steine an ${int(items.length)} Orten. Über ihnen steht ein ruhiges Licht.`));
    }
    for (const l of items) {
      const d = h('details', { class: 'item' }, h('summary', null, h('span', { class: 'st' }, l.title), h('span', { class: 'ss' }, l.short)));
      d.append(placeContent(l, 'h4'));
      sec.append(d);
    }
    wrap.append(sec);
  }
  c.replaceChildren(wrap);
}

function buildHelp(webgl: boolean) {
  const c = panels.help.querySelector('.content')!;
  const tiltBtn = h('button', { type: 'button', class: 'btn', id: 'tilt' }, 'Mit Neigen steuern') as HTMLButtonElement;
  const tiltOut = h('p', { class: 'small', 'aria-live': 'polite' });
  c.replaceChildren(
    h(
      'div',
      null,
      h('h2', { id: 'help-title', tabindex: '-1' }, 'So fliegen Sie'),
      h('p', null, 'Das Flugzeug fliegt von selbst geradeaus und kann nicht abstürzen. Über dem Boden und an hohen Gebäuden zieht es sanft hoch, am Kartenrand dreht es um.'),
      h('h3', null, 'Am Handy'),
      h('p', null, 'Steuerknüppel unten links: zur Seite für Kurven, nach oben zum Steigen, nach unten zum Sinken. Unten rechts ändern Sie das Tempo.'),
      tiltBtn,
      tiltOut,
      h('h3', null, 'Mit Tastatur und Maus'),
      h(
        'ul',
        null,
        h('li', null, 'Pfeiltasten oder W A S D: steigen, kurven, sinken'),
        h('li', null, 'Plus und Minus (oder E und Q): schneller, langsamer'),
        h('li', null, 'N: Kurs auf den nächsten Lichtstrahl (Steuern beendet den Kurs)'),
        h('li', null, 'I: Angaben zum nächsten Ort, L: Liste aller Orte, C: Blick wechseln, Esc: schließen'),
        h('li', null, 'Maus: mit gedrückter Taste auf der Karte ziehen'),
      ),
      h('h3', null, 'Die Lichtstrahlen'),
      h(
        'ul',
        { class: 'legend' },
        ...(Object.keys(CATEGORIES) as Category[]).map((k) => {
          const i = h('span', { class: 'icon', style: `color:${CATEGORIES[k].color}` });
          i.innerHTML = ICON[k];
          const shape = { haushalt: 'eckiger Strahl, Raute', menschen: 'runder Strahl, Kugel', verkehr: 'sechseckiger Strahl, Ring', erinnerung: 'schmales, ruhiges Licht' }[k];
          return h('li', null, i, `${CATEGORIES[k].label}: ${shape}`);
        }),
      ),
      h('p', null, `Säulen wachsen, wenn Sie näher kommen. Ihre Höhe folgt den Zahlen: beim Haushalt ${int(EUR_SCALE * 1e8)} Meter je Million Euro, bei den Einwohnern ${int(PEOPLE_SCALE * 1000)} Meter je tausend Menschen.`),
      h('h3', null, 'Das Modell'),
      h(
        'p',
        null,
        `Gebäude, Straßen, Wasser, Wald und Felder stammen aus OpenStreetMap (Stand ${osmMeta.osmBase.slice(0, 10).split('-').reverse().join('.')}, ${int(stats.buildings)} Gebäude). Für die meisten Gebäude ist dort keine Höhe eingetragen (${int(stats.buildingsEstimatedHeight)} von ${int(stats.buildings)}); ihre Höhe ist nach Gebäudeart geschätzt. Das Gelände ist flach dargestellt. Die Karte ist vereinfacht.`,
      ),
      h('p', null, h('a', { href: OSM_SRC.url }, '© OpenStreetMap-Mitwirkende, Open Database License (ODbL)')),
      h('p', null, 'Die Seite lädt nichts nach, setzt keine Cookies und speichert nichts.'),
      !webgl && h('p', { class: 'draft' }, 'Dieser Browser kann die 3D-Ansicht nicht zeigen. Die Liste „Orte“ enthält alle Zahlen.'),
      h('p', null, h('a', { href: '../' }, 'Zur Startseite „Grevenbroich in Zahlen“')),
    ),
  );
  tiltBtn.addEventListener('click', async () => {
    if (!controls) return;
    if (controls.tilt.active()) {
      controls.tilt.disable();
      tiltBtn.textContent = 'Mit Neigen steuern';
      tiltOut.textContent = 'Neigen ist aus.';
      return;
    }
    const err = await controls.tilt.enable();
    tiltOut.textContent = err ?? 'Neigen ist an. Die Haltung beim Einschalten gilt als Geradeausflug.';
    if (!err) tiltBtn.textContent = 'Neigen ausschalten';
  });
}

$('btn-list').addEventListener('click', () => openPanel(panels.list));
$('btn-help').addEventListener('click', () => openPanel(panels.help));

// ------------------------------------------------------------------ 3D

let controls: ReturnType<typeof createControls> | null = null;
const flight = newFlight(0, 900, 0);
let flyTo = (l: Landmark) => {
  jumpTo(flight, l.x, l.z);
};

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

async function start() {
  buildList();
  const ok = webglAvailable();
  buildHelp(ok);
  if (!ok) {
    $('loading').textContent = 'Dieser Browser kann die 3D-Ansicht nicht zeigen. Unter „Orte“ stehen alle Zahlen.';
    return;
  }
  const canvas = $<HTMLCanvasElement>('view');
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const coarse = matchMedia('(pointer: coarse)').matches;
  let ratio = Math.min(devicePixelRatio, coarse ? 1.75 : 2);
  renderer.setPixelRatio(ratio);
  const scene = new Scene();
  scene.background = SKY.horizon.clone();
  scene.fog = new Fog(SKY.horizon.clone(), 1600, 8500);
  const camera = new PerspectiveCamera(60, 1, 2, 30000);

  scene.add(new HemisphereLight(new Color('#eef5fb'), new Color('#b8ab8a'), 1.6));
  const sun = new DirectionalLight(new Color('#fff3df'), 1.9);
  sun.position.set(-0.55, 1, 0.35);
  scene.add(sun);
  const sky = skyDome();
  scene.add(sky);

  // the city: decoding and meshing take a moment, so the module is loaded on its own
  const { default: b64 } = await import('./generated/city');
  await new Promise((r) => setTimeout(r, 0));
  const city = decodeCity(fromBase64(b64));
  const outlines: XZ[][] = stadtteile.map((s) => (s.geometry.coordinates[0] as number[][]).map(([lon, lat]) => project(lat, lon)));
  const world = buildWorld(city, outlines);
  scene.add(world.group);
  const b = world.bounds;
  const bounds = { cx: (b.minX + b.maxX) / 2, cz: (b.minZ + b.maxZ) / 2, radius: Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 2 + 1500 };

  const { plane, prop } = makePlane();
  scene.add(plane);

  const layer = $('signs');
  const marks = createMarks(LANDMARKS, scene, layer, showDetail, reduced);
  controls = createControls($('stick'), $('knob'), canvas);

  flyTo = (l: Landmark) => {
    jumpTo(flight, l.x, l.z);
    snapCamera = true;
  };

  // ---- HUD
  const speedOut = $('speed-out');
  const showSpeed = () => (speedOut.textContent = `${int(Math.round((SPEEDS[flight.gear] * 3.6) / 10) * 10)} km/h`);
  showSpeed();
  $('slower').addEventListener('click', () => (setGear(flight, flight.gear - 1), showSpeed()));
  $('faster').addEventListener('click', () => (setGear(flight, flight.gear + 1), showSpeed()));
  let wide = false;
  $('cam').addEventListener('click', () => (wide = !wide));

  const compass = $('compass');
  const ctext = compass.querySelector('.ctext')!;
  const arrow = compass.querySelector('.arrow') as HTMLElement;
  let next: Landmark | null = null;
  let course: Landmark | null = null;
  const setCourse = () => {
    if (!next) return;
    course = next;
    flight.target = { x: next.x, z: next.z };
    flight.assist = 'course';
  };
  compass.addEventListener('click', setCourse);
  compass.hidden = false;
  const hint = $('hint');
  let hintText = '';
  const say = (t: string) => {
    if (t !== hintText) hint.textContent = hintText = t;
  };

  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select')) return;
    const k = e.key.toLowerCase();
    if (k === 'escape') return closePanels();
    if (paused() && k !== 'l' && k !== 'h') return;
    if (k === 'l') openPanel(panels.list);
    else if (k === 'h' || k === '?') openPanel(panels.help);
    else if (k === 'c') wide = !wide;
    else if (k === 'n') setCourse();
    else if (k === 'i' && nearestAny) showDetail(nearestAny);
    else if (k === '+' || k === 'e' || k === '=') (setGear(flight, flight.gear + 1), showSpeed());
    else if (k === '-' || k === 'q') (setGear(flight, flight.gear - 1), showSpeed());
  });

  // ---- loop
  let snapCamera = true;
  const camPos = new Vector3();
  const look = new Vector3();
  let w = 0;
  let hgt = 0;
  let reserveTop = 0;
  const resize = () => {
    reserveTop = Math.max($('compass').getBoundingClientRect().bottom, document.querySelector('.bar')!.getBoundingClientRect().bottom) + 4;
    w = innerWidth;
    hgt = innerHeight;
    renderer.setSize(w, hgt, false);
    camera.aspect = w / hgt;
    camera.fov = w < hgt ? 70 : camera.aspect > 1.9 ? 50 : 58;
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();

  let nearestAny: Landmark | null = null;
  let last = performance.now();
  let slow = 0;
  let frames = 0;
  $('loading').hidden = true;
  document.body.classList.add('ready');

  function frame(now: number) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!paused()) step(flight, controls!.input(), dt, world.heightAt, bounds);

    plane.position.set(flight.x, flight.y, flight.z);
    plane.rotation.set(flight.pitch, -flight.heading, -flight.bank, 'YXZ');
    if (!reduced() && !paused()) prop.rotation.z += dt * 40;
    if (!reduced()) for (const r of world.rotors) r.rotation.z += dt * 0.9;

    // chase camera, behind and above; "Blick" moves it higher and further back
    const back = { x: -Math.sin(flight.heading), z: Math.cos(flight.heading) };
    const dist = wide ? 260 : 38 * Math.min(1, 1.7 / camera.aspect);
    const up = wide ? 140 : 11;
    camPos.set(flight.x + back.x * dist, flight.y + up - flight.pitch * dist * 0.5, flight.z + back.z * dist);
    const k = snapCamera ? 1 : 1 - Math.exp(-dt * 4);
    snapCamera = false;
    camera.position.lerp(camPos, k);
    const fw = forward(flight);
    look.set(flight.x + fw.x * 60, flight.y + fw.y * 60 + (wide ? -40 : 2), flight.z + fw.z * 60);
    camera.lookAt(look);
    if (!reduced()) camera.rotateZ(-flight.bank * 0.35);
    sky.position.set(camera.position.x, 0, camera.position.z);

    marks.update(camera, flight, { x: flight.x + Math.sin(flight.heading) * 400, z: flight.z - Math.cos(flight.heading) * 400 }, dt, w, hgt, reserveTop);

    // compass: the nearest beam not right below
    let best: Landmark | null = null;
    let bd = Infinity;
    nearestAny = null;
    let nd = Infinity;
    for (const l of LANDMARKS) {
      const d = Math.hypot(l.x - flight.x, l.z - flight.z);
      if (d < nd && (!l.quiet || d < 900)) (nd = d), (nearestAny = l);
      if (l.quiet) continue;
      if (d > 500 && d < bd) (bd = d), (best = l);
    }
    next = course && flight.assist === 'course' ? course : best;
    if (next) {
      const dn = Math.hypot(next.x - flight.x, next.z - flight.z);
      const rel = angleDiff(flight.heading, headingTo(flight.x, flight.z, next.x, next.z));
      arrow.style.transform = `rotate(${rel.toFixed(3)}rad)`;
      arrow.style.color = CATEGORIES[next.category].color;
      const t = `${flight.assist === 'course' ? 'Kurs auf ' : ''}${next.title} · ${km(dn)}`;
      if (ctext.textContent !== t) ctext.textContent = t;
      compass.setAttribute('aria-label', flight.assist === 'course' ? `Kurs gesetzt: ${next.title}, ${km(dn)}` : `Kurs setzen auf den nächsten Lichtstrahl: ${next.title}, ${km(dn)}`);
    }
    if (flight.assist === 'edge') say('Kartenrand: Das Flugzeug dreht um.');
    else if (flight.assist === 'course') say('Kurs gesetzt. Steuern beendet ihn.');
    else if (paused()) say('Pause');
    else say('');

    renderer.render(scene, camera);

    // if frames are slow for a while, draw fewer pixels
    frames++;
    if (dt > 0.045) slow++;
    if (frames === 120) {
      if (slow > 60 && ratio > 1) {
        ratio = Math.max(1, ratio - 0.5);
        renderer.setPixelRatio(ratio);
        resize();
      }
      frames = 0;
      slow = 0;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  // for the screenshot script and debugging
  (window as unknown as { __flug: unknown }).__flug = { flight, world: world.counts, plane, camera, flyTo: (id: string) => flyTo(LANDMARKS.find((l) => l.id === id)!), setWide: (v: boolean) => (wide = v) };
}

start();
