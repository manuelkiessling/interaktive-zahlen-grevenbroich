/**
 * Flying together (opt-in): the other planes in the sky. Nothing happens until enable() is called after the reader
 * chose "Mit anderen fliegen" on the start screen; only then a WebSocket opens, to exactly one address (the
 * server in server/, allowed by the page's Content-Security-Policy). Sent are the list numbers of the chosen name
 * and the own position about 8 times a second; nothing is stored, on either side.
 *
 * The others: the same plane in a colour of their own (a fixed palette, not the colours of the data), drawn larger
 * with distance so they stay visible (drawScale), with a small name tag that fades with
 * distance like the marks of the beams. All other planes together are three draw calls (instanced). No collisions.
 * When the connection breaks, a quiet note and new tries with growing pauses, only while it is switched on.
 *
 * Smooth movement of the others (Track): every position carries the clock of its sender at the moment it was
 * taken, and the others are shown a little late on that clock ("snapshot interpolation"), so neither the rhythm of
 * the server nor the ups and downs of the network shake them. Between two positions the plane follows a curve that
 * knows its direction and speed at both ends (cubic Hermite); when positions stop coming it flies on straight for
 * a moment (dead reckoning), and when they come again the difference fades out instead of jumping. The clock the
 * others are played on follows the network only slowly (a few per cent faster or slower at most).
 */
import { BufferGeometry, Color, Euler, Object3D, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, Quaternion, Vector3, type Camera, type Material, type Scene } from 'three';
import { makePlane } from './plane';
import { MARK, markAlpha } from './marks';
import { composeName, type NameChoice } from '../../server/src/names.ts';
import { LIMITS, encodeMove, parsePose, type Pose, type ServerMessage } from '../../server/src/protocol.ts';
import type { TrafficState } from '../../server/src/traffic.ts';
import type { TrafficView } from './traffic';

/** colours of the other planes (wings and tail): distinct from each other and from the colours of the data
 *  (palette checked with the dataviz validator) */
export const PLAYER_COLORS = ['#c2255c', '#1971c2', '#66a80f', '#7048e8', '#e64980', '#1098ad'];
/** how late the others are shown, on their own clock, so there is nearly always a position ahead to move to: two
 *  sending intervals and room for the server's rhythm and the network (ms) */
export const DELAY = 250;
/** how long a plane flies on by itself when no position ahead has come yet (ms) */
export const EXTRAPOLATE = 500;
/** how fast a correction fades out (ms, time constant) */
export const SETTLE = 250;
/** how much faster or slower the others' clock may run while it follows the network (share) */
export const SLEW = 0.05;
/** pauses before new tries after the connection broke (s) */
export const BACKOFF = [1, 2, 4, 8, 15, 30];

export type MpState = 'off' | 'connecting' | 'on' | 'retry' | 'full';
/** others: people flying along; bots: round flights of the server (they fly while few people do); real: aircraft
 *  of the real air traffic (null: not shown) and the state of their source */
export type MpStatus = { state: MpState; name: string | null; others: number; bots: number; real?: number | null; realState?: TrafficState };
/** the wing span of the plane (m, plane.ts: 12 m wing, scaled 1.25) and the fewest pixels it may span on screen */
export const SPAN = 15;
export const MIN_PX = 16;

/**
 * How much larger another plane is drawn at distance d (m): life size, until it would span fewer than MIN_PX
 * pixels on a screen h pixels high (vertical field of view fov, degrees); from there it keeps that size on screen
 * and does not shrink to a few pixels. At most 8 times (then far beyond the town).
 */
export function drawScale(d: number, h: number, fov: number, span = SPAN, minPx = MIN_PX, max = 8) {
  const focal = h / 2 / Math.tan(((fov / 2) * Math.PI) / 180);
  const lifeSizeUpTo = (span * focal) / minPx;
  return Math.min(max, Math.max(1, d / lifeSizeUpTo));
}

export type Sample = { t: number; pose: Pose };
type Remote = { id: number; name: string; bot: boolean; color: Color; track: Track; tag: HTMLElement; seen: number };

const lerpAngle = (a: number, b: number, k: number) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
};

const wrap = (d: number) => {
  d %= Math.PI * 2;
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d;
};

/** the velocity of a pose (m/s), the same way the own flight moves (flight.ts, forward) */
export const velocityOf = (p: Pose) => {
  const c = Math.cos(p[4]);
  return [Math.sin(p[3]) * c * p[6], Math.sin(p[4]) * p[6], -Math.cos(p[3]) * c * p[6]];
};

/** between two positions: a cubic Hermite curve with the velocities at both ends, so the plane neither slows down
 *  nor cuts corners at the positions; a straight line when the velocities do not fit the way between them (the
 *  floor lifted the plane, a long pause), and no line at all for a jump (a new start) */
function between(a: Sample, b: Sample, t: number): Pose {
  const p = a.pose;
  const q = b.pose;
  const k = (t - a.t) / Math.max(1, b.t - a.t);
  const s = (b.t - a.t) / 1000;
  const way = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
  const flown = ((p[6] + q[6]) / 2) * s;
  if (way > flown * 3 + 50) return k < 1 ? p : q;
  const angles = [lerpAngle(p[3], q[3], k), p[4] + (q[4] - p[4]) * k, p[5] + (q[5] - p[5]) * k, p[6] + (q[6] - p[6]) * k];
  if (s > 1 || Math.abs(way - flown) > flown * 0.5 + 5) return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k, ...angles] as Pose;
  const k2 = k * k;
  const k3 = k2 * k;
  const h00 = 2 * k3 - 3 * k2 + 1;
  const h10 = (k3 - 2 * k2 + k) * s;
  const h01 = -2 * k3 + 3 * k2;
  const h11 = (k3 - k2) * s;
  const va = velocityOf(p);
  const vb = velocityOf(q);
  return [0, 1, 2].map((i) => h00 * p[i] + h10 * va[i] + h01 * q[i] + h11 * vb[i]).concat(angles) as Pose;
}

/** where a remote plane is at time t (its sender's clock): on the curve between the two positions around t; after
 *  the last one straight on for a moment (EXTRAPOLATE), then it stays */
export function poseAt(samples: readonly Sample[], t: number): Pose | null {
  if (!samples.length) return null;
  if (t <= samples[0].t) return samples[0].pose;
  for (let i = 1; i < samples.length; i++) if (t <= samples[i].t) return between(samples[i - 1], samples[i], t);
  const last = samples[samples.length - 1].pose;
  const s = Math.min(t - samples[samples.length - 1].t, EXTRAPOLATE) / 1000;
  const v = velocityOf(last);
  return [last[0] + v[0] * s, last[1] + v[1] * s, last[2] + v[2] * s, last[3], last[4], last[5], last[6]];
}

/**
 * One other plane: its positions on its sender's clock, and where to show it now. The offset between that clock
 * and the own one is the arrival time minus the sender's time; its smallest value of the last seconds is the
 * fastest way through the network, and the others are played DELAY behind it. The clock they are played on follows
 * that offset only slowly (SLEW), and a change of the curve (a position ahead arrived after the plane had to fly on
 * by itself) fades out over SETTLE instead of jumping.
 */
export class Track {
  readonly samples: Sample[] = [];
  private offsets: number[] = [];
  private play: number | null = null;
  private shown: Pose | null = null;
  private lastT = 0;
  private lastNow = 0;
  private changed = false;
  private err = [0, 0, 0, 0];

  /** a position with its sender's time, arrived at `arrival` (own clock); old or repeated ones are left out */
  add(t: number, pose: Pose, arrival: number) {
    const last = this.samples[this.samples.length - 1];
    if (last && t <= last.t) return;
    this.samples.push({ t, pose });
    if (this.samples.length > 16) this.samples.shift();
    this.offsets.push(arrival - t);
    if (this.offsets.length > 40) this.offsets.shift();
    this.changed = true;
  }

  /** the pose to show at `now` (own clock), or null before the first position */
  at(now: number): Pose | null {
    if (!this.offsets.length) return null;
    const target = Math.min(...this.offsets);
    const dt = this.play === null ? 0 : Math.max(0, now - this.lastNow);
    this.play = this.play === null ? target : this.play + Math.max(-SLEW * dt, Math.min(SLEW * dt, target - this.play));
    const t = now - this.play - DELAY;
    const raw = poseAt(this.samples, t)!;
    if (this.shown && this.changed) {
      // what the curve says now about the moment shown last: the difference is the correction, and it fades
      const was = poseAt(this.samples, this.lastT)!;
      this.err = [this.shown[0] - was[0], this.shown[1] - was[1], this.shown[2] - was[2], wrap(this.shown[3] - was[3])];
    }
    this.changed = false;
    const f = Math.exp(-dt / SETTLE);
    this.err = this.err.map((e) => e * f);
    const out: Pose = [raw[0] + this.err[0], raw[1] + this.err[1], raw[2] + this.err[2], raw[3] + this.err[3], raw[4], raw[5], raw[6]];
    this.shown = out;
    this.lastT = t;
    this.lastNow = now;
    return out;
  }
}

/** the plane as three geometries: in plane space everything but the coloured parts and the propeller (with its own
 *  colours), and the coloured parts (wings, tail, spinner) that take the colour of each player; the propeller in
 *  its own space, with where it sits on the plane (propAt), so it can turn */
export function planeGeometries() {
  const { plane, prop } = makePlane();
  plane.updateMatrixWorld(true);
  const propAt = prop.matrixWorld.clone();
  const inProp = (o: Object3D) => {
    for (let x: Object3D | null = o; x; x = x.parent) if (x === prop) return true;
    return false;
  };
  const parts = { base: { pos: [] as number[], nor: [] as number[], col: [] as number[] }, accent: { pos: [] as number[], nor: [] as number[], col: [] as number[] }, prop: { pos: [] as number[], nor: [] as number[], col: [] as number[] } };
  const local = new Matrix4();
  const c = new Color();
  plane.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const mat = o.material as MeshLambertMaterial;
    const accent = mat.color.getHexString() === 'e0644a';
    const spins = inProp(o);
    const g = (o.geometry as BufferGeometry).toNonIndexed();
    // the propeller's parts relative to the propeller, everything else in plane space
    g.applyMatrix4(spins ? local.copy(propAt).invert().multiply(o.matrixWorld) : o.matrixWorld);
    g.computeVertexNormals();
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const to = spins ? parts.prop : accent ? parts.accent : parts.base;
    c.copy(mat.color);
    for (let i = 0; i < p.count; i++) {
      to.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      to.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      to.col.push(c.r, c.g, c.b);
    }
    g.dispose();
  });
  plane.traverse((o) => {
    if (o instanceof Mesh) {
      o.geometry.dispose();
      (o.material as Material).dispose();
    }
  });
  const build = (d: { pos: number[]; nor: number[]; col: number[] }) => {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(d.pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(d.nor, 3));
    g.setAttribute('color', new Float32BufferAttribute(d.col, 3));
    return g;
  };
  return { base: build(parts.base), accent: build(parts.accent), prop: build(parts.prop), propAt };
}

export type Multiplayer = ReturnType<typeof createMultiplayer>;

export function createMultiplayer(opts: { scene: Scene; layer: HTMLElement; url: string; onStatus: (s: MpStatus) => void; socket?: (url: string) => WebSocket; reduced?: () => boolean; traffic?: TrafficView }) {
  const cap = LIMITS.maxPlayers;
  const geo = planeGeometries();
  const base = new InstancedMesh(geo.base, new MeshLambertMaterial({ vertexColors: true, flatShading: true }), cap);
  const accent = new InstancedMesh(geo.accent, new MeshLambertMaterial({ color: '#ffffff', flatShading: true }), cap);
  const props = new InstancedMesh(geo.prop, new MeshLambertMaterial({ vertexColors: true, flatShading: true }), cap);
  for (const m of [base, accent, props]) {
    m.count = 0;
    // the instances are spread over the whole map: the bounding sphere of the plane alone would cull them
    m.frustumCulled = false;
    m.visible = false;
    opts.scene.add(m);
  }
  accent.setColorAt(0, new Color('#ffffff'));

  let ws: WebSocket | null = null;
  let choice: NameChoice | null = null;
  let me: number | null = null;
  let myName: string | null = null;
  let state: MpState = 'off';
  let tries = 0;
  let retryTimer = 0;
  let sendTimer = 0;
  let latest: Pose | null = null;
  /** when the latest own position was taken (own clock, ms): sent with it */
  let latestAt = 0;
  const remotes = new Map<number, Remote>();

  const counts = () => {
    let bots = 0;
    for (const r of remotes.values()) if (r.bot) bots++;
    const t = opts.traffic;
    return { others: remotes.size - bots, bots, real: t && t.seenAny() ? t.count() : null, realState: t?.state() ?? 0 };
  };
  const status = () => opts.onStatus({ state, name: myName, ...counts() });
  const set = (s: MpState) => {
    state = s;
    status();
  };
  const colorOf = (id: number) => new Color(PLAYER_COLORS[id % PLAYER_COLORS.length]);

  function addRemote(id: number, name: string, bot = false) {
    if (id === me || remotes.has(id)) return;
    const tag = document.createElement('div');
    // a round flight of the server: a ring instead of a dot, so it does not pass for a person
    tag.className = bot ? 'mp-tag bot' : 'mp-tag';
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = PLAYER_COLORS[id % PLAYER_COLORS.length];
    tag.append(dot, name);
    tag.hidden = true;
    opts.layer.append(tag);
    remotes.set(id, { id, name, bot, color: colorOf(id), track: new Track(), tag, seen: performance.now() });
  }
  function removeRemote(id: number) {
    const r = remotes.get(id);
    if (!r) return;
    r.tag.remove();
    remotes.delete(id);
  }
  function clearRemotes() {
    for (const id of [...remotes.keys()]) removeRemote(id);
    opts.traffic?.clear();
  }

  function onMessage(m: ServerMessage) {
    if (m.t === 'w') {
      me = m.id;
      myName = m.name;
      tries = 0;
      for (const [id, name, bot] of m.players) addRemote(id, name, bot === 1);
      set('on');
    } else if (m.t === 'j') {
      addRemote(m.id, m.name, m.bot === true);
      status();
    } else if (m.t === 'l') {
      removeRemote(m.id);
      status();
    } else if (m.t === 's') {
      const now = performance.now();
      for (const [id, t, ...pose] of m.p) {
        const r = remotes.get(id);
        if (!r) continue;
        r.track.add(t, pose as Pose, now);
        r.seen = now;
      }
    } else if (m.t === 'r') {
      if (!opts.traffic) return;
      const before = opts.traffic.count();
      const was = opts.traffic.state();
      opts.traffic.set(m.p, m.a, m.s, performance.now());
      if (opts.traffic.count() !== before || opts.traffic.state() !== was) status();
    } else if (m.t === 'full') set('full');
  }

  function connect() {
    if (!choice) return;
    clearTimeout(retryTimer);
    set(state === 'full' ? 'full' : tries ? 'retry' : 'connecting');
    const sock = (opts.socket ?? ((u: string) => new WebSocket(u)))(opts.url);
    ws = sock;
    sock.addEventListener('open', () => sock.send(JSON.stringify(opts.traffic ? { t: 'h', n: choice, r: 1 } : { t: 'h', n: choice })));
    sock.addEventListener('message', (e) => {
      try {
        onMessage(JSON.parse(String(e.data)) as ServerMessage);
      } catch {
        /* not ours: ignore */
      }
    });
    sock.addEventListener('close', () => {
      if (ws !== sock) return;
      ws = null;
      me = null;
      clearRemotes();
      if (!choice) return;
      // switched on: try again, with growing pauses (a full sky: a while longer)
      const wait = state === 'full' ? 30 : BACKOFF[Math.min(tries, BACKOFF.length - 1)];
      tries++;
      if (state !== 'full') set('retry');
      retryTimer = window.setTimeout(connect, wait * 1000 * (0.8 + Math.random() * 0.4));
    });
  }

  function enable(c: NameChoice) {
    if (!composeName(c)) return;
    disable();
    choice = c;
    myName = composeName(c);
    tries = 0;
    base.visible = accent.visible = props.visible = true;
    // the own position, a few times a second, while connected
    sendTimer = window.setInterval(() => {
      if (ws && ws.readyState === WebSocket.OPEN && me !== null && latest) ws.send(encodeMove(latest, latestAt));
    }, 1000 / LIMITS.sendHz);
    connect();
  }

  function disable() {
    choice = null;
    clearTimeout(retryTimer);
    clearInterval(sendTimer);
    const sock = ws;
    ws = null;
    sock?.close(1000);
    me = null;
    clearRemotes();
    base.count = accent.count = props.count = 0;
    base.visible = accent.visible = props.visible = false;
    myName = null;
    set('off');
  }

  const m4 = new Matrix4();
  const m5 = new Matrix4();
  const spin = new Matrix4();
  const q = new Quaternion();
  const e = new Euler();
  const pos = new Vector3();
  const size = new Vector3(1, 1, 1);
  const v = new Vector3();
  function update(camera: Camera, flight: { x: number; y: number; z: number; heading: number; pitch: number; bank: number; speed: number }, w: number, h: number) {
    if (!choice) return;
    // what goes out: only when it passes the server's own check (else the server would end the connection)
    latest = parsePose([flight.x, flight.y, flight.z, flight.heading, flight.pitch, flight.bank, flight.speed]);
    latestAt = performance.now();
    const now = latestAt;
    const reduced = opts.reduced?.() ?? false;
    const fov = (camera as Camera & { fov?: number }).fov ?? 60;
    let i = 0;
    for (const r of remotes.values()) {
      const p = now - r.seen < 3000 ? r.track.at(now) : null;
      if (!p || i >= cap) {
        r.tag.hidden = true;
        continue;
      }
      pos.set(p[0], p[1], p[2]);
      q.setFromEuler(e.set(p[4], -p[3], -p[5], 'YXZ'));
      const d = camera.position.distanceTo(pos);
      m4.compose(pos, q, size.setScalar(drawScale(d, h, fov)));
      base.setMatrixAt(i, m4);
      accent.setMatrixAt(i, m4);
      // the propeller turns like the own one (not with reduced motion), each at its own angle
      spin.makeRotationZ(reduced ? r.id : ((now / 1000) * 40 + r.id) % (Math.PI * 2));
      props.setMatrixAt(i, m5.copy(m4).multiply(geo.propAt).multiply(spin));
      accent.setColorAt(i, r.color);
      i++;
      // the name tag, above the plane, fading with distance like the marks
      const a = markAlpha(d);
      v.set(p[0], p[1] + 9 * size.x, p[2]).project(camera);
      const show = a > 0.02 && v.z < 1 && v.z > -1;
      if (r.tag.hidden === show) r.tag.hidden = !show;
      if (show) {
        const k = d <= MARK.full ? 1 : Math.max(0.8, 1 - ((d - MARK.full) / (MARK.fade - MARK.full)) * 0.2);
        r.tag.style.transform = `translate(${(((v.x + 1) / 2) * w).toFixed(1)}px, ${(((1 - v.y) / 2) * h).toFixed(1)}px) translate(-50%, -100%) scale(${k.toFixed(3)})`;
        r.tag.style.opacity = a.toFixed(2);
      }
    }
    opts.traffic?.update(camera, w, h, now);
    base.count = accent.count = props.count = i;
    base.instanceMatrix.needsUpdate = accent.instanceMatrix.needsUpdate = props.instanceMatrix.needsUpdate = true;
    if (accent.instanceColor) accent.instanceColor.needsUpdate = true;
  }

  return { enable, disable, update, active: () => choice !== null, status: (): MpStatus => ({ state, name: myName, ...counts() }) };
}
