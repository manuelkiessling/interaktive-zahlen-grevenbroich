<script lang="ts">
  import {
    FESTE,
    FEST_YEAR,
    SEASON,
    SCHUETZENFESTE,
    MONTHS_SHORT,
    MARTIN,
    MARTIN_DAYS,
    MARTIN_UNDATED,
    MARTIN_YEAR,
    KARNEVAL,
    VEREINE,
    ORTE,
    ordenFor,
    daysBetween,
    dayShort,
    rangeLong,
    rangeShort,
    isoToday,
    type Fest,
  } from './Feste.data';
  import { int } from '../lib/format';
  import Source from '../lib/Source.svelte';
  import { reveal } from '../lib/reveal';

  const today = isoToday();
  const next = FESTE.find((f) => f.end >= today) ?? null;
  const martinPast = MARTIN_DAYS[MARTIN_DAYS.length - 1].iso < today;

  let sel = $state('');
  const pickRow = (f: Fest) => (sel = sel === f.ort ? '' : f.ort);

  const fests = $derived(FESTE.filter((f) => f.ort === sel));
  const martins = $derived(MARTIN.filter((m) => m.ort === sel));
  const zuege = $derived(KARNEVAL.filter((k) => k.ort === sel));
  const clubs = $derived(VEREINE.filter((v) => v.ort === sel));
  const orden = $derived(ordenFor(sel));

  // festival chart, drawn in screen pixels (the SVG is exactly as wide as its box)
  let w = $state(640);
  const narrow = $derived(w < 560);
  const LW = $derived(narrow ? 108 : 170);
  const RH = 30;
  const TOP = 26;
  const H = TOP + FESTE.length * RH + 4;
  const px = $derived((w - LW - 4) / SEASON.days);
  const x = (iso: string) => LW + daysBetween(SEASON.from, iso) * px;
  const rowY = (i: number) => TOP + i * RH;
  const todayIn = today >= SEASON.from && today <= SEASON.to;

  let svg: SVGSVGElement;
  const rowAt = (ev: MouseEvent) => {
    const r = svg.getBoundingClientRect();
    const i = Math.floor((ev.clientY - r.top - TOP) / RH);
    return i >= 0 && i < FESTE.length ? FESTE[i] : null;
  };
</script>

<section class="story" id="feste" aria-labelledby="feste-h">
  <h2 id="feste-h">Wann ist wo Kirmes?</h2>
  <p class="lead">
    {int(FESTE.length)} Feste stehen im Kalender der Stadt für {FEST_YEAR}, {int(SCHUETZENFESTE.length)} davon sind Schützenfeste.
    {#if next}
      Als Nächstes: {next.kind} in {next.ort}, {rangeLong(next.start, next.end)}.
    {/if}
  </p>

  <div class="wide pickbar">
    <label for="fe-ort">Mein Ort</label>
    <select id="fe-ort" bind:value={sel}>
      <option value="">alle Orte</option>
      {#each ORTE as o (o)}<option value={o}>{o}</option>{/each}
    </select>
    {#if sel}<button class="btn" type="button" onclick={() => (sel = '')}>alle zeigen</button>{/if}
  </div>

  <figure class="wide chart" bind:clientWidth={w}>
    <p class="key">Ohne Zusatz: Schützenfest. Tippen Sie auf eine Zeile, um den Ort zu wählen.</p>
    <!-- tapping a row is a shortcut for mouse and touch; keyboard users choose the place in the field above -->
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
    <svg
      use:reveal
      bind:this={svg}
      width={w}
      height={H}
      viewBox="0 0 {w} {H}"
      role="img"
      aria-label="Festkalender {FEST_YEAR}: {int(FESTE.length)} Volks- und Heimatfeste von {MONTHS_SHORT[SEASON.months[0].m]} bis {MONTHS_SHORT[
        SEASON.months[SEASON.months.length - 1].m
      ]}, je Ort ein Balken über die Festtage. Alle Termine stehen in der Tabelle darunter."
      onclick={(e) => {
        const f = rowAt(e);
        if (f) pickRow(f);
      }}
      class:picked={sel !== ''}
    >
      {#each SEASON.months as m, i}
        <line class="grid" x1={x(m.iso)} x2={x(m.iso)} y1="4" y2={H} />
        <text class="mon rv-fade" style:--rv-d="{i * 60}ms" x={x(m.iso) + 4} y="16">{MONTHS_SHORT[m.m]}</text>
      {/each}
      {#if todayIn}
        <line class="today" x1={x(today)} x2={x(today)} y1={TOP - 6} y2={H} />
      {/if}
      {#each FESTE as f, i (f.ort + f.kind)}
        {@const y0 = rowY(i)}
        {@const x1 = x(f.start)}
        {@const x2 = x(f.end) + px}
        {@const right = x2 + 70 < w}
        <g class="row" class:on={f.ort === sel} class:past={f.end < today}>
          <rect class="hit" x="0" y={y0} width={w} height={RH} />
          {#if narrow && f.kind !== 'Schützenfest'}
            <text class="name rv-fade" style:--rv-d="{200 + i * 40}ms" x={LW - 10} y={y0 + RH / 2 - 1}>{f.ort}</text>
            <text class="kind rv-fade" style:--rv-d="{200 + i * 40}ms" x={LW - 10} y={y0 + RH / 2 + 11}>{f.kind}</text>
          {:else}
            <text class="name rv-fade" style:--rv-d="{200 + i * 40}ms" x={LW - 10} y={y0 + RH / 2 + 5}>{f.ort}</text>
          {/if}
          <line class="guide rv-fade" style:--rv-d="{300 + i * 40}ms" x1={LW - 4} x2={x1 - 3} y1={y0 + RH / 2} y2={y0 + RH / 2} />
          <rect class="bar rv-pop" style:--rv-d="{300 + i * 40}ms" x={x1} y={y0 + 7} width={Math.max(x2 - x1, 5)} height={RH - 14} rx="3" />
          <text class="d rv-fade" style:--rv-d="{700 + i * 40}ms" x={right ? x2 + 6 : x1 - 6} y={y0 + RH / 2 + 4} text-anchor={right ? 'start' : 'end'}>
            {narrow ? rangeShort(f.start, f.end) : `${f.kind !== 'Schützenfest' ? f.kind + ', ' : ''}${rangeShort(f.start, f.end)}`}
          </text>
        </g>
      {/each}
    </svg>
    <figcaption>
      Termine laut Festkalender der Stadt; maßgeblich sind die Angaben der Vereine.
    </figcaption>
  </figure>

  {#if sel}
    <div class="wide ortinfo" aria-live="polite">
      <dl>
        <div>
          <dt>Fest {FEST_YEAR}</dt>
          <dd>
            {#each fests as f (f.kind)}
              <p>
                <strong>{f.kind}</strong>, {rangeLong(f.start, f.end)}{f.end < today ? ' (vorbei)' : ''}.
                <a href={f.url}>Website des Veranstalters</a>
              </p>
            {:else}
              <p>Im Festkalender der Stadt steht für {sel} kein eigenes Fest.</p>
            {/each}
          </dd>
        </div>
        <div>
          <dt>Sankt Martin {MARTIN_YEAR}{martinPast ? ', vorbei' : ''}</dt>
          <dd>
            {#each martins as m}
              <p>
                {m.date ? `${dayShort(m.date)}, ` : 'Datum fehlt, '}{m.time ? `${m.time} Uhr, ` : ''}{m.place}
                <span class="by">({m.by}{m.parade ? '' : ', ohne Umzug'}{m.fire ? ', mit Martinsfeuer' : ''})</span>
              </p>
            {:else}
              <p>Kein Martinszug in der Liste.</p>
            {/each}
          </dd>
        </div>
        {#if zuege.length}
          <div>
            <dt>Karnevalszug {zuege[0].date.slice(0, 4)}, vorbei</dt>
            <dd>
              {#each zuege as k}
                <p>{k.name}, {dayShort(k.date)}, {k.time} Uhr{k.place ? `, ab ${k.place}` : ''}</p>
              {/each}
            </dd>
          </div>
        {/if}
        <div>
          <dt>Brauchtumsvereine</dt>
          <dd>
            {#each clubs as c}<p>{c.name}</p>{:else}<p>Keiner in der Liste der Stadt.</p>{/each}
          </dd>
        </div>
        {#if orden.length}
          <div>
            <dt>Liste der Stadtschützenorden</dt>
            <dd>
              <p>
                Einträge zum Fest in {sel}:
                {orden.map((o) => (o.n > 1 ? `${o.year} (${o.n}-mal)` : String(o.year))).join(', ')}.
              </p>
            </dd>
          </div>
        {/if}
      </dl>
    </div>
  {/if}

  <details class="more">
    <summary>Als Tabelle</summary>
    <table class="data">
      <thead><tr><th>Ort</th><th>Fest</th><th>Termin {FEST_YEAR}</th></tr></thead>
      <tbody>
        {#each FESTE as f (f.ort + f.kind)}
          <tr><td>{f.ort}</td><td>{f.kind}</td><td>{rangeLong(f.start, f.end)}</td></tr>
        {/each}
      </tbody>
    </table>
  </details>

  <h3>Sankt Martin {MARTIN_YEAR}{martinPast ? ': So lagen die Termine' : ''}</h3>
  <ol class="days" aria-label="Martinszüge {MARTIN_YEAR} nach Tagen">
    {#each MARTIN_DAYS as d (d.iso)}
      <li class:empty={!d.list.length} class:past={d.iso < today}>
        <span class="dl">{dayShort(d.iso)}</span>
        <span class="chips">
          {#each d.list as m}
            <span class="chip" class:on={m.ort === sel}>
              <span class="t">{m.time ?? ''}</span>
              {m.ort}
              {#if m.parade}<span class="ic zug" title="mit Umzug"></span><span class="visually-hidden">, mit Umzug</span>{/if}
              {#if m.fire}<span class="ic feuer" title="mit Martinsfeuer"></span><span class="visually-hidden">, mit Martinsfeuer</span>{/if}
            </span>
          {/each}
        </span>
      </li>
    {/each}
  </ol>
  <p class="legend">
    <span><span class="ic zug"></span> mit Umzug</span>
    <span><span class="ic feuer"></span> mit Martinsfeuer</span>
  </p>
  {#if MARTIN_UNDATED.length}
    <p class="small">
      Ohne Datum in der Liste: {MARTIN_UNDATED.map((m) => `${m.by} (${m.ort})`).join(', ')}.
    </p>
  {/if}
  <p class="small">Die Liste gibt die Angaben der Veranstalter wieder, Stand siehe Quelle.</p>

  <details class="more">
    <summary>Martinszüge und Karnevalszüge als Tabelle</summary>
    <table class="data">
      <thead><tr><th>Tag</th><th>Ort</th><th>Veranstalter, Aufstellort</th></tr></thead>
      <tbody>
        {#each MARTIN as m}
          <tr>
            <td>{m.date ? dayShort(m.date) : '–'}{m.time ? `, ${m.time}` : ''}</td>
            <td>{m.ort}</td>
            <td>{m.by}; {m.place}{m.parade ? '' : '; ohne Umzug'}{m.fire ? '' : '; ohne Martinsfeuer'}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    <table class="data karneval">
      <thead><tr><th>Karneval {KARNEVAL[0].date.slice(0, 4)}</th><th>Ort</th><th>Zug, Treffpunkt</th></tr></thead>
      <tbody>
        {#each KARNEVAL as k}
          <tr><td>{dayShort(k.date)}, {k.time}</td><td>{k.label}</td><td>{k.name}{k.place ? `; ${k.place}` : ''}</td></tr>
        {/each}
      </tbody>
    </table>
  </details>

  <Source
    ids={[
      'grevenbroich-volks-und-heimatfeste-2027',
      'grevenbroich-sankt-martinsumzuege-2026',
      'rhein-kreis-neuss-ueberblick-karnevalsumzuege',
      'grevenbroich-brauchtumsvereine',
      'grevenbroich-stadtschuetzenorden',
    ]}
  />
</section>

<style>
  .pickbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.8rem;
    margin-top: 1.2rem;
  }
  .pickbar label {
    font-family: var(--display);
    font-weight: 700;
    font-size: 1.15rem;
  }
  select {
    font: inherit;
    font-size: 1.05rem;
    padding: 0.4em 0.6em;
    border: 2px solid var(--ink);
    border-radius: 0.5rem;
    background: var(--paper);
    color: var(--ink);
    min-width: 12rem;
  }
  .ortinfo {
    margin: 1.4rem auto 0;
    border-left: 6px solid var(--place);
    padding: 0.2rem 0 0.2rem 0.9rem;
  }
  .ortinfo dl {
    margin: 0;
    display: grid;
    gap: 0.7rem 2rem;
    grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
  }
  .ortinfo dt {
    font-size: 0.8rem;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .ortinfo dd {
    margin: 0;
  }
  .ortinfo dd p {
    margin: 0.1rem 0 0.25rem;
  }
  .by {
    color: var(--muted);
    font-size: 0.92rem;
  }
  .chart {
    margin: 1.4rem auto 0;
  }
  .key {
    font-size: 0.88rem;
    color: var(--muted);
    margin-bottom: 0.3rem;
  }
  svg {
    display: block;
    overflow: visible;
    cursor: pointer;
  }
  .guide {
    stroke: var(--rule);
    stroke-dasharray: 1 3;
  }
  .grid {
    stroke: var(--rule);
  }
  .mon {
    font-size: 12px;
    font-weight: 600;
    fill: var(--muted);
  }
  .today {
    stroke: var(--ink);
    stroke-dasharray: 3 3;
  }
  .hit {
    fill: transparent;
  }
  .row.on .hit {
    fill: var(--ink);
    opacity: 0.07;
  }
  .name {
    font-size: 14px;
    font-weight: 600;
    fill: var(--ink);
    text-anchor: end;
  }
  .kind {
    font-size: 11px;
    fill: var(--muted);
    text-anchor: end;
  }
  .bar {
    fill: var(--place);
    transform-box: fill-box;
    transform-origin: center;
  }
  .d {
    font-size: 12px;
    fill: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .row.past .bar {
    fill: var(--rule);
  }
  .picked .row:not(.on) {
    opacity: 0.32;
  }
  .row.on .name,
  .row.on .d {
    font-weight: 800;
    fill: var(--ink);
  }
  .row {
    transition: opacity 0.3s ease;
  }
  figcaption {
    font-size: 0.85rem;
    color: var(--muted);
    margin-top: 0.5rem;
  }
  h3 {
    font-size: 1.35rem;
  }
  .days {
    list-style: none;
    padding: 0;
    margin: 0.8rem auto 0;
  }
  .days li {
    display: grid;
    grid-template-columns: 4.6rem 1fr;
    gap: 0.6rem;
    align-items: baseline;
    padding: 0.35rem 0;
    border-top: 1px solid var(--rule);
  }
  .days li.empty {
    color: var(--muted);
  }
  .dl {
    white-space: nowrap;
    font-family: var(--display);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem 1.1rem;
  }
  .chip {
    white-space: nowrap;
  }
  @media (max-width: 34rem) {
    .days li {
      grid-template-columns: 4.5rem 1fr;
      gap: 0.4rem;
    }
    .chips {
      gap: 0.15rem 0.8rem;
      font-size: 0.92rem;
    }
  }
  .chip .t {
    color: var(--muted);
    font-size: 0.85rem;
    font-variant-numeric: tabular-nums;
    margin-right: 0.15em;
  }
  .chip.on {
    font-weight: 800;
    background: var(--band);
    box-shadow: 0 0 0 2px var(--ink);
    border-radius: 0.2rem;
    padding: 0 0.25em;
  }
  .ic {
    display: inline-block;
    width: 0.62em;
    height: 0.62em;
    margin-left: 0.2em;
    vertical-align: 0.02em;
  }
  .ic.zug {
    border-radius: 50%;
    background: var(--ink);
  }
  .ic.feuer {
    background: var(--place);
    clip-path: polygon(50% 0, 100% 100%, 0 100%);
    width: 0.72em;
    height: 0.72em;
  }
  .legend {
    display: flex;
    gap: 1.2rem;
    font-size: 0.88rem;
    color: var(--muted);
    margin-top: 0.5rem;
  }
  .small {
    font-size: 0.88rem;
    color: var(--muted);
  }
  .karneval {
    margin-top: 1rem;
  }
</style>
