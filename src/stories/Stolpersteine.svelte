<script lang="ts">
  import L from 'leaflet';
  import { int, distance } from '../lib/format';
  import Source from '../lib/Source.svelte';
  import Ortskarte, { type OrtskarteApi } from '../lib/Ortskarte.svelte';
  import { reveal } from '../lib/reveal';
  import { nearestTo, type LatLon } from '../lib/geo';
  import {
    STONES,
    SPOTS,
    MURDERED,
    FIRST_LAID,
    NOT_LAID_DATE,
    BY_DEPORT,
    BY_FATE,
    DEPORTED,
    NO_DEPORTATION,
    UNKNOWN,
    WITH_AGE,
    AGE_BINS,
    AGE_BIN,
    YOUNGEST,
    YOUNGEST_AGE,
    OLDEST,
    OLDEST_AGE,
    UNDER_ADULT,
    ADULT,
    type Stone,
  } from './Stolpersteine.data';

  type Spot = (typeof SPOTS)[number];
  let sel = $state<Spot | null>(null);
  let here = $state<LatLon | null>(null);
  let api = $state.raw<OrtskarteApi | null>(null);
  let panel: HTMLElement;
  const markers = new Map<string, L.Marker>();

  const near = $derived(here ? nearestTo(SPOTS, here, 3) : []);
  const names = (l: Stone[]) => l.map((s) => s.name).join(', ');

  const ready = (m: OrtskarteApi) => {
    for (const s of SPOTS) {
      const n = s.stones.length;
      const label = `${n === 1 ? 'Ein Stolperstein' : `${n} Stolpersteine`}, ${s.street}: ${names(s.stones)}`;
      const mk = L.marker([s.lat, s.lon], { icon: m.icon('st', label, { text: n > 1 ? String(n) : '' }), title: s.street }).addTo(m.map);
      mk.on('click', () => choose(s, false));
      markers.set(s.key, mk);
    }
    api = m;
  };

  $effect(() => {
    if (!api) return;
    for (const [key, mk] of markers) {
      const on = key === sel?.key;
      mk.getElement()?.classList.toggle('sel', on);
      mk.setZIndexOffset(on ? 900 : 0);
    }
  });

  const choose = (s: Spot, scroll = true) => {
    sel = s;
    if (api && !api.map.getBounds().contains([s.lat, s.lon])) api.map.panTo([s.lat, s.lon]);
    if (scroll && panel) {
      const r = panel.getBoundingClientRect();
      if (r.top < 0 || r.top > window.innerHeight * 0.6) {
        const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        panel.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
      }
    }
  };

  const located = (pos: LatLon) => {
    here = pos;
    const n = near[0];
    if (!n) return;
    sel = n.d;
    api!.map.fitBounds(L.latLngBounds([pos.lat, pos.lon], [n.d.lat, n.d.lon]), { padding: [40, 40], maxZoom: 17 });
  };

  /** names grouped by place, for the list */
  const byOrt = [...new Set(SPOTS.map((s) => s.ort))].map((ort) => ({ ort, spots: SPOTS.filter((s) => s.ort === ort) }));

  // unit charts: one small square per stone
  let w = $state(640);
  const SQ = 12;
  const GAP = 3;
  const LABEL = 22;
  const ROWGAP = 12;
  const layout = (groups: { label: string; stones: Stone[] }[], width: number) => {
    const per = Math.max(10, Math.floor((width + GAP) / (SQ + GAP)));
    let y = 0;
    const rows = groups.map((g) => {
      const top = y;
      const lines = Math.ceil(g.stones.length / per);
      y += LABEL + lines * (SQ + GAP) + ROWGAP;
      return { ...g, top, cells: g.stones.map((s, i) => ({ s, x: (i % per) * (SQ + GAP), y: top + LABEL + Math.floor(i / per) * (SQ + GAP) })) };
    });
    return { rows, h: y - ROWGAP + 2 };
  };
  const dep = $derived(layout(BY_DEPORT, w));
  const fate = $derived(layout(BY_FATE, w));

  // ages at deportation: columns of squares in bins of AGE_BIN years
  const AXIS = 24;
  const tallest = Math.max(...AGE_BINS.map((b) => b.stones.length));
  const ageH = tallest * (SQ + GAP) + AXIS + 4;
  const colW = $derived(w / AGE_BINS.length);
  const sq = $derived(Math.min(SQ, colW - 3));
</script>

<section class="story steine" id="stolpersteine" aria-labelledby="stolpersteine-h">
  <h2 id="stolpersteine-h">Wer wohnte hier?</h2>
  <p class="lead">
    In Grevenbroich liegen <strong>{int(STONES.length)}</strong> Stolpersteine, verlegt seit {FIRST_LAID}. Die kleinen Messingplatten im Pflaster
    erinnern an Menschen, die hier wohnten oder lernten und in der NS-Zeit verfolgt wurden. <strong>{int(MURDERED)}</strong> von ihnen wurden ermordet.
  </p>

  <div class="wide layout">
    <div class="mapcol">
      <Ortskarte label="Karte der Stolpersteine in Grevenbroich" locateLabel="Steine in meiner Nähe zeigen" onready={ready} onlocate={located} build="rv-fade" step={20} />
    </div>

    <div class="panel" bind:this={panel} aria-live="polite">
      {#if sel}
        <h3>{sel.street}<span class="ort">, {sel.ort}</span></h3>
        {#if here}<p class="meta">{distance(nearestTo([sel], here, 1)[0].m)} von Ihrem Standort (Luftlinie)</p>{/if}
        {#each sel.stones as s (s.nr)}
          <div class="stone">
            <p class="plate" aria-label="Inschrift">
              {#each s.inscription.split('\n') as line}<span>{line.trim()}</span>{/each}
            </p>
            <dl>
              {#if s.bornDate}<dt>geboren</dt><dd>{s.bornDate}</dd>{/if}
              {#if s.deport !== NO_DEPORTATION && s.deport !== UNKNOWN}
                <dt>deportiert</dt><dd>{s.deportDate ? `${s.deportDate}, ` : ''}{s.deport}</dd>
              {/if}
              <dt>Schicksal</dt><dd>{s.fate}</dd>
              {#if s.died || (s.diedPlace && s.diedPlace !== 'unbekannt')}<dt>Tod</dt><dd>{[s.died, s.diedPlace].filter(Boolean).join(', ')}</dd>{/if}
              {#if s.laid}<dt>verlegt</dt><dd>{s.laid}</dd>{/if}
            </dl>
          </div>
        {/each}
      {:else}
        <p class="hint">Wählen Sie einen Stein auf der Karte oder einen Namen in der Liste darunter. Dann erscheint hier die Inschrift.</p>
      {/if}
      {#if near.length}
        <p class="label">In Ihrer Nähe</p>
        <ul class="near">
          {#each near as n}
            <li><button type="button" class:on={n.d.key === sel?.key} onclick={() => choose(n.d)}><span class="d">{distance(n.m)}</span> {n.d.street}</button></li>
          {/each}
        </ul>
      {/if}
    </div>
  </div>

  <h3>Die Namen</h3>
  <div class="wide names">
    {#each byOrt as g}
      <div class="ortgroup">
        <h4>{g.ort}</h4>
        <ul>
          {#each g.spots as s}
            <li>
              <span class="street">{s.street}</span>
              {#each s.stones as st}
                <button type="button" class="name" class:on={sel?.key === s.key} onclick={() => choose(s)}>{st.name}</button>
              {/each}
            </li>
          {/each}
        </ul>
      </div>
    {/each}
  </div>
  <p class="note">
    Namen so, wie sie in der Tabelle der Stadt stehen; auf dem Stein steht oft auch der Geburtsname. Ortsteile wie im Datensatz.
  </p>

  <h3>Wohin sie deportiert wurden</h3>
  <figure class="chart" bind:clientWidth={w}>
    <svg use:reveal width={w} height={dep.h} viewBox="0 0 {w} {dep.h}" role="img" aria-label="Deportationsorte, ein Quadrat je Stein. Die Zahlen stehen in der Tabelle darunter.">
      {#each dep.rows as r, i}
        <text class="lab rv-fade" style:--rv-d="{i * 120}ms" x="0" y={r.top + 15}>{r.label}</text>
        <text class="cnt rv-fade" style:--rv-d="{i * 120}ms" x={w} y={r.top + 15}>{int(r.stones.length)}</text>
        {#each r.cells as c}
          <rect class="sq rv-fade" class:muted={r.label === NO_DEPORTATION || r.label === UNKNOWN} style:--rv-d="{i * 120 + 200}ms" x={c.x} y={c.y} width={SQ} height={SQ} rx="1.5"><title>{c.s.name}</title></rect>
        {/each}
      {/each}
    </svg>
    <figcaption>
      Ein Quadrat je Stein. Łódź hieß unter deutscher Besatzung Litzmannstadt; so steht es auch im Datensatz und auf mehreren Steinen. Ohne Deportation:
      Menschen, die fliehen konnten, und Menschen, die vor einer Deportation starben oder getötet wurden. Wohin jemand zuerst deportiert wurde, ist nicht immer der Ort, an dem er
      starb.
    </figcaption>
  </figure>
  <details class="more">
    <summary>Als Tabelle</summary>
    <table class="data">
      <thead><tr><th>Deportiert nach</th><th class="n">Steine</th></tr></thead>
      <tbody>
        {#each BY_DEPORT as g}<tr><td>{g.label}</td><td class="n">{int(g.stones.length)}</td></tr>{/each}
      </tbody>
    </table>
  </details>

  <h3>Was mit ihnen geschah</h3>
  <figure class="chart">
    <svg use:reveal width={w} height={fate.h} viewBox="0 0 {w} {fate.h}" role="img" aria-label="Schicksal laut Datensatz, ein Quadrat je Stein. Die Zahlen stehen in der Tabelle darunter.">
      {#each fate.rows as r, i}
        <text class="lab rv-fade" style:--rv-d="{i * 120}ms" x="0" y={r.top + 15}>{r.label}</text>
        <text class="cnt rv-fade" style:--rv-d="{i * 120}ms" x={w} y={r.top + 15}>{int(r.stones.length)}</text>
        {#each r.cells as c}
          <rect class="sq rv-fade" style:--rv-d="{i * 120 + 200}ms" x={c.x} y={c.y} width={SQ} height={SQ} rx="1.5"><title>{c.s.name}</title></rect>
        {/each}
      {/each}
    </svg>
    <figcaption>Die Wörter stammen aus dem Datensatz der Stadt. „Flucht ins Ausland“ fasst die Einträge mit Zielland zusammen.</figcaption>
  </figure>
  <details class="more">
    <summary>Als Tabelle</summary>
    <table class="data">
      <thead><tr><th>Schicksal laut Datensatz</th><th class="n">Steine</th><th>Namen</th></tr></thead>
      <tbody>
        {#each BY_FATE as g}<tr><td>{g.label}</td><td class="n">{int(g.stones.length)}</td><td>{g.stones.length < 10 ? names(g.stones) : ''}</td></tr>{/each}
      </tbody>
    </table>
  </details>

  <h3>Wie alt sie waren</h3>
  <p>
    Am jüngsten waren {YOUNGEST.map((s) => s.name).join(' und ')}: {int(YOUNGEST_AGE)} Jahre alt, als sie deportiert wurden. Am ältesten
    {OLDEST.map((s) => s.name).join(' und ')} mit {int(OLDEST_AGE)} Jahren. {int(UNDER_ADULT)} von {int(WITH_AGE.length)} Menschen mit bekanntem Alter waren jünger als {ADULT}.
  </p>
  <figure class="chart">
    <svg use:reveal width={w} height={ageH} viewBox="0 0 {w} {ageH}" role="img" aria-label="Alter bei der Deportation in Abschnitten von {AGE_BIN} Jahren, ein Quadrat je Mensch. Die Zahlen stehen in der Tabelle darunter.">
      <line class="axis" x1="0" x2={w} y1={ageH - AXIS} y2={ageH - AXIS} />
      {#each AGE_BINS as b, i}
        {#each b.stones as s, j}
          <rect
            class="sq rv-fade"
            style:--rv-d="{i * 80}ms"
            x={i * colW + (colW - sq) / 2}
            y={ageH - AXIS - (j + 1) * (sq + GAP)}
            width={sq}
            height={sq}
            rx="1.5"><title>{s.name}, {s.ageDeported} Jahre</title></rect
          >
        {/each}
        {#if b.from % 20 === 0 && i * colW < w - 70}
          <text class="ty" x={i * colW} y={ageH - 6}>{b.from}</text>
        {/if}
      {/each}
      <text class="ty end" x={w} y={ageH - 6}>Alter in Jahren</text>
    </svg>
    <figcaption>
      Alter am Tag der Deportation, berechnet für die {int(WITH_AGE.length)} von {int(DEPORTED)} Deportierten, bei denen Geburts- und
      Deportationsdatum im Datensatz stehen.
    </figcaption>
  </figure>
  <details class="more">
    <summary>Als Tabelle</summary>
    <table class="data">
      <thead><tr><th>Alter bei der Deportation</th><th class="n">Menschen</th></tr></thead>
      <tbody>
        {#each AGE_BINS as b}<tr><td>{b.from} bis {b.from + AGE_BIN - 1} Jahre</td><td class="n">{int(b.stones.length)}</td></tr>{/each}
      </tbody>
    </table>
  </details>

  <details class="more">
    <summary>Alle {int(STONES.length)} Steine als Tabelle</summary>
    <table class="data">
      <thead><tr><th>Name</th><th>Jahrgang</th><th>Adresse</th><th>deportiert</th><th>Schicksal</th><th>Tod</th></tr></thead>
      <tbody>
        {#each [...STONES].sort((a, b) => a.name.localeCompare(b.name, 'de')) as s}
          <tr>
            <td>{s.name}</td>
            <td>{s.born ?? '–'}</td>
            <td>{s.street}, {s.ort}</td>
            <td>{s.deport === NO_DEPORTATION ? '–' : `${s.deportDate ? s.deportDate + ', ' : ''}${s.deport}`}</td>
            <td>{s.fate}</td>
            <td>{[s.died, s.diedPlace].filter(Boolean).join(', ')}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </details>

  <p class="note">
    Die Inschriften stehen hier so, wie die Stadt sie veröffentlicht. Die Tabellenfelder daneben weichen an einigen Stellen davon ab (Schreibweisen,
    Daten); auch sie sind übernommen, wie sie sind. Nur Ortsnamen stehen mit ihren Sonderzeichen (Łódź, Chełmno, Sobibór, Terezín), und „VL“ ist als
    Vernichtungslager ausgeschrieben. {#if NOT_LAID_DATE}Bei {int(NOT_LAID_DATE)} Steinen fehlt das Verlegedatum.{/if}
  </p>

  <Source ids={['grevenbroich-stolpersteine-gv-18012023', 'stadtteile_grevenbroich']} />
</section>

<style>
  .steine {
    --brass: #a8843a;
    --brass-light: #d9bd78;
  }
  .layout {
    display: grid;
    gap: 1.2rem 2rem;
    margin-top: 1.5rem;
  }
  @media (min-width: 52rem) {
    .layout {
      grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
      align-items: start;
    }
  }
  .panel {
    scroll-margin-top: 1rem;
  }
  .panel h3 {
    margin: 0 0 0.6rem;
    font-size: 1.35rem;
  }
  .panel .ort {
    font-weight: 400;
    color: var(--muted);
  }
  .hint,
  .meta {
    color: var(--muted);
  }
  .stone {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 1rem;
    align-items: start;
    margin-bottom: 1.2rem;
  }
  /* the stone: a square brass plate, the inscription in capitals as on the stones */
  .plate {
    width: 10.5rem;
    aspect-ratio: 1;
    margin: 0;
    padding: 0.55rem 0.4rem;
    background: linear-gradient(145deg, var(--brass-light), #c4a160 55%, #b38f48);
    color: #2a2110;
    border-radius: 2px;
    box-shadow:
      inset 0 0 0 1px rgba(255, 255, 255, 0.35),
      0 0 0 1px #8a6c2c;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    text-align: center;
    text-transform: uppercase;
    font-size: 0.64rem;
    line-height: 1.25;
    letter-spacing: 0.04em;
    font-weight: 600;
    overflow: hidden;
  }
  dl {
    margin: 0;
    font-size: 0.9rem;
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0.15rem 0.6rem;
  }
  dt {
    color: var(--muted);
  }
  dd {
    margin: 0;
  }
  .label {
    font-weight: 700;
    margin: 1rem 0 0.3rem;
  }
  .near {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 0.3rem;
  }
  .near button {
    font: inherit;
    background: none;
    border: 1px solid var(--rule);
    border-radius: 0.4rem;
    padding: 0.3rem 0.6rem;
    cursor: pointer;
    text-align: left;
    width: 100%;
  }
  .near button.on {
    border-color: var(--ink);
  }
  .near .d {
    font-weight: 800;
    font-family: var(--display);
    display: inline-block;
    min-width: 4.2rem;
  }
  .names {
    columns: 16rem;
    column-gap: 2rem;
    margin-top: 0.8rem;
  }
  .ortgroup {
    break-inside: avoid;
    margin-bottom: 1rem;
  }
  h4 {
    font-family: var(--display);
    font-size: 1.05rem;
    margin: 0 0 0.3rem;
  }
  .names ul {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .names li {
    margin-bottom: 0.35rem;
    line-height: 1.35;
  }
  .street {
    display: block;
    font-size: 0.82rem;
    color: var(--muted);
  }
  .name {
    font: inherit;
    background: none;
    border: 0;
    padding: 0;
    margin-right: 0.6rem;
    cursor: pointer;
    color: var(--ink);
    text-align: left;
    text-decoration: underline;
    text-decoration-color: var(--rule);
    text-underline-offset: 0.2em;
  }
  .name:hover,
  .name.on {
    text-decoration-color: var(--ink);
  }
  .name.on {
    font-weight: 700;
  }
  .chart {
    margin: 1rem auto 0;
  }
  .chart svg {
    display: block;
    overflow: visible;
  }
  .sq {
    fill: var(--brass);
  }
  .sq.muted {
    fill: #c9d6da;
  }
  .lab {
    font-size: 0.95rem;
    fill: var(--ink);
  }
  .cnt {
    font-size: 0.95rem;
    fill: var(--muted);
    text-anchor: end;
    font-variant-numeric: tabular-nums;
  }
  .axis {
    stroke: var(--muted);
  }
  .ty {
    font-size: 0.8rem;
    fill: var(--muted);
  }
  .ty.end {
    text-anchor: end;
  }
  figcaption,
  .note {
    font-size: 0.88rem;
    color: var(--muted);
    margin-top: 0.6rem;
  }

  :global(.mk.st span) {
    background: linear-gradient(145deg, #d9bd78, #a8843a);
    border-radius: 1px;
    color: #2a2110;
    font: 700 10px/14px var(--text);
    text-align: center;
  }
  :global(.mk.st.sel span) {
    box-shadow:
      0 0 0 2px #fff,
      0 0 0 4px var(--ink);
  }
</style>
