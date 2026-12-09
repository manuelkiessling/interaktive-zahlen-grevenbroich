<script lang="ts">
  import { BIRTHS_VS_COHORT, SAME_YEAR, STAND, STAND_YEAR } from '../data';
  import { int } from '../lib/format';
  import Source from '../lib/Source.svelte';

  const now = SAME_YEAR[SAME_YEAR.length - 1];
  const prev = SAME_YEAR[0];
  const rows = BIRTHS_VS_COHORT;
  const peak = rows.reduce((a, b) => (b.births > a.births ? b : a));
  const MAXV = Math.max(...rows.map((r) => Math.max(r.births, r.cohort ?? 0)));
  const SLIDER_MAX = Math.ceil((MAXV * 1.5) / 100) * 100;

  let guess = $state(Math.round(SLIDER_MAX / 2));
  let revealed = $state(false);

  // chart geometry: one group of two columns per year
  const W = 640;
  const H = 300;
  const L = 8;
  const B = 26;
  const T = 30;
  const gw = (W - L * 2) / rows.length;
  const cw = Math.min(18, gw * 0.34);
  const sy = (v: number) => ((H - B - T) * v) / MAXV;
  const gx = (i: number) => L + i * gw + gw / 2;
  const closeIdx = rows.findIndex((r) => r.year === 2021);
</script>

<section class="story" id="geburten" aria-labelledby="geburten-h">
  <h2 id="geburten-h">Wie viele Kinder kamen {STAND_YEAR} in Grevenbroich zur Welt?</h2>

  {#if !revealed}
    <p class="lead">Schätzen Sie zuerst.</p>
    <div class="guess">
      <label for="gb-guess">Ihre Schätzung: <output for="gb-guess">{int(guess)}</output> Geburten</label>
      <input id="gb-guess" type="range" min="0" max={SLIDER_MAX} step="1" bind:value={guess} />
      <button class="btn primary" type="button" onclick={() => (revealed = true)}>Auflösen</button>
    </div>
  {:else}
    <div class="answer" aria-live="polite">
      <p class="pair">
        <span class="fig place"><span class="n">{int(now.births)}</span> Geburten hat das Standesamt Grevenbroich {now.year} beurkundet.</span>
        <span class="fig people"><span class="n">{int(now.cohort)}</span> Kinder des Jahrgangs {now.year} waren am {STAND} in Grevenbroich gemeldet.</span>
      </p>
      <p class="yours">Ihre Schätzung: {int(guess)}.</p>
      <p>
        Beides stimmt. Das Standesamt zählt Kinder, die im Stadtgebiet geboren werden, nicht Kinder, die hier zu Hause sind. Anfang Februar 2021
        hat das Elisabethkrankenhaus seine Geburtsstation geschlossen, angekündigt als vorübergehend. Seitdem beurkundet das Standesamt nur noch
        eine Handvoll Geburten im Jahr ({prev.year}: {int(prev.births)}), und fast alle Grevenbroicher Kinder kommen in Kliniken anderer Städte zur Welt.
      </p>
    </div>

    <figure class="wide chart">
      <ul class="legend" aria-hidden="true">
        <li><span class="sw place"></span>im Stadtgebiet geboren (Standesamt)</li>
        <li><span class="sw people"></span>Kinder dieses Jahrgangs, die heute in Grevenbroich leben</li>
      </ul>
      <svg viewBox="0 0 {W} {H}" role="img" aria-label="Geburten im Stadtgebiet und Kinder je Jahrgang, {rows[0].year} bis {STAND_YEAR}. Die Zahlen stehen in der Tabelle darunter.">
        <line class="base" x1={L} x2={W - L} y1={H - B} y2={H - B} />
        {#if closeIdx > 0}
          <line class="event" x1={L + closeIdx * gw} x2={L + closeIdx * gw} y1={T - 18} y2={H - B} />
          <text class="event-t" x={L + closeIdx * gw + 6} y={T - 8}>Feb. 2021: Geburtsstation geschlossen</text>
        {/if}
        {#each rows as r, i}
          <rect class="place grow" style:--d="{i * 60}ms" x={gx(i) - cw - 1} y={H - B - sy(r.births)} width={cw} height={Math.max(sy(r.births), 0.8)} rx="2" />
          {#if r.cohort != null}
            <rect class="people grow" style:--d="{i * 60 + 120}ms" x={gx(i) + 1} y={H - B - sy(r.cohort)} width={cw} height={sy(r.cohort)} rx="2" />
          {/if}
          <text class="yr" x={gx(i)} y={H - 8}>{String(r.year).slice(2)}</text>
          {#if r === peak || r.year === STAND_YEAR}
            <text class="v" x={gx(i) - cw / 2 - 1} y={H - B - sy(r.births) - 5}>{int(r.births)}</text>
          {/if}
        {/each}
      </svg>
      <figcaption>
        Jahre {rows[0].year}–{STAND_YEAR}. Die blauen Säulen zeigen, wie viele Kinder des jeweiligen Jahrgangs am {STAND} in Grevenbroich
        gemeldet waren. Wer weggezogen ist, fehlt darin, wer zugezogen ist, zählt mit; deshalb ist es keine Geburtenzahl, aber ein guter Vergleich.
      </figcaption>
    </figure>

    <details class="more">
      <summary>Als Tabelle</summary>
      <table class="data">
        <thead><tr><th>Jahr</th><th class="n">im Stadtgebiet geboren</th><th class="n">Kinder dieses Jahrgangs am {STAND}</th></tr></thead>
        <tbody>
          {#each [...rows].reverse() as r}
            <tr><td>{r.year}</td><td class="n">{int(r.births)}</td><td class="n">{r.cohort == null ? '–' : int(r.cohort)}</td></tr>
          {/each}
        </tbody>
      </table>
    </details>
  {/if}

  <Source ids={['grevenbroich-geburten', 'grevenbroich-die-bevoelkerung-nach-geburtsjahrgaengen', 'bevoelkerung-nach-geburtsjahrgaengen-31-12-2024']}>
    {#snippet extra()}
      Zur Schließung der Geburtsstation: <a href="https://e-pflicht.ub.uni-duesseldorf.de/download/pdf/339513">StattBlatt Grevenbroich, März 2021</a>.
    {/snippet}
  </Source>
</section>

<style>
  .guess {
    display: grid;
    gap: 0.9rem;
    justify-items: start;
    margin-top: 1.2rem;
  }
  .guess label {
    font-size: 1.2rem;
  }
  output {
    font-family: var(--display);
    font-weight: 800;
    font-size: 2.2rem;
    display: inline-block;
    min-width: 3ch;
    text-align: right;
  }
  input[type='range'] {
    width: 100%;
    accent-color: var(--ink);
    height: 2rem;
  }
  .pair {
    display: grid;
    gap: 1rem 2rem;
    grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
    font-family: var(--display);
    font-size: 1.2rem;
    font-weight: 600;
    line-height: 1.25;
    margin-bottom: 1rem;
  }
  .fig {
    border-left: 6px solid;
    padding-left: 0.8rem;
  }
  .fig.place {
    border-color: var(--place);
  }
  .fig.people {
    border-color: var(--people);
  }
  .fig .n {
    display: block;
    font-size: clamp(3.2rem, 10vw, 5rem);
    font-weight: 800;
    letter-spacing: -0.03em;
    line-height: 1;
  }
  .yours {
    color: var(--muted);
  }
  .chart {
    margin: 2rem auto 0;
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
    width: 0.85em;
    height: 0.85em;
    border-radius: 2px;
    margin-right: 0.35em;
    vertical-align: -0.08em;
  }
  .sw.place,
  rect.place {
    background: var(--place);
    fill: var(--place);
  }
  .sw.people,
  rect.people {
    background: var(--people);
    fill: var(--people);
  }
  svg {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
  }
  .base {
    stroke: var(--muted);
  }
  .event {
    stroke: var(--ink);
    stroke-dasharray: 3 3;
  }
  .event-t {
    font-size: 13px;
    font-weight: 700;
    fill: var(--ink);
  }
  .yr {
    font-size: 12px;
    fill: var(--muted);
    text-anchor: middle;
  }
  .v {
    font-size: 13px;
    font-weight: 700;
    fill: var(--ink);
    text-anchor: middle;
  }
  .grow {
    transform-box: fill-box;
    transform-origin: 50% 100%;
    animation: rise 1.1s cubic-bezier(0.65, 0, 0.35, 1) both;
    animation-delay: var(--d);
  }
  @keyframes rise {
    from {
      transform: scaleY(0);
    }
  }
  figcaption {
    font-size: 0.85rem;
    color: var(--muted);
    margin-top: 0.5rem;
    max-width: var(--measure);
  }
</style>
