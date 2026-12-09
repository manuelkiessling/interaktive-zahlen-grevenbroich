/**
 * The aerial photograph on the ground of "Grevenbroich von oben": map tiles (Web Mercator, 256 px JPEG) cut from the
 * official aerial photographs of North Rhine-Westphalia (DOP, Geobasis NRW, dl-de/zero-2-0) by
 * tools/flug/luftbild.py in the workflow .github/workflows/luftbild.yml.
 *
 * A quadtree picks per frame the zoom level each part of the ground needs (finer close to the camera, coarser far
 * away), loads missing tiles as plain images (no fetch, no connection besides img-src), cross-fades them in, shows the
 * coarser tile until a finer one is there and throws out tiles that have not been needed for a while (GPU memory).
 * Each ground pixel is blended once (stencil, see tileMaterial), so a see-through photograph does not flicker.
 * Without network or on errors nothing is drawn and the flat land-use colours below stay visible.
 */
import { BufferAttribute, BufferGeometry, Box3, Frustum, Group, Matrix4, Mesh, MeshBasicMaterial, NotEqualStencilFunc, ReplaceStencilOp, SRGBColorSpace, TextureLoader, Vector3, type PerspectiveCamera, type Texture } from 'three';
import { project } from './geo';

/**
 * Copied from https://manuel.kiessling.net/grevenbroich-interaktiv/luftbild/tiles.json (made 2026-12-09, max_zoom 17)
 * instead of loading it at run time: the page makes no connections (connect-src 'none'), it only shows images.
 * The absolute address works from GitHub Pages and from the own webspace alike; the CSP allows exactly this origin
 * for images (vite.config.ts). If the workflow runs again with other settings, update these values.
 */
export const LUFTBILD = {
  url: (z: number, x: number, y: number) => `https://manuel.kiessling.net/grevenbroich-interaktiv/luftbild/${z}/${x}/${y}.jpg`,
  minZoom: 11,
  maxZoom: 17,
  /** west, south, east, north in degrees */
  bounds: [6.505781177435312, 51.0099225080643, 6.7284074229068755, 51.162170827930574] as const,
  attribution: 'Luftbild: Geobasis NRW (DOP), dl-de/zero-2-0',
  license: 'https://www.govdata.de/dl-de/zero-2-0',
};

// ------------------------------------------------------------------ tile maths (Web Mercator, like luftbild.py)

const RAD = Math.PI / 180;
export const tileLon = (z: number, x: number) => (x / 2 ** z) * 360 - 180;
export const tileLat = (z: number, y: number) => Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) / RAD;
/** Mercator y of a latitude, in tile units of zoom z (grows to the south) */
export const mercY = (z: number, lat: number) => ((1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2) * 2 ** z;
export const mercX = (z: number, lon: number) => ((lon + 180) / 360) * 2 ** z;

/**
 * Tiles of zoom z that lie in the area of the photographs. The area is shrunk by a few metres first, so a tile that
 * only touches the edge is never asked for: the server would answer 404 (or, with its spelling correction, redirect
 * to a neighbouring file name).
 */
export function tileRange(z: number) {
  const [w, s, e, n] = LUFTBILD.bounds;
  const m = 0.0001; // about 7–11 m
  return { x0: Math.floor(mercX(z, w + m)), x1: Math.floor(mercX(z, e - m)), y0: Math.floor(mercY(z, n - m)), y1: Math.floor(mercY(z, s + m)) };
}
export const inRange = (z: number, x: number, y: number) => {
  const r = tileRange(z);
  return x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;
};

/**
 * The part of a tile inside the photographed area, as a rectangle in the flat world (the tangent plane maps
 * longitude and latitude linearly, so a tile stays an axis-parallel rectangle), with the texture coordinates of its
 * edges. Parts outside the area are cut off: the coarse tiles are grey there (luftbild.py fills missing children).
 */
export function tileRect(z: number, x: number, y: number) {
  const [w, s, e, n] = LUFTBILD.bounds;
  const lonW = tileLon(z, x);
  const lonE = tileLon(z, x + 1);
  const latN = tileLat(z, y);
  const latS = tileLat(z, y + 1);
  const cw = Math.max(lonW, w);
  const ce = Math.min(lonE, e);
  const cn = Math.min(latN, n);
  const cs = Math.max(latS, s);
  const [x0, z0] = project(cn, cw);
  const [x1, z1] = project(cs, ce);
  const full = project(latS, lonE)[0] - project(latN, lonW)[0];
  return { x0, x1, z0, z1, lonW: cw, lonE: ce, latN: cn, latS: cs, width: full, u0: (cw - lonW) / (lonE - lonW), u1: (ce - lonW) / (lonE - lonW) };
}

/** texture v (0 at the bottom of the image, three.js flips images) of a latitude in tile (z, x, y) */
export const tileV = (z: number, y: number, lat: number) => 1 - (mercY(z, lat) - y);

/** texture u of a longitude in tile (z, x, …) */
export const tileU = (z: number, x: number, lon: number) => mercX(z, lon) - x;

/**
 * A tile as a mesh: corners on the flat world, texture coordinates of its own picture (uv) and of the coarser tile
 * it replaces (uvPrev, for the cross-fade; the same as uv when there is none).
 */
function tileGeometry(z: number, x: number, y: number, r: ReturnType<typeof tileRect>, prev: { z: number; x: number; y: number } | null) {
  // Mercator stretches latitude: a few rows keep the picture on the map for the big tiles
  const rows = z <= 12 ? 8 : z <= 14 ? 3 : 1;
  const pos = new Float32Array((rows + 1) * 2 * 3);
  const uv = new Float32Array((rows + 1) * 2 * 2);
  const uvPrev = new Float32Array((rows + 1) * 2 * 2);
  const p = prev ?? { z, x, y };
  for (let i = 0; i <= rows; i++) {
    const lat = r.latN + ((r.latS - r.latN) * i) / rows;
    const [, zz] = project(lat, r.lonW);
    const v = tileV(z, y, lat);
    pos.set([r.x0, 0, zz, r.x1, 0, zz], i * 6);
    uv.set([r.u0, v, r.u1, v], i * 4);
    const pv = tileV(p.z, p.y, lat);
    uvPrev.set([tileU(p.z, p.x, r.lonW), pv, tileU(p.z, p.x, r.lonE), pv], i * 4);
  }
  const idx: number[] = [];
  for (let i = 0; i < rows; i++) {
    const a = i * 2;
    // counter-clockwise seen from above (normal +y)
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setAttribute('uvPrev', new BufferAttribute(uvPrev, 2));
  g.setIndex(idx);
  return g;
}

/**
 * The material of a tile. Every ground pixel is blended exactly once, whatever the slider says:
 * - finer tiles are drawn first and mark their pixels in the stencil buffer; coarser tiles (the stand-in for a
 *   finer tile still loading) only fill pixels that are still unmarked, so tiles never lie on top of each other;
 * - a new tile does not fade in over its coarser stand-in (that would blend twice) but cross-fades from the
 *   stand-in's picture to its own inside its own shader, at the opacity of the slider.
 */
type TileUniforms = { prevMap: { value: Texture }; fade: { value: number } };
function tileMaterial(tex: Texture, prevTex: Texture | null) {
  const mat = new MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: NotEqualStencilFunc,
    stencilZPass: ReplaceStencilOp,
  });
  const uniforms: TileUniforms = { prevMap: { value: prevTex ?? tex }, fade: { value: prevTex ? 0 : 1 } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 uvPrev;\nvarying vec2 vUvPrev;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvUvPrev = uvPrev;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D prevMap;\nuniform float fade;\nvarying vec2 vUvPrev;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = mix(texture2D(prevMap, vUvPrev).rgb, diffuseColor.rgb, fade);');
  };
  mat.customProgramCacheKey = () => 'luftbild-tile';
  return { mat, uniforms };
}

// ------------------------------------------------------------------ the quadtree

type Node = {
  z: number;
  x: number;
  y: number;
  r: ReturnType<typeof tileRect>;
  box: Box3;
  parent: Node | null;
  kids: Node[] | null;
  state: 'none' | 'loading' | 'ready' | 'failed';
  failedAt: number;
  mesh: Mesh | null;
  /** 0 → 1 while the tile cross-fades from its stand-in */
  alpha: number;
  uniforms: TileUniforms | null;
  /** the coarser tile whose picture the cross-fade starts from (kept while it runs) */
  prev: Node | null;
  /** split last frame (a margin against flipping back and forth at the threshold) */
  split: boolean;
  used: number;
};

export type Luftbild = {
  group: Group;
  update: (camera: PerspectiveCamera, viewHeight: number, dt: number, reduced: boolean) => void;
  /** true once the coarsest tiles are loaded: from then on every part of the area has a picture */
  covered: () => boolean;
  /** opacity of the whole photograph (0–1, the reader's slider); at 0 nothing is drawn or loaded */
  setOpacity: (o: number) => void;
  stats: () => { textures: number; drawn: number; loading: number; failed: number; leaves: number; maxZoom: number };
};

export function createLuftbild(opts: { coarse: boolean; anisotropy: number }): Luftbild {
  const LIMIT = opts.coarse
    ? { textures: 72, leaves: 40, quality: 1.7, inflight: 4 } // phones: less memory, fewer pixels per texel
    : { textures: 160, leaves: 80, quality: 1.3, inflight: 6 };
  const group = new Group();
  group.name = 'luftbild';
  const loader = new TextureLoader();
  loader.setCrossOrigin('anonymous');

  const node = (z: number, x: number, y: number, parent: Node | null): Node => {
    const r = tileRect(z, x, y);
    return { z, x, y, r, box: new Box3(new Vector3(r.x0, 0, r.z0), new Vector3(r.x1, 0.1, r.z1)), parent, kids: null, state: 'none', failedAt: 0, mesh: null, alpha: 0, uniforms: null, prev: null, split: false, used: 0 };
  };
  const roots: Node[] = [];
  const rr = tileRange(LUFTBILD.minZoom);
  for (let x = rr.x0; x <= rr.x1; x++) for (let y = rr.y0; y <= rr.y1; y++) roots.push(node(LUFTBILD.minZoom, x, y, null));
  const kidsOf = (n: Node) => {
    if (!n.kids) {
      n.kids = [];
      for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const z = n.z + 1;
        const x = n.x * 2 + i;
        const y = n.y * 2 + j;
        if (inRange(z, x, y)) n.kids.push(node(z, x, y, n));
      }
    }
    return n.kids;
  };

  const ready = new Set<Node>();
  let loading = 0;
  let failed = 0;
  let clock = 0;
  let opacity = 1;

  function load(n: Node) {
    n.state = 'loading';
    loading++;
    loader.load(
      LUFTBILD.url(n.z, n.x, n.y),
      (tex: Texture) => {
        loading--;
        tex.colorSpace = SRGBColorSpace;
        tex.anisotropy = opts.anisotropy;
        // the picture shown here until now: the nearest coarser tile that is loaded
        let prev = n.parent;
        while (prev && prev.state !== 'ready') prev = prev.parent;
        const { mat, uniforms } = tileMaterial(tex, prev ? (prev.mesh!.material as MeshBasicMaterial).map : null);
        const mesh = new Mesh(tileGeometry(n.z, n.x, n.y, n.r, prev), mat);
        // finer tiles first (see tileMaterial); all after the flat ground layers, before lines and beams
        mesh.renderOrder = -25 + (LUFTBILD.maxZoom - n.z) * 0.1;
        mesh.frustumCulled = false;
        mesh.visible = false;
        mesh.matrixAutoUpdate = false;
        group.add(mesh);
        n.mesh = mesh;
        n.uniforms = uniforms;
        n.prev = prev;
        n.alpha = prev ? 0 : 1;
        n.state = 'ready';
        n.used = clock;
        ready.add(n);
      },
      undefined,
      () => {
        loading--;
        failed++;
        n.state = 'failed';
        n.failedAt = clock;
      },
    );
  }

  function drop(n: Node) {
    if (!n.mesh) return;
    group.remove(n.mesh);
    const mat = n.mesh.material as MeshBasicMaterial;
    mat.map?.dispose();
    mat.dispose();
    n.mesh.geometry.dispose();
    n.mesh = null;
    n.uniforms = null;
    n.prev = null;
    n.state = 'none';
    n.alpha = 0;
    ready.delete(n);
  }

  const frustum = new Frustum();
  const m4 = new Matrix4();
  const leaves: Node[] = [];
  const drawn = new Set<Node>();
  let lastLeaves = 0;

  function select(camera: PerspectiveCamera, f: number, quality: number) {
    leaves.length = 0;
    const c = camera.position;
    const walk = (n: Node) => {
      if (!frustum.intersectsBox(n.box)) return;
      const dx = Math.max(n.r.x0 - c.x, 0, c.x - n.r.x1);
      const dz = Math.max(n.r.z0 - c.z, 0, c.z - n.r.z1);
      const d = Math.max(1, Math.hypot(dx, c.y, dz));
      // screen pixels per texel of this tile; more than `quality` means a finer tile would look sharper
      const texel = n.r.width / 256;
      n.split = n.z < LUFTBILD.maxZoom && (texel * f) / d > quality * (n.split ? 0.85 : 1);
      if (n.split) {
        const k = kidsOf(n);
        if (k.length) {
          for (const kid of k) walk(kid);
          return;
        }
        n.split = false;
      }
      leaves.push(n);
    };
    for (const r of roots) walk(r);
  }

  function update(camera: PerspectiveCamera, viewHeight: number, dt: number, reduced: boolean) {
    clock += dt;
    group.visible = opacity > 0;
    if (!group.visible) return;
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const f = viewHeight / (2 * Math.tan((camera.fov * RAD) / 2));
    // too many tiles in view (low and fast over a wide view): accept a little less sharpness
    let q = LIMIT.quality;
    select(camera, f, q);
    for (let i = 0; i < 4 && leaves.length > LIMIT.leaves; i++) select(camera, f, (q *= 1.5));
    lastLeaves = leaves.length;

    // what to draw: each wanted tile when it is there, else the nearest coarser tile that is there (the stencil
    // keeps it out of the parts where finer tiles are drawn)
    drawn.clear();
    const want: Node[] = [];
    for (const n of leaves) {
      n.used = clock;
      if (n.state === 'ready') {
        drawn.add(n);
        // the picture it cross-fades from must stay in memory until the fade is over
        if (n.alpha < 1 && n.prev) n.prev.used = clock;
      } else if (n.state === 'none' || (n.state === 'failed' && clock - n.failedAt > 20)) want.push(n);
      if (n.state !== 'ready') {
        let a = n.parent;
        while (a && a.state !== 'ready') {
          // the coarser tile is wanted too, so the gap closes quickly
          if (a.state === 'none' && a.z <= n.z - 2) want.push(a);
          a = a.parent;
        }
        if (a) (drawn.add(a), (a.used = clock));
      }
    }
    // the roots always: they are the cover of the whole area
    for (const r of roots) if (r.state === 'none' || (r.state === 'failed' && clock - r.failedAt > 20)) want.push(r);

    // load: coarse before fine, near before far
    if (want.length && loading < LIMIT.inflight) {
      const c = camera.position;
      const key = (n: Node) => n.z * 1e6 + Math.hypot((n.r.x0 + n.r.x1) / 2 - c.x, (n.r.z0 + n.r.z1) / 2 - c.z);
      const uniq = [...new Set(want)].sort((a, b) => key(a) - key(b));
      for (const n of uniq) {
        if (loading >= LIMIT.inflight) break;
        load(n);
      }
    }

    // show; cross-fade new tiles from their stand-in. The opacity comes from one place: the slider
    for (const n of ready) {
      const on = drawn.has(n);
      const m = n.mesh!;
      if (m.visible !== on) m.visible = on;
      if (n.alpha < 1 && (on || !n.prev || n.prev.state !== 'ready')) {
        // a stand-in thrown out meanwhile: no picture to fade from, show the tile as it is
        n.alpha = reduced || !n.prev || n.prev.state !== 'ready' ? 1 : Math.min(1, n.alpha + dt / 0.5);
        n.uniforms!.fade.value = n.alpha;
        if (n.alpha >= 1) {
          n.prev = null;
          n.uniforms!.prevMap.value = (m.material as MeshBasicMaterial).map!;
        }
      }
      (m.material as MeshBasicMaterial).opacity = opacity;
    }

    // free GPU memory: the tiles unused the longest go first; the roots stay
    if (ready.size > LIMIT.textures) {
      const old = [...ready].filter((n) => n.parent && !drawn.has(n)).sort((a, b) => a.used - b.used);
      for (const n of old) {
        if (ready.size <= LIMIT.textures) break;
        drop(n);
      }
    }
  }

  return {
    group,
    update,
    covered: () => roots.every((r) => r.state === 'ready'),
    setOpacity: (o: number) => (opacity = Math.max(0, Math.min(1, o))),
    stats: () => ({ textures: ready.size, drawn: drawn.size, loading, failed, leaves: lastLeaves, maxZoom: Math.max(0, ...[...drawn].map((n) => n.z)) }),
  };
}
