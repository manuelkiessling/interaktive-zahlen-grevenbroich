<script lang="ts">
  import L from 'leaflet';
  import { STAND, SOURCES } from '../data';
  import { int, day, distance } from '../lib/format';
  import Source from '../lib/Source.svelte';
  import Ortskarte, { type OrtskarteApi } from '../lib/Ortskarte.svelte';
  import { reveal } from '../lib/reveal';
  import { esc, nearestTo, type LatLon } from '../lib/geo';
  import { PLACES, COUNT, KIND_LABEL, LAYERS, PER_STADTTEIL, PER_PLAYGROUND_ALL, YOUTH, byKind, type Place } from './Spielen.data';

  type LayerId = (typeof LAYERS)[number]['id'];
  let on = $state(Object.fromEntries(LAYERS.map((l) => [l.id, l.on])) as Record<LayerId, boolean>);
  let here = $state<LatLon | null>(null);
  let api = $state.raw<OrtskarteApi | null>(null);
  const groups = {} as Record<LayerId, L.LayerGroup>;

  const popup = (p: Place) =>
    `<strong>${esc(KIND_LABEL[p.kind])}</strong><br>${p.name !== p.addr ? esc(p.name) + '<br>' : ''}${esc(p.addr)}${p.ort ? ', ' + esc(p.ort) : ''}${p.info ? '<br><em>' + esc(p.info) + '</em>' : ''}`;

  const ready = (m: OrtskarteApi) => {
    // the layers that are on at the start are made first, so they build up first
    for (const l of [...LAYERS].sort((a, b) => Number(b.on) - Number(a.on))) {
      groups[l.id] = L.layerGroup(
        PLACES.filter((p) => l.kinds.includes(p.kind)).map((p) => L.marker([p.lat, p.lon], { icon: m.icon(`sp ${p.kind}`, KIND_LABEL[p.kind]) }).bindPopup(popup(p))),
      );
    }
    api = m;
  };

  $effect(() => {
    if (!api) return;
    for (const l of LAYERS) {
      if (on[l.id]) groups[l.id].addTo(api.map);
      else groups[l.id].remove();
    }
  });

  const nearPlay = $derived(here ? nearestTo(byKind('spiel'), here, 3) : []);
  /** for every other kind that is on the map: the nearest one */
  const nearOther = $derived(
    here
      ? LAYERS.filter((l) => l.id !== 'spiel' && on[l.id])
          .flatMap((l) => l.kinds)
          .map((k) => ({ k, ...nearestTo(byKind(k), here!, 1)[0] }))
      : [],
  );

  const located = (pos: LatLon) => {
    here = pos;
    const n = nearPlay[0];
    if (n) api!.map.fitBounds(L.latLngBounds([pos.lat, pos.lon], [n.d.lat, n.d.lon]), { padding: [40, 40], maxZoom: 16 });
  };

  // inhabitants per Spielplatz: one row per Stadtteil; the bar is the population, the dots on it the Spielplätze
  let w = $state(640);
  const ROW = 50;
  const TOP = 4;
  const H = TOP + PER_STADTTEIL.length * ROW;
  const MAXPOP = Math.max(...PER_STADTTEIL.map((r) => r.total));
  const sx = (n: number) => (n / MAXPOP) * (w - 8);
  const most = PER_STADTTEIL[0];
  const least = PER_STADTTEIL[PER_STADTTEIL.length - 1];
  const edge = byKind('spiel').filter((p) => p.outside > 0);
</script>

<section class="story spielen" id="spielen" aria-labelledby="spielen-h">
  <h2 id="spielen-h">Wo ist der nächste Spielplatz?</h2>
  <p class="lead">
    Die Liste der Stadt nennt <strong>{int(COUNT.spiel)}</strong> Spielplätze, dazu <strong>{int(COUNT.bolz)}</strong> Bolzplätze und
    <strong>{int(COUNT.basket)}</strong> Basketballplätze. Sportplätze, Kitas und Schulen lassen sich dazuschalten.
  </p>

  <div class="wide">
    <fieldset class="controls">
      <legend class="visually-hidden">Was die Karte zeigt</legend>
      {#each LAYERS as l}
        <label>
          <input type="checkbox" bind:checked={on[l.id]} />
          {#each l.kinds as k}<span class="key {k}"></span>{/each}
          {l.label} <span class="n">({l.kinds.map((k) => int(COUNT[k])).join(' + ')})</span>
        </label>
      {/each}
    </fieldset>

    <Ortskarte
      label="Karte der Spielplätze und weiterer Orte für Kinder in Grevenbroich"
      locateLabel="Nächsten Spielplatz zu meinem Standort finden"
      onready={ready}
      onlocate={located}
      step={10}
    />

    {#if nearPlay.length}
      <ol class="nearest" aria-label="Die nächsten Spielplätze">
        {#each nearPlay as { d, m }}
          <li><span class="dist">{distance(m)}</span><span><span class="key spiel"></span> Spielplatz <strong>{d.addr}</strong>, {d.ort}</span></li>
        {/each}
        {#each nearOther as o, i}
          <li class:first={i === 0}>
            <span class="dist">{distance(o.m)}</span>
            <span><span class="key {o.k}"></span> {KIND_LABEL[o.k]}: <strong>{o.d.name}</strong>{o.d.name !== o.d.addr ? `, ${o.d.addr}` : ''}</span>
          </li>
        {/each}
      </ol>
      <p class="note">Entfernung in Luftlinie. Was oben angekreuzt ist, steht hier mit dem jeweils nächsten Ort.</p>
    {/if}

    <details class="more">
      <summary>Alle Orte der Karte als Liste</summary>
      <table class="data">
        <thead><tr><th>Art</th><th>Name, Adresse</th><th>Ort laut Liste</th><th>Stadtteil</th></tr></thead>
        <tbody>
          {#each LAYERS.flatMap((l) => l.kinds) as k}
            {#each byKind(k) as p}
              <tr>
                <td>{KIND_LABEL[p.kind]}</td>
                <td>{p.name !== p.addr ? `${p.name}, ` : ''}{p.addr}</td>
                <td>{p.ort}</td>
                <td>{p.stadtteil}</td>
              </tr>
            {/each}
          {/each}
        </tbody>
      </table>
    </details>
  </div>

  <h3>Wie viele Menschen teilen sich einen Spielplatz?</h3>
  <p>
    Im Schnitt kommt in Grevenbroich ein Spielplatz auf <strong>{int(Math.round(PER_PLAYGROUND_ALL))}</strong> Einwohner. Im Stadtteil
    {least.name} sind es <strong>{int(Math.round(least.perPlayground!))}</strong>, im Stadtteil {most.name}
    <strong>{int(Math.round(most.perPlayground!))}</strong>.
  </p>

  <figure class="chart" bind:clientWidth={w}>
    <ul class="legend" aria-hidden="true">
      <li><span class="sw"></span>Einwohner</li>
      <li><span class="key spiel"></span> ein Spielplatz</li>
    </ul>
    <svg use:reveal width={w} height={H} viewBox="0 0 {w} {H}" role="img" aria-label="Einwohner und Spielplätze in den neun Stadtteilen. Die Zahlen stehen in der Tabelle darunter.">
      {#each PER_STADTTEIL as r, i}
        {@const y = TOP + i * ROW}
        <text class="name" x="0" y={y + 14}>{r.name}</text>
        <text class="val" x={w} y={y + 14}>{r.perPlayground ? `${int(Math.round(r.perPlayground))} je Spielplatz` : 'kein Spielplatz'}</text>
        <rect class="bar rv-x" style:--rv-d="{i * 90}ms" x="0" y={y + 22} width={sx(r.total)} height="14" rx="3" />
        {#each Array.from({ length: r.playgrounds }, (_, j) => j) as j}
          <circle class="dot rv-pop" style:--rv-d="{900 + i * 90 + j * 25}ms" cx={sx(r.total) * ((j + 0.5) / r.playgrounds)} cy={y + 29} r="5.5" />
        {/each}
      {/each}
    </svg>
    <figcaption>
      Balkenlänge: Einwohner des Stadtteils am {STAND}. Jeder Punkt ist ein Spielplatz; je weiter die Punkte auseinanderliegen, desto mehr
      Menschen kommen auf einen.
    </figcaption>
  </figure>
  <p class="note">
    Gezählt in den neun amtlichen Stadtteilen nach der Lage auf der Karte, mit der Spielplatzliste vom {day(SOURCES['spielplaetze'].modified)}.
    {#if edge.length}
      {edge.length === 1 ? 'Ein Spielplatz' : `${int(edge.length)} Spielplätze`} ({edge.map((p) => p.addr).join(', ')})
      {edge.length === 1 ? 'liegt' : 'liegen'} laut Koordinaten knapp außerhalb der Stadtgrenze und
      {edge.length === 1 ? 'zählt' : 'zählen'} zum nächsten Stadtteil ({[...new Set(edge.map((p) => p.stadtteil))].join(', ')}).
    {/if}
    Wie viele Kinder in den einzelnen Stadtteilen leben, steht nicht in den offenen Daten. Die Rechnung zählt deshalb alle Einwohner, und sie
    sagt nichts darüber, wie groß ein Spielplatz ist oder was es dort gibt.
  </p>

  <details class="more">
    <summary>Als Tabelle</summary>
    <table class="data">
      <thead><tr><th>Stadtteil</th><th class="n">Einwohner am {STAND}</th><th class="n">Spielplätze</th><th class="n">Einwohner je Spielplatz</th></tr></thead>
      <tbody>
        {#each PER_STADTTEIL as r}
          <tr>
            <td>{r.name}</td>
            <td class="n">{int(r.total)}</td>
            <td class="n">{int(r.playgrounds)}</td>
            <td class="n">{r.perPlayground ? int(Math.round(r.perPlayground)) : '–'}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </details>

  <h3>Und für Jugendliche?</h3>
  <p>
    Die Stadt listet <strong>{int(YOUTH.length)}</strong> Jugendtreffs und Jugendzentren. Ihre Liste enthält keine Koordinaten, deshalb fehlen
    sie auf der Karte.
  </p>
  <details class="more">
    <summary>Jugendtreffs als Liste</summary>
    <table class="data">
      <thead><tr><th>Ort laut Liste</th><th>Einrichtung</th><th>Adresse</th><th>Träger</th></tr></thead>
      <tbody>
        {#each YOUTH as y}
          <tr><td>{y.ort}</td><td>{y.name}</td><td>{y.addr}</td><td>{y.by}</td></tr>
        {/each}
      </tbody>
    </table>
  </details>

  <Source
    ids={[
      'spielplaetze',
      'grevenbroich-bolzplaetze',
      'grevenbroich-basketballplaetze',
      'sportplaetze',
      'grevenbroich-tennisplaetze',
      'grevenbroich-kindertageseinrichtungen',
      'grevenbroich-schulen',
      'ogs-grevenbroich',
      'grevenbroich-jugendfreizeiteinrichtungen',
      'gv-bevoelkerungsdaten_31-12-2025',
      'stadtteile_grevenbroich',
    ]}
  />
</section>

<style>
  /* green: playing; orange: sport; violet: Kita and school (validated as a set, all pairs; shapes carry the kind as well) */
  .spielen {
    --sp-play: #0a8a73;
    --sp-sport: #cc6d00;
    --sp-care: #7a4fb5;
  }
  h3 {
    font-size: 1.35rem;
  }
  .controls {
    border: 0;
    padding: 0;
    margin: 1.5rem 0 0.8rem;
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem 1.6rem;
  }
  .controls label {
    display: inline-flex;
    align-items: center;
    gap: 0.4em;
    cursor: pointer;
  }
  .controls .n {
    white-space: nowrap;
  }
  .controls input {
    width: 1.15rem;
    height: 1.15rem;
    accent-color: var(--ink);
  }
  .nearest {
    list-style: none;
    padding: 0;
    margin: 1rem 0 0;
    display: grid;
    gap: 0.5rem;
  }
  .nearest li {
    display: grid;
    grid-template-columns: 5.5rem 1fr;
    gap: 0.8rem;
    align-items: baseline;
  }
  .nearest li.first {
    border-top: 1px solid var(--rule);
    padding-top: 0.5rem;
  }
  .dist {
    font-family: var(--display);
    font-weight: 800;
    font-size: 1.35rem;
    text-align: right;
  }
  .note {
    font-size: 0.88rem;
    color: var(--muted);
    margin-top: 0.6rem;
  }
  .chart {
    margin-block: 1.2rem 0;
  }
  .chart svg {
    display: block;
    overflow: visible;
  }
  .legend {
    list-style: none;
    padding: 0;
    margin: 0 0 0.6rem;
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem 1.4rem;
    font-size: 0.92rem;
  }
  .sw {
    display: inline-block;
    width: 1.6rem;
    height: 0.8rem;
    border-radius: 3px;
    background: #c9d6da;
    margin-right: 0.4em;
    vertical-align: -1px;
  }
  .bar {
    fill: #c9d6da;
  }
  .dot {
    fill: var(--sp-play);
    stroke: #fff;
    stroke-width: 1.5;
    transform-box: fill-box;
    transform-origin: center;
  }
  .name {
    font-weight: 700;
    font-size: 0.95rem;
    fill: var(--ink);
  }
  .val {
    text-anchor: end;
    font-size: 0.9rem;
    fill: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  figcaption {
    font-size: 0.88rem;
    color: var(--muted);
    margin-top: 0.6rem;
  }

  /* each kind has its own shape: circle, square, ring, diamond, open diamond, triangle, open square, half-filled square */
  .key {
    display: inline-block;
    width: 16px;
    height: 16px;
    vertical-align: -3px;
    border: 2px solid #fff;
    box-shadow: 0 0 0 1px rgba(23, 38, 43, 0.55);
  }
  .key.spiel,
  :global(.mk.sp.spiel span) {
    background: var(--sp-play);
    border-radius: 50%;
  }
  .key.bolz,
  :global(.mk.sp.bolz span) {
    background: var(--sp-sport);
    border-radius: 2px;
  }
  .key.basket,
  :global(.mk.sp.basket span) {
    background: #fff;
    border: 4px solid var(--sp-sport);
    border-radius: 50%;
    box-shadow: 0 0 0 1px #fff;
  }
  .key.sport,
  :global(.mk.sp.sport span) {
    background: var(--sp-sport);
    transform: rotate(45deg) scale(0.85);
    border-radius: 2px;
  }
  .key.tennis,
  :global(.mk.sp.tennis span) {
    background: #fff;
    border: 4px solid var(--sp-sport);
    transform: rotate(45deg) scale(0.85);
    border-radius: 2px;
    box-shadow: 0 0 0 1px #fff;
  }
  .key.kita,
  :global(.mk.sp.kita span) {
    background: var(--sp-care);
    border: 0;
    box-shadow: none;
    clip-path: polygon(50% 0, 100% 100%, 0 100%);
  }
  :global(.mk.sp.kita) {
    filter: drop-shadow(0 0 1px #fff) drop-shadow(0 0 0.5px rgba(23, 38, 43, 0.8));
  }
  .key.schule,
  :global(.mk.sp.schule span) {
    background: #fff;
    border: 4px solid var(--sp-care);
    border-radius: 2px;
    box-shadow: 0 0 0 1px #fff;
  }
  .key.ogs,
  :global(.mk.sp.ogs span) {
    background: linear-gradient(135deg, var(--sp-care) 50%, #fff 50%);
    border: 3px solid var(--sp-care);
    border-radius: 2px;
    box-shadow: 0 0 0 1px #fff;
  }
</style>
