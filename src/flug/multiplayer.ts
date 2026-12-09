/**
 * Flying together (opt-in): the other planes in the sky. Nothing happens until enable() is called after the reader
 * chose "Mit anderen fliegen" on the start screen; only then a WebSocket opens, to exactly one address (the
 * server in server/, allowed by the page's Content-Security-Policy). Sent are the list numbers of the chosen name
 * and the own position about 8 times a second; nothing is stored, on either side.
 *
 * The others: the same plane in a colour of their own (a fixed palette, not the colours of the data), moved
 * smoothly between the snapshots of the server (shown about 150 ms late), drawn larger with distance so they stay
 * visible (up to 6 times), with a small name tag that fades with
 * distance like the marks of the beams. All other planes together are two draw calls (instanced). No collisions.
 * When the connection breaks, a quiet note and new tries with growing pauses, only while it is switched on.
 */
import { BufferGeometry, Color, Euler, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, Quaternion, Vector3, type Camera, type Material, type Scene } from 'three';
import { makePlane } from './plane';
import { MARK, markAlpha } from './marks';
import { composeName, type NameChoice } from '../../server/src/names.ts';
import { LIMITS, encodePose, parsePose, type Pose, type ServerMessage } from '../../server/src/protocol.ts';

/** colours of the other planes (wings and tail): distinct from each other and from the colours of the data
 *  (palette checked with the dataviz validator) */
export const PLAYER_COLORS = ['#c2255c', '#1971c2', '#66a80f', '#7048e8', '#e64980', '#1098ad'];
/** how late the others are shown, so there are always two snapshots to move between (ms) */
export const DELAY = 150;
/** pauses before new tries after the connection broke (s) */
export const BACKOFF = [1, 2, 4, 8, 15, 30];

export type MpState = 'off' | 'connecting' | 'on' | 'retry' | 'full';
export type MpStatus = { state: MpState; name: string | null; others: number };
type Sample = { t: number; pose: Pose };
type Remote = { id: number; name: string; color: Color; samples: Sample[]; tag: HTMLElement; seen: number };

const lerpAngle = (a: number, b: number, k: number) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
};

/** where a remote plane is at time t (server clock): between the two samples around t, else the nearest one */
export function poseAt(samples: readonly Sample[], t: number): Pose | null {
  if (!samples.length) return null;
  if (t <= samples[0].t) return samples[0].pose;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1];
    const b = samples[i];
    if (t <= b.t) {
      const k = (t - a.t) / Math.max(1, b.t - a.t);
      const p = a.pose;
      const q = b.pose;
      return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k, lerpAngle(p[3], q[3], k), p[4] + (q[4] - p[4]) * k, p[5] + (q[5] - p[5]) * k, p[6] + (q[6] - p[6]) * k];
    }
  }
  return samples[samples.length - 1].pose;
}

/** the plane as two geometries in plane space: everything but the coloured parts (with its own colours), and
 *  the coloured parts (wings, tail, spinner) that take the colour of each player */
function planeGeometries() {
  const { plane } = makePlane();
  plane.updateMatrixWorld(true);
  const parts = { base: { pos: [] as number[], nor: [] as number[], col: [] as number[] }, accent: { pos: [] as number[], nor: [] as number[], col: [] as number[] } };
  const c = new Color();
  plane.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const mat = o.material as MeshLambertMaterial;
    const accent = mat.color.getHexString() === 'e0644a';
    const g = (o.geometry as BufferGeometry).toNonIndexed();
    g.applyMatrix4(o.matrixWorld);
    g.computeVertexNormals();
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const to = accent ? parts.accent : parts.base;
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
  return { base: build(parts.base), accent: build(parts.accent) };
}

export type Multiplayer = ReturnType<typeof createMultiplayer>;

export function createMultiplayer(opts: { scene: Scene; layer: HTMLElement; url: string; onStatus: (s: MpStatus) => void; socket?: (url: string) => WebSocket }) {
  const cap = LIMITS.maxPlayers;
  const geo = planeGeometries();
  const base = new InstancedMesh(geo.base, new MeshLambertMaterial({ vertexColors: true, flatShading: true }), cap);
  const accent = new InstancedMesh(geo.accent, new MeshLambertMaterial({ color: '#ffffff', flatShading: true }), cap);
  for (const m of [base, accent]) {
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
  let skew: number | null = null;
  let latest: Pose | null = null;
  const remotes = new Map<number, Remote>();

  const status = () => opts.onStatus({ state, name: myName, others: remotes.size });
  const set = (s: MpState) => {
    state = s;
    status();
  };
  const colorOf = (id: number) => new Color(PLAYER_COLORS[id % PLAYER_COLORS.length]);

  function addRemote(id: number, name: string) {
    if (id === me || remotes.has(id)) return;
    const tag = document.createElement('div');
    tag.className = 'mp-tag';
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = PLAYER_COLORS[id % PLAYER_COLORS.length];
    tag.append(dot, name);
    tag.hidden = true;
    opts.layer.append(tag);
    remotes.set(id, { id, name, color: colorOf(id), samples: [], tag, seen: performance.now() });
  }
  function removeRemote(id: number) {
    const r = remotes.get(id);
    if (!r) return;
    r.tag.remove();
    remotes.delete(id);
  }
  function clearRemotes() {
    for (const id of [...remotes.keys()]) removeRemote(id);
  }

  function onMessage(m: ServerMessage) {
    if (m.t === 'w') {
      me = m.id;
      myName = m.name;
      tries = 0;
      for (const [id, name] of m.players) addRemote(id, name);
      set('on');
    } else if (m.t === 'j') {
      addRemote(m.id, m.name);
      status();
    } else if (m.t === 'l') {
      removeRemote(m.id);
      status();
    } else if (m.t === 's') {
      // the server clock against the own one, smoothed
      const s = performance.now() - m.ms;
      skew = skew === null ? s : skew + (s - skew) * 0.1;
      for (const [id, ...pose] of m.p) {
        const r = remotes.get(id);
        if (!r) continue;
        r.samples.push({ t: m.ms, pose: pose as Pose });
        if (r.samples.length > 12) r.samples.shift();
        r.seen = performance.now();
      }
    } else if (m.t === 'full') set('full');
  }

  function connect() {
    if (!choice) return;
    clearTimeout(retryTimer);
    set(state === 'full' ? 'full' : tries ? 'retry' : 'connecting');
    const sock = (opts.socket ?? ((u: string) => new WebSocket(u)))(opts.url);
    ws = sock;
    sock.addEventListener('open', () => sock.send(JSON.stringify({ t: 'h', n: choice })));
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
    base.visible = accent.visible = true;
    // the own position, a few times a second, while connected
    sendTimer = window.setInterval(() => {
      if (ws && ws.readyState === WebSocket.OPEN && me !== null && latest) ws.send(encodePose(latest));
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
    skew = null;
    clearRemotes();
    base.count = accent.count = 0;
    base.visible = accent.visible = false;
    myName = null;
    set('off');
  }

  const m4 = new Matrix4();
  const q = new Quaternion();
  const e = new Euler();
  const pos = new Vector3();
  const size = new Vector3(1, 1, 1);
  const v = new Vector3();
  function update(camera: Camera, flight: { x: number; y: number; z: number; heading: number; pitch: number; bank: number; speed: number }, w: number, h: number) {
    if (!choice) return;
    // what goes out: only when it passes the server's own check (else the server would end the connection)
    latest = parsePose([flight.x, flight.y, flight.z, flight.heading, flight.pitch, flight.bank, flight.speed]);
    if (skew === null) return;
    const now = performance.now();
    const t = now - skew - DELAY;
    let i = 0;
    for (const r of remotes.values()) {
      const p = now - r.seen < 3000 ? poseAt(r.samples, t) : null;
      if (!p || i >= cap) {
        r.tag.hidden = true;
        continue;
      }
      pos.set(p[0], p[1], p[2]);
      q.setFromEuler(e.set(p[4], -p[3], -p[5], 'YXZ'));
      // larger with distance (up to 6 times), so a plane a few hundred metres off is still a plane, not a dot
      const d = camera.position.distanceTo(pos);
      m4.compose(pos, q, size.setScalar(Math.min(6, Math.max(1, d / 120))));
      base.setMatrixAt(i, m4);
      accent.setMatrixAt(i, m4);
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
    base.count = accent.count = i;
    base.instanceMatrix.needsUpdate = accent.instanceMatrix.needsUpdate = true;
    if (accent.instanceColor) accent.instanceColor.needsUpdate = true;
  }

  return { enable, disable, update, active: () => choice !== null, status: () => ({ state, name: myName, others: remotes.size }) };
}
