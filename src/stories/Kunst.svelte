<script lang="ts">
  import L from 'leaflet';
  import { int, distance } from '../lib/format';
  import Source from '../lib/Source.svelte';
  import Ortskarte, { type OrtskarteApi } from '../lib/Ortskarte.svelte';
  import { reveal } from '../lib/reveal';
  import { nearestTo, type LatLon } from '../lib/geo';
  import { WORKS, DATED, UNDATED, BINS, BIN, FIRST_BIN, LAST_BIN, MAX_IN_BIN, EIGHTIES_NINETIES, BY_ARTIST, START, OLDEST, type Work } from './Kunst.data';

  let sel = $state<Work>(START);
  let here = $state<LatLon | null>(null);
  let api = $state.raw<OrtskarteApi | null>(null);
  const markers = new Map<number, L.Marker>();

  const near = $derived(here ? nearestTo(WORKS, here, 3) : []);
  const top = BY_ARTIST[0];

  const ready = (m: OrtskarteApi) => {
    for (const w of WORKS) {
      const mk = L.marker([w.lat, w.lon], { icon: m.icon('ku', `${w.name}${w.year ? ', ' + w.year : ''}`), title: w.name }).addTo(m.map);
      mk.on('click', () => (sel = w));
      markers.set(w.nr, mk);
    }
    api = m;
  };

  // the chosen work stands out on the map
  $effect(() => {
    if (!api) return;
    for (const [nr, mk] of markers) {
      const on = nr === sel.nr;
      mk.getElement()?.classList.toggle('sel', on);
      mk.setZIndexOffset(on ? 900 : 0);
    }
  });

  const located = (pos: LatLon) => {
    here = pos;
    const n = near[0];
    if (!n) return;
    sel = n.d;
    api!.map.fitBounds(L.latLngBounds([pos.lat, pos.lon], [n.d.lat, n.d.lon]), { padding: [40, 40], maxZoom: 16 });
  };
  const choose = (w: Work) => {
    sel = w;
    // when the street map is on and zoomed in, bring the work into view
    if (api && !api.map.getBounds().contains([w.lat, w.lon])) api.map.panTo([w.lat, w.lon]);
  };
  const key = (e: KeyboardEvent, w: Work) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      choose(w);
    }
  };

  // time line: one dot per work, stacked in bins of BIN years
  let w = $state(640);
  const AXIS = 26;
  const nb = BINS.length;
  const bw = $derived((w - 8) / nb);
  const r = $derived(Math.max(3.5, Math.min(6, bw / 2 - 1)));
  const H = $derived(MAX_IN_BIN * (2 * r + 2) + AXIS + 6);
  const bx = (i: number) => 4 + (i + 0.5) * bw;
  const by = (j: number) => H - AXIS - r - 2 - j * (2 * r + 2);
  const ticks = BINS.map((b, i) => ({ i, year: b.from })).filter((t) => t.year % 20 === 0);
</script>

<section class="story kunst" id="kunst" aria-labelledby="kunst-h">
  <h2 id="kunst-h">Welche Kunst steht in Grevenbroich auf der Straße?</h2>
  <p class="lead">
    Die Liste der Stadt nennt <strong>{int(WORKS.length)}</strong> Kunstwerke im öffentlichen Raum. <strong>{int(EIGHTIES_NINETIES)}</strong> davon
    wurden in den 1980er und 1990er Jahren aufgestellt, <strong>{int(top.n)}</strong> stammen von {top.artist}. Tippen Sie auf einen Punkt.
  </p>

  <div class="wide layout">
    <div class="mapcol">
      <Ortskarte label="Karte der Kunstwerke im öffentlichen Raum" locateLabel="Kunst in meiner Nähe finden" onready={ready} onlocate={located} step={14} />
    </div>

    <article class="work" aria-live="polite" aria-labelledby="ku-title">
      <h3 id="ku-title">{sel.name}</h3>
      <p class="meta">
        {`${sel.artist || 'Künstler nicht angegeben'} · ${sel.year ?? 'ohne Jahresangabe'}`}<br />
        {sel.place}{sel.ort && !sel.place.includes(sel.ort) ? `, ${sel.ort}` : ''}
      </p>
      <p class="text">{sel.text}</p>
      {#if near.length}
        <div class="near">
          <p class="label">In Ihrer Nähe</p>
          <ul>
            {#each near as n}
              <li>
                <button type="button" class:on={n.d.nr === sel.nr} onclick={() => choose(n.d)}><span class="d">{distance(n.m)}</span> {n.d.name}</button>
              </li>
            {/each}
          </ul>
        </div>
      {/if}
    </article>
  </div>

  <figure class="wide timeline" bind:clientWidth={w}>
    <svg
      use:reveal
      width={w}
      height={H}
      viewBox="0 0 {w} {H}"
      role="img"
      aria-label="Zeitleiste: die Kunstwerke nach dem Jahr ihrer Aufstellung, von {OLDEST.year} bis {LAST_BIN + BIN - 1}, jeder Punkt ein Werk. Die Werke mit Jahr stehen in der Tabelle darunter."
    >
      <line class="axis" x1="4" x2={w - 4} y1={H - AXIS} y2={H - AXIS} />
      {#each ticks as t}
        <line class="tick" x1={4 + t.i * bw} x2={4 + t.i * bw} y1={H - AXIS} y2={H - AXIS + 5} />
        <text class="ty" x={4 + t.i * bw} y={H - 6}>{t.year}</text>
      {/each}
      {#each BINS as b, i}
        {#each b.works as wk, j}
          <circle
            class="dot rv-pop"
            class:on={wk.nr === sel.nr}
            style:--rv-d="{i * 60 + j * 30}ms"
            cx={bx(i)}
            cy={by(j)}
            {r}
            tabindex="0"
            role="button"
            aria-label="{wk.name}, {wk.year}"
            aria-pressed={wk.nr === sel.nr}
            onclick={() => choose(wk)}
            onkeydown={(e) => key(e, wk)}
          ><title>{wk.name}, {wk.year}</title></circle>
        {/each}
      {/each}
    </svg>
    <figcaption>
      Jeder Punkt ist ein Werk, gestapelt in Abschnitten von {BIN} Jahren ({FIRST_BIN} bis {LAST_BIN + BIN - 1}). Antippen zeigt das Werk oben.
      {#if UNDATED.length}
        Ohne Jahresangabe:
        {#each UNDATED as u, i}<button class="link" type="button" onclick={() => choose(u)}>{u.name}</button>{i < UNDATED.length - 1 ? ', ' : '.'}{/each}
      {/if}
    </figcaption>
  </figure>

  <details class="more">
    <summary>Alle {int(WORKS.length)} Werke als Tabelle</summary>
    <table class="data">
      <thead><tr><th>Jahr</th><th>Werk</th><th>Künstler</th><th>Ort</th><th>Stadtteil</th></tr></thead>
      <tbody>
        {#each [...DATED, ...UNDATED] as wk}
          <tr>
            <td>{wk.year ?? '–'}</td>
            <td><button class="link" type="button" onclick={() => choose(wk)}>{wk.name}</button></td>
            <td>{wk.artist || '–'}</td>
            <td>{wk.place}</td>
            <td>{wk.stadtteil}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </details>

  <p class="note">
    Beschreibungen: Texte der Stadt Grevenbroich, unverändert. Zwei Werktitel sind in der Liste vertippt („Junge mir Rad“, „Stümische Zeiten“) und
    hier berichtigt. Die Liste nennt Werke, die im Freien stehen; ob alle noch am angegebenen Ort sind, lässt sich aus den Daten nicht prüfen.
  </p>

  <Source ids={['grevenbroich-kunst-im-offenen-raum', 'stadtteile_grevenbroich']} />
</section>

<style>
  .kunst {
    --ku: #1d6f99;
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
  .work {
    border-left: 4px solid var(--ink);
    padding: 0.2rem 0 0.2rem 1rem;
  }
  .work h3 {
    margin: 0 0 0.3rem;
    font-size: 1.5rem;
  }
  .meta {
    color: var(--muted);
    font-size: 0.95rem;
  }
  .text {
    font-size: 0.98rem;
  }
  .near .label {
    font-weight: 700;
    margin: 1rem 0 0.3rem;
  }
  .near ul {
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
  .timeline {
    margin: 2rem auto 0;
  }
  .timeline svg {
    display: block;
    overflow: visible;
  }
  .axis,
  .tick {
    stroke: var(--muted);
    stroke-width: 1;
  }
  .ty {
    font-size: 0.8rem;
    fill: var(--muted);
    text-anchor: middle;
  }
  .dot {
    fill: var(--ku);
    stroke: #fff;
    stroke-width: 1.5;
    cursor: pointer;
    transform-box: fill-box;
    transform-origin: center;
  }
  .dot.on {
    fill: var(--ink);
    stroke: var(--ink);
    stroke-width: 3;
    paint-order: stroke;
  }
  .dot:focus-visible {
    outline: none;
    stroke: var(--accent);
    stroke-width: 4;
  }
  figcaption,
  .note {
    font-size: 0.88rem;
    color: var(--muted);
    margin-top: 0.6rem;
  }
  .link {
    background: none;
    border: 0;
    padding: 0;
    color: var(--accent-ink);
    text-decoration: underline;
    text-underline-offset: 0.18em;
    cursor: pointer;
    font: inherit;
    text-align: left;
  }

  :global(.mk.ku span) {
    background: var(--ku);
    border-radius: 50%;
  }
  :global(.mk.ku.sel span) {
    background: var(--ink);
    box-shadow:
      0 0 0 2px #fff,
      0 0 0 4px var(--ink);
  }
</style>
