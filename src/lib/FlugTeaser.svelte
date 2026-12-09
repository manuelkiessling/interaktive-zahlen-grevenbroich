<script lang="ts">
  /**
   * The way into "Grevenbroich von oben" from the start page: the town outline seen at a slant from the south,
   * light beams at places the flight has data for, and a small plane circling above. Plain SVG drawn with a pinhole
   * projection, no WebGL and no images. The plane only moves while the teaser is on screen and not at all when the
   * reader asks for reduced motion.
   */
  import { onMount } from 'svelte';
  import { STADTTEILE } from '../data';
  import { townMap } from './townmap';
  import PLACES from '../flug/generated/places.json';

  const VW = 640;
  const VH = 300;
  const m = townMap(1000);
  const rings = STADTTEILE.map((t) => (t.geometry.coordinates[0] as [number, number][]).map(([lon, lat]) => [m.x(lon), m.y(lat)] as const));
  const all = rings.flat();
  const MX = (Math.min(...all.map((p) => p[0])) + Math.max(...all.map((p) => p[0]))) / 2;
  const H = m.h;
  const D0 = 0.32 * H; // distance from the camera to the southern edge of the town
  const CAM_H = 0.3 * H; // camera height

  /** pinhole camera south of the town: map point (x east, y south) and height above ground to raw screen units */
  const raw = (mx: number, my: number, up = 0) => {
    const d = D0 + (H - my);
    return { x: (mx - MX) / d, y: (CAM_H - up) / d, d };
  };
  // fit the town into the picture: a margin at the sides, the sky above
  const r = all.map(([x, y]) => raw(x, y));
  const x0 = Math.min(...r.map((p) => p.x));
  const x1 = Math.max(...r.map((p) => p.x));
  const y0 = Math.min(...r.map((p) => p.y));
  const y1 = Math.max(...r.map((p) => p.y));
  const K = Math.min((VW - 70) / (x1 - x0), (VH - 120) / (y1 - y0));
  const OX = VW / 2 - (K * (x0 + x1)) / 2;
  const OY = VH - 22 - K * y1;
  const HORIZON = OY; // raw y 0 is the horizon
  type P = { x: number; y: number; d: number };
  const proj = (mx: number, my: number, up = 0): P => {
    const p = raw(mx, my, up);
    return { x: OX + K * p.x, y: OY + K * p.y, d: p.d };
  };
  const path = (pts: P[], dy = 0) => 'M' + pts.map((p) => `${p.x.toFixed(1)},${(p.y + dy).toFixed(1)}`).join('L') + 'Z';
  const areas = rings.map((ring) => path(ring.map(([x, y]) => proj(x, y))));

  // colours of the beam kinds in the flight (src/flug/landmarks.ts, CATEGORIES)
  const MENSCHEN = '#3f8fd9';
  const HAUSHALT = '#e0a526';
  const places = PLACES as Record<string, { lat: number; lon: number }>;
  const spots = [
    ...m.areas.map((a) => ({ mx: a.cx, my: a.cy, c: MENSCHEN, h: 0.16 })),
    ...['rathaus', 'alteFeuerwache', 'gasthausbusch', 'krankenhaus']
      .filter((k) => places[k])
      .map((k, i) => ({ mx: m.x(places[k].lon), my: m.y(places[k].lat), c: i === 3 ? MENSCHEN : HAUSHALT, h: 0.22 })),
  ];
  const beams = spots
    .map((s, i) => {
      const g = proj(s.mx, s.my);
      const t = proj(s.mx, s.my, s.h * H);
      const w = Math.max(3, (K * 0.011 * H) / g.d);
      return { x: g.x, y0: g.y, y1: t.y, w, c: s.c, d: g.d, delay: (i * 0.37) % 2.6 };
    })
    .sort((a, b) => b.d - a.d);

  // the plane: an ellipse around the town centre, above the beams
  const CY = (Math.min(...all.map((p) => p[1])) + Math.max(...all.map((p) => p[1]))) / 2;
  const ALT = 0.2 * H;
  const at = (u: number, up = ALT) => proj(MX + 0.33 * H * Math.cos(u * Math.PI * 2), CY + 0.26 * H * Math.sin(u * Math.PI * 2), up);
  let t = $state(0);
  const plane = $derived.by(() => {
    const p = at(t);
    const g = at(t, 0);
    const ahead = at(t + 0.004);
    const ang = (Math.atan2(ahead.y - p.y, ahead.x - p.x) * 180) / Math.PI;
    const trail = Array.from({ length: 28 }, (_, i) => at(t - i * 0.0045));
    return { x: p.x, y: p.y, gx: g.x, gy: g.y, s: Math.min(1.5, (K * 0.04 * H) / p.d / 18), ang, far: p.d > D0 + H - CY, trail };
  });

  let box: HTMLElement;
  onMount(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    t = 0.18;
    let raf = 0;
    let last = 0;
    let seen = false;
    const tick = (now: number) => {
      if (last) t = (t + (now - last) / 26000) % 1;
      last = now;
      raf = requestAnimationFrame(tick);
    };
    const run = () => {
      cancelAnimationFrame(raf);
      last = 0;
      if (seen && !still.matches) raf = requestAnimationFrame(tick);
    };
    const io = new IntersectionObserver(([e]) => ((seen = e.isIntersecting), run()));
    io.observe(box);
    still.addEventListener('change', run);
    return () => (io.disconnect(), still.removeEventListener('change', run), cancelAnimationFrame(raf));
  });
</script>

<a class="teaser" href="flug/" bind:this={box}>
  <svg viewBox="0 0 {VW} {VH}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="ft-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#7fb8da" />
        <stop offset="1" stop-color="#e4f0f2" />
      </linearGradient>
      <linearGradient id="ft-ground" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#dfe6d3" />
        <stop offset="1" stop-color="#b4c79f" />
      </linearGradient>
      {#each [MENSCHEN, HAUSHALT] as c, i}
        <linearGradient id="ft-beam{i}" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stop-color={c} stop-opacity="0.95" />
          <stop offset="1" stop-color={c} stop-opacity="0" />
        </linearGradient>
      {/each}
      <filter id="ft-soft" x="-100%" y="-5%" width="300%" height="110%"><feGaussianBlur stdDeviation="2.5" /></filter>
      <radialGradient id="ft-sun" cx="0.78" cy="0.15" r="0.5">
        <stop offset="0" stop-color="#fffbe8" stop-opacity="0.8" />
        <stop offset="1" stop-color="#fffbe8" stop-opacity="0" />
      </radialGradient>
    </defs>
    <rect width={VW} height={HORIZON + 1} fill="url(#ft-sky)" />
    <rect width={VW} height={HORIZON + 1} fill="url(#ft-sun)" />
    <rect y={HORIZON} width={VW} height={VH - HORIZON} fill="url(#ft-ground)" />
    {#each areas as d}
      <path {d} class="edge" transform="translate(0 5)" />
    {/each}
    {#each areas as d}
      <path {d} class="area" />
    {/each}
    {#if plane.far}
      <ellipse class="shadow" cx={plane.gx} cy={plane.gy} rx={14 * plane.s} ry={3 * plane.s} />
    {/if}
    {#each beams as b}
      <g class="beam" style="animation-delay: -{b.delay}s">
        <rect x={b.x - b.w * 1.6} y={b.y1} width={b.w * 3.2} height={b.y0 - b.y1} fill="url(#ft-beam{b.c === MENSCHEN ? 0 : 1})" opacity="0.35" filter="url(#ft-soft)" />
        <rect x={b.x - b.w / 2} y={b.y1} width={b.w} height={b.y0 - b.y1} rx={b.w / 2} fill="url(#ft-beam{b.c === MENSCHEN ? 0 : 1})" />
        <ellipse cx={b.x} cy={b.y0} rx={b.w * 1.3} ry={b.w * 0.45} fill={b.c} />
      </g>
    {/each}
    {#if !plane.far}
      <ellipse class="shadow" cx={plane.gx} cy={plane.gy} rx={14 * plane.s} ry={3 * plane.s} />
    {/if}
    {#each plane.trail.slice(1) as q, i}
      <line x1={plane.trail[i].x} y1={plane.trail[i].y} x2={q.x} y2={q.y} class="trail" stroke-opacity={(0.8 * (1 - i / plane.trail.length)).toFixed(2)} />
    {/each}
    <g transform="translate({plane.x.toFixed(1)} {plane.y.toFixed(1)}) rotate({plane.ang.toFixed(1)}) scale({plane.s.toFixed(3)})">
      <path class="wing" d="M-3,-17 L3,-17 L4,17 L-4,17 Z" />
      <path class="body" d="M-13,0 C-12,-3 8,-3.2 13,-1 C15,0 15,0 13,1 C8,3.2 -12,3 -13,0 Z" />
      <path class="wing" d="M-13,-6 L-10,-6 L-9,6 L-12,6 Z" />
    </g>
  </svg>
  <span class="text">
    <span class="title">Grevenbroich von oben</span>
    <span class="say">Mit dem Flugzeug über die Stadt. Lichtstrahlen zeigen, wo es Zahlen gibt: zu Schulbauten im Haushalt, zu Geburten, zu den Stadtteilen.</span>
    <span class="go">Losfliegen</span>
  </span>
</a>

<style>
  .teaser {
    display: grid;
    grid-template-columns: minmax(0, 1.55fr) minmax(16rem, 1fr);
    margin-top: 2.5rem;
    border-radius: 0.9rem;
    overflow: hidden;
    background: #22363c;
    color: var(--paper);
    text-decoration: none;
    box-shadow: 0 0 0 1px #3c5057;
    transition: box-shadow 0.2s, transform 0.2s;
  }
  .teaser:hover,
  .teaser:focus-visible {
    box-shadow: 0 0 0 2px #a9d6ea;
    transform: translateY(-2px);
  }
  svg {
    display: block;
    width: 100%;
    height: 100%;
    min-height: 13rem;
  }
  .area {
    fill: #f1ecdf;
    stroke: #ffffff;
    stroke-width: 1;
    stroke-linejoin: round;
  }
  .edge {
    fill: #a9b394;
  }
  .trail {
    stroke: #ffffff;
    stroke-width: 2;
    stroke-linecap: round;
  }
  .beam {
    animation: glow 2.6s ease-in-out infinite;
  }
  @keyframes glow {
    50% {
      opacity: 0.6;
    }
  }
  .shadow {
    fill: #213238;
    opacity: 0.18;
  }
  .wing {
    fill: #c9442c;
  }
  .body {
    fill: #f3efe6;
    stroke: #c9442c;
    stroke-width: 1;
  }
  .text {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 0.8rem;
    padding: 1.6rem 1.6rem 1.7rem;
  }
  .title {
    font-family: var(--display);
    font-weight: 800;
    font-size: clamp(1.6rem, 3.4vw, 2.2rem);
    line-height: 1.05;
    letter-spacing: -0.02em;
  }
  .say {
    color: #d8e3e6;
    line-height: 1.45;
  }
  .go {
    align-self: flex-start;
    margin-top: 0.3rem;
    padding: 0.55rem 1.05rem;
    border-radius: 0.5rem;
    background: var(--paper);
    color: var(--ink);
    font-family: var(--display);
    font-weight: 700;
  }
  .teaser:hover .go {
    background: #a9d6ea;
  }
  @media (max-width: 40rem) {
    .teaser {
      grid-template-columns: 1fr;
    }
    svg {
      aspect-ratio: 16 / 9;
      height: auto;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .beam {
      animation: none;
    }
    .teaser,
    .teaser:hover {
      transform: none;
    }
  }
</style>
