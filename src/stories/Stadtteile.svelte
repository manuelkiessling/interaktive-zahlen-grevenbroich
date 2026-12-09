<script lang="ts">
  import { STAND } from '../data';
  import { int, pct } from '../lib/format';
  import Source from '../lib/Source.svelte';
  import { reveal } from '../lib/reveal';
  import {
    STADTTEILE,
    DISTRICTS,
    TOTAL_2025,
    TOTAL_2024,
    MAP_W,
    MAP_H,
    LARGEST_DISTRICT,
    SMALLEST_DISTRICT,
    MOST_UNEVEN,
    DEVELOPMENT,
    FIRST,
    LAST,
    PEAK,
    FIRST_DECLINE,
    GREW_UNTIL_THEN,
    ticks,
    signed,
    YEAR_END,
    type Stadtteil,
  } from './Stadtteile.data';

  let picked = $state<number | null>(null);
  let hover = $state<number | null>(null);
  const sel = $derived(STADTTEILE.find((s) => s.nr === picked) ?? null);
  const lit = $derived(hover ?? picked);

  const TOTAL = TOTAL_2025.gesamt;
  const CHANGE = TOTAL_2025.gesamt - TOTAL_2024.gesamt;
  const STMAX = STADTTEILE[0].total;
  const DMAX = LARGEST_DISTRICT.total;
  // name labels sit under the circle; where that would run into a neighbour they sit beside it
  const SIDE: Record<string, 'l' | 'r'> = { Grevenbroich: 'r', Hemmerden: 'l' };
  const label = (s: Stadtteil) => {
    const side = SIDE[s.name];
    if (side === 'r') return { x: s.cx + s.r + 6, y: s.cy + 5, anchor: 'start' };
    if (side === 'l') return { x: s.cx - s.r - 6, y: s.cy + 5, anchor: 'end' };
    return { x: s.cx, y: s.cy + s.r + 16, anchor: 'middle' };
  };
  /** order of the build-up: the biggest circles first */
  const order = (s: Stadtteil) => STADTTEILE.indexOf(s);
  const pick = (nr: number | null) => {
    picked = nr;
    hover = null;
  };

  // line chart of the whole town
  // drawn at the width of its box, so the labels keep their size on a phone
  let LW = $state(640);
  const LH = 210;
  const LL = 58;
  const LR = 18;
  const LT = 26;
  const LB = 28;
  const YT = ticks(Math.min(...DEVELOPMENT.map((d) => d.total)), Math.max(...DEVELOPMENT.map((d) => d.total)));
  const lx = $derived((year: number) => LL + ((year - FIRST.year) / (LAST.year - FIRST.year)) * (LW - LL - LR));
  const ly = (v: number) => LT + (1 - (v - YT[0]) / (YT[YT.length - 1] - YT[0])) * (LH - LT - LB);
  const line = $derived('M' + DEVELOPMENT.map((d) => `${lx(d.year).toFixed(1)},${ly(d.total).toFixed(1)}`).join('L'));
  /** every year on a wide screen, every other year on a phone */
  const yearStep = $derived(LW < 520 ? 2 : 1);
  const labelled = [FIRST, PEAK, LAST];
</script>

<section class="story" id="stadtteile" aria-labelledby="stadtteile-h">
  <h2 id="stadtteile-h">Wo wohnen die Grevenbroicher?</h2>
  <p class="lead">Je größer der Kreis, desto mehr Menschen wohnen im Stadtteil. Tippen Sie auf einen Stadtteil, um seine Bezirke zu sehen.</p>

  <div class="wide layout">
    <figure class="map">
      <!-- tapping the map is a shortcut; keyboard users choose a Stadtteil in the list beside it -->
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions, a11y_no_static_element_interactions -->
      <svg
        use:reveal
        viewBox="0 0 {MAP_W} {MAP_H}"
        role="img"
        aria-label="Karte der neun Stadtteile mit Kreisen nach Einwohnerzahl am {STAND}. Die Zahlen stehen in der Liste daneben und in der Tabelle."
        class:picked={lit != null}
        onpointerleave={() => (hover = null)}
      >
        {#each STADTTEILE as s (s.nr)}
          <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
          <path
            class="area rv-fade"
            class:on={s.nr === lit}
            style:--rv-d="{order(s) * 60}ms"
            d={s.path}
            onpointerenter={(e) => e.pointerType === 'mouse' && (hover = s.nr)}
            onclick={() => pick(picked === s.nr ? null : s.nr)}
          />
        {/each}
        {#each STADTTEILE as s (s.nr)}
          <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
          <g class="dot" class:on={s.nr === lit} onclick={() => pick(picked === s.nr ? null : s.nr)} onpointerenter={(e) => e.pointerType === 'mouse' && (hover = s.nr)}>
            <circle class="rv-pop" style:--rv-d="{500 + order(s) * 110}ms" style:transform-origin="{s.cx}px {s.cy}px" cx={s.cx} cy={s.cy} r={s.r} />
          </g>
        {/each}
        {#each STADTTEILE as s (s.nr)}
          {@const l = label(s)}
          <text class="name rv-fade" class:on={s.nr === lit} style:--rv-d="{900 + order(s) * 110}ms" x={l.x} y={l.y} text-anchor={l.anchor}>{s.name}</text>
        {/each}
      </svg>
      <figcaption>Stand {STAND}. Gezählt sind alle, die hier mit Hauptwohnsitz gemeldet sind (Melderegister der Stadt).</figcaption>
    </figure>

    <div class="panel" aria-live="polite">
      {#if sel}
        <button class="back" type="button" onclick={() => pick(null)}>← alle Stadtteile</button>
        <p class="big">
          <span class="n">{int(sel.total)}</span>
          Menschen in {sel.name}, {pct(sel.total, TOTAL)} der Stadt
        </p>
        <p class="delta">{signed(sel.change, int)} gegenüber dem Vorjahr</p>
        <ul class="bars" use:reveal>
          {#each sel.districts as d, i (d.id)}
            <li>
              <div class="row">
                <span class="lbl">{d.name}</span>
                <span class="val">{int(d.total)}</span>
                <span class="chg" class:up={d.change > 0} class:down={d.change < 0}>{signed(d.change, int)}</span>
              </div>
              <div class="track"><span class="fill rv-x" style:--rv-d="{i * 70}ms" style:width="{Math.max(0.6, (100 * d.total) / DMAX)}%"></span></div>
              {#if d === MOST_UNEVEN}
                <p class="aside">davon {int(d.men)} Männer und {int(d.women)} Frauen</p>
              {/if}
            </li>
          {/each}
        </ul>
        <p class="note">Bezirke sind die statistischen Bezirke der Stadt. Alle Balken haben denselben Maßstab, auch über die Stadtteile hinweg.</p>
      {:else}
        <p class="big">
          <span class="n">{int(TOTAL)}</span>
          Menschen in {STADTTEILE.length} Stadtteilen
        </p>
        <p class="delta">{signed(CHANGE, int)} gegenüber dem Vorjahr</p>
        <ul class="bars" use:reveal>
          {#each STADTTEILE as s, i (s.nr)}
            <li>
              <button
                type="button"
                class="pick"
                class:on={s.nr === hover}
                onclick={() => pick(s.nr)}
                onpointerenter={() => (hover = s.nr)}
                onpointerleave={() => (hover = null)}
                onfocus={() => (hover = s.nr)}
                onblur={() => (hover = null)}
              >
                <span class="row">
                  <span class="lbl">{s.name}</span>
                  <span class="val">{int(s.total)}</span>
                  <span class="chg" class:up={s.change > 0} class:down={s.change < 0}>{signed(s.change, int)}</span>
                </span>
                <span class="track"><span class="fill rv-x" style:--rv-d="{i * 70}ms" style:width="{(100 * s.total) / STMAX}%"></span></span>
              </button>
            </li>
          {/each}
        </ul>
        <p class="note">
          Die {DISTRICTS.length} Bezirke reichen von {LARGEST_DISTRICT.name} mit {int(LARGEST_DISTRICT.total)} bis {SMALLEST_DISTRICT.name} mit
          {int(SMALLEST_DISTRICT.total)} Einwohnern.
        </p>
      {/if}
    </div>
  </div>

  <figure class="trend" bind:clientWidth={LW}>
    <h3>Seit {FIRST.year}</h3>
    {#if FIRST_DECLINE && GREW_UNTIL_THEN}
      <p>
        Bis {FIRST_DECLINE.year - 1} ist Grevenbroich jedes Jahr gewachsen. {FIRST_DECLINE.year} waren erstmals in dieser Reihe weniger Menschen gemeldet als
        im Jahr davor.
      </p>
    {/if}
    <svg use:reveal viewBox="0 0 {LW} {LH}" role="img" aria-label="Einwohner von Grevenbroich am Jahresende, {FIRST.year} bis {LAST.year}. Die Zahlen stehen in der Tabelle darunter.">
      {#each YT as t}
        <line class="grid" x1={LL} x2={LW - LR} y1={ly(t)} y2={ly(t)} />
        <text class="tick" x={LL - 8} y={ly(t) + 4}>{int(t)}</text>
      {/each}
      <path class="line rv-x" style:--rv-d="200ms" d={line} />
      {#each DEVELOPMENT as d, i}
        <circle
          class="pt rv-pop"
          class:last={d === LAST}
          style:--rv-d="{200 + i * 75}ms"
          style:transform-origin="{lx(d.year)}px {ly(d.total)}px"
          cx={lx(d.year)}
          cy={ly(d.total)}
          r={d === LAST ? 5.5 : 3.5}
        />
      {/each}
      {#each labelled as d}
        <text
          class="v rv-fade"
          style:--rv-d="1300ms"
          x={lx(d.year) + (d === FIRST ? 8 : 0)}
          y={ly(d.total) + (d === PEAK ? -12 : 22)}
          text-anchor={d === FIRST ? 'start' : d === LAST ? 'end' : 'middle'}>{int(d.total)}</text
        >
      {/each}
      {#each DEVELOPMENT.filter((d) => (LAST.year - d.year) % yearStep === 0) as d}
        <text class="yr" x={lx(d.year)} y={LH - 8}>{d.year}</text>
      {/each}
    </svg>
    <figcaption>Einwohner mit Hauptwohnsitz laut Melderegister, jeweils am {YEAR_END} Die senkrechte Achse beginnt nicht bei null.</figcaption>
  </figure>

  <details class="more">
    <summary>Alle Bezirke als Tabelle</summary>
    <table class="data">
      <thead>
        <tr><th>Bezirk</th><th class="n">{STAND}</th><th class="n">Frauen</th><th class="n">Männer</th><th class="n">ein Jahr zuvor</th><th class="n">Veränderung</th></tr>
      </thead>
      <tbody>
        {#each STADTTEILE as s (s.nr)}
          <tr class="group">
            <th>Stadtteil {s.name}</th><td class="n">{int(s.total)}</td><td class="n">{int(s.women)}</td><td class="n">{int(s.men)}</td><td class="n">{int(s.prev)}</td><td class="n">{signed(s.change, int)}</td>
          </tr>
          {#each s.districts as d (d.id)}
            <tr><td>{d.name}</td><td class="n">{int(d.total)}</td><td class="n">{int(d.women)}</td><td class="n">{int(d.men)}</td><td class="n">{int(d.prev)}</td><td class="n">{signed(d.change, int)}</td></tr>
          {/each}
        {/each}
        <tr class="group">
          <th>Stadt insgesamt</th><td class="n">{int(TOTAL)}</td><td class="n">{int(TOTAL_2025.weiblich)}</td><td class="n">{int(TOTAL_2025.mannlich)}</td><td class="n">{int(TOTAL_2024.gesamt)}</td><td class="n">{signed(CHANGE, int)}</td>
        </tr>
      </tbody>
    </table>
    <p class="source">
      Die Stadt ordnet jeden statistischen Bezirk über seine Kennnummer einem Stadtteil zu (die erste Ziffer). Frauen und Männer ergeben nicht immer die
      Gesamtzahl, weil das Melderegister auch „divers“ und „ohne Angabe“ kennt.
    </p>
    <table class="data">
      <thead><tr><th>Jahr ({YEAR_END})</th><th class="n">Einwohner</th></tr></thead>
      <tbody>
        {#each [...DEVELOPMENT].reverse() as d}
          <tr><td>{d.year}</td><td class="n">{int(d.total)}</td></tr>
        {/each}
      </tbody>
    </table>
  </details>

  <Source ids={['gv-bevoelkerungsdaten_31-12-2025', 'bevoelkerungsdaten-31-12-2024', 'grevenbroich-bevoelkerungsentwicklung', 'stadtteile_grevenbroich']}>
    {#snippet extra()}
      Die amtliche Einwohnerzahl des Landesamts IT.NRW beruht auf dem Zensus 2022 und liegt niedriger als die Zahl des Melderegisters:
      <a href="https://statistik.nrw/sites/default/files/municipalprofiles/l05162008.pdf">Kommunalprofil Grevenbroich</a>.
    {/snippet}
  </Source>
</section>

<style>
  .layout {
    display: grid;
    gap: 1.5rem 2.5rem;
    margin-top: 1.5rem;
  }
  @media (min-width: 52rem) {
    .layout {
      grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
      align-items: start;
    }
  }
  figure {
    margin: 0;
  }
  .map svg {
    display: block;
    width: 100%;
    max-width: 34rem;
    height: auto;
    margin-inline: auto;
    touch-action: manipulation;
  }
  .area {
    fill: #dfe8ea;
    stroke: var(--paper);
    stroke-width: 2;
    cursor: pointer;
    transition: fill 0.25s;
  }
  .area.on {
    fill: #c3d9e4;
    stroke: var(--ink);
  }
  .dot {
    cursor: pointer;
  }
  .dot circle {
    fill: var(--people);
    fill-opacity: 0.88;
    stroke: var(--paper);
    stroke-width: 1.5;
    transition:
      fill-opacity 0.25s,
      stroke 0.25s;
  }
  svg.picked .dot:not(.on) circle {
    fill-opacity: 0.45;
  }
  .dot.on circle {
    fill-opacity: 1;
    stroke: var(--ink);
    stroke-width: 3;
  }
  .name {
    font-family: var(--display);
    font-size: 17px;
    font-weight: 600;
    fill: var(--ink);
    paint-order: stroke;
    stroke: var(--paper);
    stroke-width: 4px;
    stroke-linejoin: round;
    pointer-events: none;
  }
  @media (max-width: 30rem) {
    .name {
      font-size: 21px;
    }
  }
  .name.on {
    font-weight: 800;
  }
  figcaption {
    font-size: 0.85rem;
    color: var(--muted);
    margin-top: 0.4rem;
  }

  .panel {
    min-height: 20rem;
  }
  .big {
    font-family: var(--display);
    font-size: 1.3rem;
    line-height: 1.2;
    font-weight: 600;
    margin-bottom: 0.3rem;
  }
  .big .n {
    display: block;
    font-size: clamp(2.8rem, 9vw, 3.6rem);
    font-weight: 800;
    letter-spacing: -0.03em;
    line-height: 1;
    margin-bottom: 0.1em;
  }
  .delta {
    color: var(--muted);
    margin-bottom: 1rem;
  }
  .back {
    border: 0;
    background: none;
    padding: 0.2rem 0;
    margin-bottom: 0.6rem;
    color: var(--accent-ink);
    font-weight: 700;
    cursor: pointer;
  }
  .bars {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.35rem;
  }
  .pick {
    display: block;
    text-align: left;
    border: 0;
    background: none;
    padding: 0.3rem 0.4rem;
    margin-inline: -0.4rem;
    width: calc(100% + 0.8rem);
    border-radius: 0.35rem;
    cursor: pointer;
  }
  .pick:hover,
  .pick.on {
    background: rgba(29, 111, 153, 0.09);
  }
  .row {
    display: flex;
    align-items: baseline;
    gap: 0.6rem;
    font-size: 0.95rem;
  }
  .lbl {
    flex: 1;
    font-weight: 600;
  }
  .pick .lbl::after {
    content: ' ›';
    color: var(--muted);
  }
  .val {
    font-variant-numeric: tabular-nums;
    font-weight: 700;
  }
  .chg {
    font-variant-numeric: tabular-nums;
    font-size: 0.82rem;
    color: var(--muted);
    min-width: 3.6em;
    text-align: right;
  }
  .chg.up::before {
    content: '▲ ';
    font-size: 0.7em;
  }
  .chg.down::before {
    content: '▼ ';
    font-size: 0.7em;
  }
  .track {
    display: block;
    height: 0.6rem;
    margin-top: 0.15rem;
    background: rgba(23, 38, 43, 0.07);
    border-radius: 2px;
  }
  .fill {
    display: block;
    height: 100%;
    background: var(--people);
    border-radius: 2px;
  }
  .aside {
    font-size: 0.85rem;
    color: var(--muted);
    margin: 0.15rem 0 0;
  }
  .note {
    font-size: 0.85rem;
    color: var(--muted);
    margin-top: 1rem;
  }

  .trend {
    margin: 3rem auto 0;
  }
  .trend p {
    max-width: var(--measure);
  }
  .trend svg {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
  }
  .grid {
    stroke: var(--rule);
  }
  .tick {
    font-size: 12px;
    fill: var(--muted);
    text-anchor: end;
  }
  .line {
    fill: none;
    stroke: var(--people);
    stroke-width: 2.5;
    stroke-linejoin: round;
  }
  .pt {
    fill: var(--people);
    stroke: var(--paper);
    stroke-width: 1.5;
  }
  .pt.last {
    fill: var(--ink);
  }
  .v {
    font-size: 13px;
    font-weight: 700;
    fill: var(--ink);
    paint-order: stroke;
    stroke: var(--paper);
    stroke-width: 4px;
  }
  .yr {
    font-size: 12px;
    fill: var(--muted);
    text-anchor: middle;
  }
  tr.group th,
  tr.group td {
    font-weight: 700;
    padding-top: 0.7em;
  }
</style>
