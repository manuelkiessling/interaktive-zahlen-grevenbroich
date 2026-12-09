<script lang="ts">
  import { ACCIDENTS, PARTIES, PARTY_COUNTS, TOTAL, KILLED, SEVERE, LIGHT, YEAR, MONTHS, WEEKDAYS, MIN_FOR_PATTERN, type Accident, type Party, withParty, byHour, busiest, count, alsoWith } from './Unfaelle.data';
  import { int, pct } from '../lib/format';
  import { townMap, labelSpots } from '../lib/townmap';
  import Source from '../lib/Source.svelte';
  import { reveal } from '../lib/reveal';

  let party = $state<Party | null>(null);
  let picked = $state<Accident | null>(null);
  let hovered = $state<Accident | null>(null);

  const list = $derived(withParty(party));
  const sel = $derived(party ? PARTIES.find((p) => p.id === party)! : null);
  const hours = $derived(byHour(list));
  const peak = $derived(busiest(list));
  const shown = $derived(hovered ?? picked);
  /** for a single kind of road user: the kind that was most often involved as well */
  const partner = $derived.by(() => {
    if (!party) return null;
    const others = PARTIES.filter((p) => p.id !== party).map((p) => ({ ...p, n: alsoWith(list, p.id) }));
    return others.reduce((a, b) => (b.n > a.n ? b : a));
  });
  const partyLabel = (id: Party) => PARTIES.find((p) => p.id === id)!.label;
  const choose = (p: Party | null) => {
    party = p;
    picked = null;
  };

  // ---- map (SVG units)
  const M = townMap(520, 10);
  const R = 4.6;
  const D = 6.6;
  const LABELS = labelSpots(M, ACCIDENTS.map((a) => ({ x: M.x(a.lon), y: M.y(a.lat) })), 8.6, 16);
  const matches = (a: Accident) => !party || a.parties.includes(party);
  // dimmed dots at the bottom, then light, then severe on top
  const layer = (a: Accident) => (!matches(a) ? 0 : a.category === 'light' ? 1 : 2);
  const ordered = $derived([...ACCIDENTS].sort((a, b) => layer(a) - layer(b)));
  let mapSvg: SVGSVGElement;
  /** the nearest matching accident to the pointer, within reach of a finger */
  const nearestAt = (ev: PointerEvent | MouseEvent) => {
    const r = mapSvg.getBoundingClientRect();
    const k = M.w / r.width;
    const px = (ev.clientX - r.left) * k;
    const py = (ev.clientY - r.top) * k;
    let best: Accident | null = null;
    let bd = ('pointerType' in ev && ev.pointerType === 'mouse' ? 10 : 22) ** 2;
    for (const a of ACCIDENTS) {
      if (!matches(a)) continue;
      const d = (M.x(a.lon) - px) ** 2 + (M.y(a.lat) - py) ** 2;
      if (d < bd) {
        bd = d;
        best = a;
      }
    }
    return best;
  };

  // ---- hour chart (real pixels, so the labels stay readable on a phone)
  let cw = $state(0);
  const W = $derived(Math.max(cw, 280));
  const H = 190;
  const T = 34;
  const B = 22;
  const ALL_HOURS = byHour(ACCIDENTS);
  const HOUR_MAX = Math.max(...ALL_HOURS.map((h) => h.n));
  const bw = $derived(W / 24);
  const sy = (n: number) => ((H - T - B) * n) / HOUR_MAX;
  // above the tallest column under the bracket (the grey outlines of all accidents included)
  const peakTop = $derived(H - B - sy(Math.max(...(party ? ALL_HOURS : hours).slice(peak.from, peak.to).map((h) => h.n))) - 8);

  const severity = (a: Accident) => (a.category === 'killed' ? 'Getötete' : a.category === 'severe' ? 'Schwerverletzte' : 'Leichtverletzte');
</script>

<section class="story" id="unfaelle" aria-labelledby="unfaelle-h">
  <h2 id="unfaelle-h">Wann und wo passieren Unfälle mit Verletzten?</h2>
  <p class="lead">
    <strong>{int(TOTAL)}</strong> Verkehrsunfälle, bei denen jemand verletzt wurde, hat die Polizei {YEAR} in Grevenbroich aufgenommen. Bei
    <strong>{int(SEVERE)}</strong> wurde mindestens ein Mensch schwer verletzt, bei <strong>{int(LIGHT)}</strong> leicht.
    {#if KILLED === 0}Unfälle mit Toten enthalten die Daten für {YEAR} keine.{:else}Bei {int(KILLED)} kam jemand ums Leben.{/if}
  </p>

  <div class="wide">
    <div class="filter" role="group" aria-label="Nur Unfälle zeigen, an denen beteiligt war:">
      <span class="fl" aria-hidden="true">Beteiligt:</span>
      <button type="button" class="chip" aria-pressed={party === null} onclick={() => choose(null)}>
        <span class="cl">alle</span><span class="cn">{int(TOTAL)}</span>
        <span class="cb" style:width="100%"></span>
      </button>
      {#each PARTY_COUNTS as p}
        <button type="button" class="chip" aria-pressed={party === p.id} onclick={() => choose(party === p.id ? null : p.id)}>
          <span class="cl">{p.label}</span><span class="cn">{int(p.n)}</span>
          <span class="cb" style:width="{(100 * p.n) / TOTAL}%"></span>
        </button>
      {/each}
    </div>

    <div class="grid">
      <figure class="mapfig">
        <ul class="legend" aria-label="Zeichenerklärung">
          <li><svg class="key" viewBox="-8 -8 16 16" aria-hidden="true"><path class="sev" d="M0,-{D}L{D},0L0,{D}L-{D},0Z" /></svg> mit Schwerverletzten</li>
          <li><svg class="key" viewBox="-8 -8 16 16" aria-hidden="true"><circle class="lig" r={R} /></svg> mit Leichtverletzten</li>
          {#if party}<li><svg class="key" viewBox="-8 -8 16 16" aria-hidden="true"><circle class="off" r={R - 1.2} /></svg> übrige Unfälle</li>{/if}
        </ul>
        <!-- pointing at a dot shows its details; keyboard users find every accident in the table below -->
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
        <svg
          class="map"
          use:reveal
          bind:this={mapSvg}
          viewBox="0 0 {M.w} {M.h}"
          role="img"
          aria-label="Karte der Stadtteile mit {int(list.length)} Unfällen{sel ? ` mit ${sel.with}` : ''}. Alle Unfälle stehen in der Tabelle darunter."
          onpointermove={(e) => (hovered = e.pointerType === 'mouse' ? nearestAt(e) : null)}
          onpointerleave={() => (hovered = null)}
          onclick={(e) => (picked = nearestAt(e))}
        >
          {#each M.areas as a}
            <path class="area rv-fade" d={a.d} />
          {/each}
          {#each ordered as a (a.id)}
            {@const x = M.x(a.lon)}
            {@const y = M.y(a.lat)}
            {#if !matches(a)}
              <circle class="dot off" cx={x} cy={y} r={R - 1.2} />
            {:else if a.category === 'light'}
              <circle class="dot lig rv-pop" style:--rv-d="{500 + a.hour * 70}ms" cx={x} cy={y} r={R} />
            {:else}
              <path class="dot sev rv-pop" style:--rv-d="{500 + a.hour * 70}ms" d="M{x},{y - D}L{x + D},{y}L{x},{y + D}L{x - D},{y}Z" />
            {/if}
          {/each}
          {#each LABELS as l}
            <text class="aname rv-fade" style:--rv-d="300ms" x={l.x} y={l.y}>{l.name}</text>
          {/each}
          {#if shown}
            <circle class="ring" cx={M.x(shown.lon)} cy={M.y(shown.lat)} r={D + 5} />
          {/if}
        </svg>
        <figcaption>Tippen Sie auf einen Punkt.</figcaption>
      </figure>

      <div class="side">
        <p class="big" aria-live="polite">
          <span class="n">{int(list.length)}</span>
          {#if sel}
            Unfälle mit {sel.with}, {pct(list.length, TOTAL)} aller Unfälle mit Verletzten. Bei {int(count(list, 'severe') + count(list, 'killed'))} davon gab es
            Schwerverletzte.
          {:else}
            Unfälle mit Verletzten im Jahr {YEAR}
          {/if}
        </p>
        {#if sel && partner && partner.n > 0}
          <p class="note">Am häufigsten war außerdem beteiligt: {partner.label} ({int(partner.n)}-mal).</p>
        {/if}

        <div class="info" aria-live="polite">
          {#if shown}
            <p class="when">{MONTHS[shown.month - 1]}, {WEEKDAYS[shown.weekday]}, {shown.hour}–{shown.hour + 1} Uhr</p>
            <p>
              {shown.stadtteil} · <span class="sevt">{severity(shown)}</span><br />
              {shown.kind}<br />
              Beteiligt: {shown.parties.map(partyLabel).join(', ') || 'keine Angabe'}<br />
              {shown.light}{shown.wet ? ', Fahrbahn nass' : ''}
            </p>
          {:else}
            <p class="hint">Die Polizei gibt für jeden Unfall Monat, Wochentag und Stunde an, nicht das genaue Datum.</p>
          {/if}
        </div>

        <figure class="hours" bind:clientWidth={cw}>
          <h3>Zu welcher Uhrzeit?</h3>
          <svg
            use:reveal
            width={W}
            height={H}
            viewBox="0 0 {W} {H}"
            role="img"
            aria-label="Unfälle {sel ? `mit ${sel.with} ` : ''}je Stunde des Tages. Die Zahlen stehen in der Tabelle darunter."
          >
            {#if party}
              {#each ALL_HOURS as h}
                <rect class="ghost" x={h.hour * bw + 1.5} y={H - B - sy(h.n)} width={bw - 3} height={sy(h.n)} rx="1.5" />
              {/each}
            {/if}
            {#each hours as h}
              <g class="rv-y" style:--rv-d="{h.hour * 45}ms">
                <rect class="sev" x={h.hour * bw + 1.5} y={H - B - sy(h.severe)} width={bw - 3} height={sy(h.severe)} />
                <rect class="lig" x={h.hour * bw + 1.5} y={H - B - sy(h.n)} width={bw - 3} height={sy(h.light)} />
              </g>
            {/each}
            <line class="base" x1="0" x2={W} y1={H - B} y2={H - B} />
            {#each [0, 6, 12, 18] as t}
              <text class="tick" x={t * bw + 2} y={H - 6}>{t} Uhr</text>
            {/each}
            {#if list.length >= MIN_FOR_PATTERN}
              <g class="rv-fade" style:--rv-d="1300ms">
                <path class="brace" d="M{peak.from * bw + 2},{peakTop + 5}V{peakTop}H{peak.to * bw - 2}V{peakTop + 5}" />
                <text class="peak" x={((peak.from + peak.to) / 2) * bw} y={peakTop - 6}>{peak.from}–{peak.to} Uhr: {int(peak.n)} von {int(list.length)}</text>
              </g>
            {/if}
          </svg>
          <figcaption>
            {#if list.length < MIN_FOR_PATTERN}
              Bei so wenigen Unfällen lässt sich aus der Uhrzeit kein Muster ablesen.
            {:else}
              Unten in Orange: Unfälle mit Schwerverletzten, darüber in Blau: mit Leichtverletzten.{#if party}{' '}Grau umrandet: alle Unfälle.{/if}
            {/if}
          </figcaption>
        </figure>
      </div>
    </div>


    <p class="caveat">
      Beteiligt heißt nicht schuld: Wer einen Unfall verursacht hat, steht nicht in diesen Daten. An einem Unfall sind oft mehrere beteiligt, deshalb
      ergeben die Zahlen oben zusammen mehr als {int(TOTAL)}. Die Daten umfassen nur ein Jahr und nur Unfälle, bei denen jemand verletzt wurde und die
      Polizei kam; Unfälle mit Blechschaden fehlen.
    </p>
  </div>

  <details class="more">
    <summary>Uhrzeiten als Tabelle{sel ? ` (Unfälle mit ${sel.with})` : ''}</summary>
    <table class="data">
      <thead><tr><th>Stunde</th><th class="n">Unfälle</th><th class="n">mit Schwerverletzten</th><th class="n">mit Leichtverletzten</th></tr></thead>
      <tbody>
        {#each hours as h}
          <tr><td>{h.hour}–{h.hour + 1} Uhr</td><td class="n">{int(h.n)}</td><td class="n">{int(h.severe)}</td><td class="n">{int(h.light)}</td></tr>
        {/each}
      </tbody>
    </table>
  </details>
  <details class="more">
    <summary>Alle {int(list.length)} Unfälle{sel ? ` mit ${sel.with}` : ''} als Tabelle</summary>
    <div class="scroll">
      <table class="data">
        <thead><tr><th>Monat</th><th>Tag, Uhrzeit</th><th>Stadtteil</th><th>Folgen</th><th>Art</th><th>Beteiligt</th></tr></thead>
        <tbody>
          {#each [...list].sort((a, b) => a.month - b.month || a.weekday - b.weekday || a.hour - b.hour) as a}
            <tr>
              <td>{MONTHS[a.month - 1]}</td>
              <td>{WEEKDAYS[a.weekday]}, {a.hour}–{a.hour + 1} Uhr</td>
              <td>{a.stadtteil}</td>
              <td>{severity(a)}</td>
              <td>{a.kind}</td>
              <td>{a.parties.map(partyLabel).join(', ')}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </details>

  <Source ids={['grevenbroich-2021-unfallatlas', 'stadtteile_grevenbroich']} />
</section>

<style>
  .filter {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: stretch;
    margin: 1.6rem 0 1.2rem;
  }
  .fl {
    font-weight: 700;
    align-self: center;
    margin-right: 0.2rem;
  }
  .chip {
    position: relative;
    display: inline-flex;
    align-items: baseline;
    gap: 0.5em;
    border: 2px solid var(--ink);
    background: var(--paper);
    border-radius: 0.5rem;
    padding: 0.4em 0.75em 0.55em;
    cursor: pointer;
    line-height: 1.2;
    overflow: hidden;
  }
  .chip:hover {
    background: #f6f9fa;
  }
  .chip[aria-pressed='true'] {
    background: var(--ink);
    color: var(--paper);
  }
  .cn {
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  /* the bar along the bottom edge of each button: its share of all accidents */
  .cb {
    position: absolute;
    left: 0;
    bottom: 0;
    height: 4px;
    background: var(--muted);
  }
  .chip[aria-pressed='true'] .cb {
    background: var(--paper);
  }

  .grid {
    display: grid;
    gap: 1rem 2.5rem;
  }
  @media (min-width: 52rem) {
    .grid {
      grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
      align-items: start;
    }
  }
  figure {
    margin: 0;
  }
  .legend {
    list-style: none;
    padding: 0;
    margin: 0 0 0.4rem;
    display: flex;
    flex-wrap: wrap;
    gap: 0.2rem 1.2rem;
    font-size: 0.9rem;
  }
  .key {
    width: 1em;
    height: 1em;
    vertical-align: -0.12em;
    overflow: visible;
  }
  .map {
    display: block;
    width: 100%;
    height: auto;
    cursor: pointer;
    touch-action: manipulation;
  }
  .area {
    fill: var(--paper);
    stroke: #9aaab0;
    stroke-width: 1;
  }
  .aname {
    font-size: 15px;
    font-weight: 700;
    fill: var(--muted);
    text-anchor: middle;
    dominant-baseline: middle;
    paint-order: stroke;
    stroke: var(--paper);
    stroke-width: 3px;
  }
  .dot {
    transform-box: fill-box;
    transform-origin: center;
  }
  .sev {
    fill: var(--place);
    stroke: var(--paper);
    stroke-width: 1.2;
  }
  .lig {
    fill: var(--people);
    stroke: var(--paper);
    stroke-width: 1.2;
  }
  .off {
    fill: #b5c2c6;
  }
  .ring {
    fill: none;
    stroke: var(--ink);
    stroke-width: 2;
  }
  figcaption {
    font-size: 0.85rem;
    color: var(--muted);
    margin-top: 0.4rem;
  }

  .big {
    font-family: var(--display);
    font-size: 1.3rem;
    font-weight: 600;
    line-height: 1.25;
    margin: 0.4rem 0 0.6rem;
  }
  .big .n {
    display: block;
    font-size: clamp(3.2rem, 10vw, 4.6rem);
    font-weight: 800;
    letter-spacing: -0.03em;
    line-height: 1;
  }
  .note {
    color: var(--muted);
  }
  .info {
    border-top: 1px solid var(--rule);
    margin-top: 1rem;
    padding-top: 0.8rem;
    min-height: 8.5rem;
  }
  .info p {
    margin-bottom: 0.3em;
  }
  .when {
    font-weight: 700;
    font-size: 1.1rem;
  }
  .sevt {
    font-weight: 700;
  }
  .hint {
    color: var(--muted);
    font-size: 0.95rem;
  }

  .hours {
    margin-top: 2rem;
  }
  .hours h3 {
    font-size: 1.3rem;
    margin: 0 0 0.6rem;
  }
  .hours svg {
    display: block;
    overflow: visible;
  }
  .hours rect.sev,
  .hours rect.lig {
    stroke: none;
  }
  .ghost {
    fill: none;
    stroke: #9aaab0;
    stroke-width: 1;
  }
  .base {
    stroke: var(--muted);
  }
  .tick {
    font-size: 12px;
    fill: var(--muted);
  }
  .brace {
    fill: none;
    stroke: var(--ink);
    stroke-width: 1.3;
  }
  .peak {
    font-size: 13px;
    font-weight: 700;
    fill: var(--ink);
    text-anchor: middle;
  }
  .caveat {
    font-size: 0.92rem;
    color: var(--muted);
    max-width: var(--measure);
    margin-top: 1.4rem;
  }
  .scroll {
    overflow-x: auto;
  }
</style>
