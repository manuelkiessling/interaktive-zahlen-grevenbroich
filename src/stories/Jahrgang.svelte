<script lang="ts">
  import { COHORTS, COHORTS_2024, OLDER_GROUP, POPULATION, LARGEST, MEDIAN_YEAR, STAND, STAND_YEAR, olderThan, youngerThan, rank } from '../data';
  import { int, pct } from '../lib/format';
  import Source from '../lib/Source.svelte';
  import { reveal } from '../lib/reveal';

  const FIRST = OLDER_GROUP?.from ?? COHORTS[0].year;
  const LAST = STAND_YEAR;

  let input = $state('');
  let hover = $state<number | null>(null);
  const year = $derived(/^\d{4}$/.test(input) && +input >= FIRST && +input <= LAST ? +input : null);
  const shown = $derived(hover ?? year);
  const cohort = $derived(shown == null ? null : (COHORTS.find((c) => c.year === shown) ?? null));
  const before = $derived(shown == null ? null : (COHORTS_2024.find((c) => c.year === shown) ?? null));
  const inGroup = $derived(shown != null && OLDER_GROUP != null && shown >= OLDER_GROUP.from && shown <= OLDER_GROUP.to);

  // pyramid geometry (SVG units); oldest cohort on top, newest at the bottom
  const W = 480;
  const GAP = 50;
  const ROW = 5;
  const TOP = 26;
  const H = TOP + COHORTS.length * ROW + 6;
  const MAX = Math.max(...COHORTS.map((c) => Math.max(c.men, c.women)));
  const HALF = (W - GAP) / 2;
  // room for the value labels at the bar ends
  const sx = (n: number) => (n / MAX) * (HALF - 46);
  const y = (yr: number) => TOP + (yr - COHORTS[0].year) * ROW;
  const decades = COHORTS.filter((c) => c.year % 10 === 0).map((c) => c.year);

  let svg: SVGSVGElement;
  const yearAt = (ev: MouseEvent) => {
    const r = svg.getBoundingClientRect();
    const vy = ((ev.clientY - r.top) / r.height) * H;
    const i = Math.floor((vy - TOP) / ROW);
    return i >= 0 && i < COHORTS.length ? COHORTS[i].year : null;
  };
  const step = (d: number) => {
    const base = year ?? MEDIAN_YEAR;
    input = String(Math.min(LAST, Math.max(FIRST, base + d)));
  };
</script>

<section class="story" id="jahrgang" aria-labelledby="jahrgang-h">
  <h2 id="jahrgang-h">Wie viele Grevenbroicher sind so alt wie Sie?</h2>
  <p class="lead">
    Jeder Strich ist ein Geburtsjahrgang: links die Männer, rechts die Frauen. Geben Sie Ihr Geburtsjahr ein oder tippen Sie auf einen
    Strich.
  </p>

  <div class="wide layout">
    <div class="panel">
      <label for="jg-in">Ihr Geburtsjahr</label>
      <div class="entry">
        <button class="btn" type="button" aria-label="ein Jahr früher" onclick={() => step(-1)}>−</button>
        <input
          id="jg-in"
          type="text"
          inputmode="numeric"
          maxlength="4"
          autocomplete="off"
          placeholder="z. B. {MEDIAN_YEAR}"
          bind:value={input}
          aria-describedby="jg-facts"
        />
        <button class="btn" type="button" aria-label="ein Jahr später" onclick={() => step(1)}>+</button>
      </div>

      <div class="facts" id="jg-facts" aria-live="polite">
        {#if cohort}
          <p class="big"><span class="n">{int(cohort.total)}</span> Menschen in Grevenbroich sind {cohort.year} geboren.</p>
          <p>
            <span class="sw women"></span>{int(cohort.women)} Frauen,
            <span class="sw men"></span>{int(cohort.men)} Männer.
          </p>
          <p>
            {#if rank(cohort.year) === 1 && LARGEST.length > 1}
              Gleichauf mit {LARGEST.filter((c) => c.year !== cohort.year).map((c) => c.year).join(' und ')} der größte Jahrgang der Stadt.
            {:else if rank(cohort.year) === 1}
              Kein Jahrgang in der Stadt ist größer.
            {:else}
              Platz {rank(cohort.year)} unter {COHORTS.length} Jahrgängen.
            {/if}
            {pct(olderThan(cohort.year), POPULATION)} der Grevenbroicher sind älter, {pct(youngerThan(cohort.year), POPULATION)} jünger.
          </p>
          {#if before && before.total !== cohort.total}
            <p class="muted">
              Ein Jahr zuvor waren es {int(before.total)}:
              {cohort.total > before.total ? `${int(cohort.total - before.total)} mehr` : `${int(before.total - cohort.total)} weniger`}, durch Umzüge
              {cohort.total < before.total ? 'und Sterbefälle' : ''}.
            </p>
          {/if}
        {:else if inGroup && OLDER_GROUP}
          <p class="big">
            <span class="n">{int(OLDER_GROUP.total)}</span> Menschen in Grevenbroich sind zwischen {OLDER_GROUP.from} und {OLDER_GROUP.to} geboren.
          </p>
          <p>Die Stadt weist diese ältesten Jahrgänge nur gemeinsam aus: {int(OLDER_GROUP.women)} Frauen, {int(OLDER_GROUP.men)} Männer.</p>
        {:else if input.length === 4}
          <p>Die Daten reichen von {FIRST} bis {LAST}.</p>
        {:else}
          <p class="big">
            <span class="n">{int(LARGEST[0].total)}</span>
            {#if LARGEST.length > 1}
              Menschen sind {LARGEST[0].year} geboren und genauso viele {LARGEST.slice(1).map((c) => c.year).join(' und ')}: die größten Jahrgänge der Stadt.
            {:else}
              Menschen sind {LARGEST[0].year} geboren, so viele wie in keinem anderen Jahr.
            {/if}
          </p>
          <p>Die Hälfte der Grevenbroicher ist {MEDIAN_YEAR} oder früher geboren.</p>
        {/if}
      </div>
    </div>

    <figure>
      <div class="heads" aria-hidden="true"><span class="men">Männer</span><span class="women">Frauen</span></div>
      <!-- pointing at the pyramid is a shortcut for mouse and touch; keyboard users choose the year in the field above -->
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
      <svg
        use:reveal
        bind:this={svg}
        viewBox="0 0 {W} {H}"
        role="img"
        aria-label="Bevölkerungspyramide Grevenbroich am {STAND}, Jahrgänge {COHORTS[0].year} bis {LAST}. Die Zahlen stehen in der Tabelle darunter."
        onpointermove={(e) => (hover = e.pointerType === 'mouse' ? yearAt(e) : hover)}
        onpointerleave={() => (hover = null)}
        onclick={(e) => {
          const yr = yearAt(e);
          if (yr) input = String(yr);
          hover = null;
        }}
        class:picked={shown != null}
      >
        {#each COHORTS as c, i (c.year)}
          <g class="row" class:on={c.year === shown} style:--rv-d="{(COHORTS.length - 1 - i) * 9}ms">
            <rect class="m rv-xr" x={HALF - sx(c.men)} y={y(c.year) + 0.6} width={sx(c.men)} height={ROW - 1.2} />
            <rect class="w rv-x" x={HALF + GAP} y={y(c.year) + 0.6} width={sx(c.women)} height={ROW - 1.2} />
          </g>
        {/each}
        {#each decades as d}
          <text class="dec rv-fade" style:--rv-d="{(COHORTS[COHORTS.length - 1].year - d) * 9 + 300}ms" x={W / 2} y={y(d) + ROW - 0.5}>{d}</text>
        {/each}
        {#if cohort}
          <line class="mark" x1="0" x2={W} y1={y(cohort.year) + ROW / 2} y2={y(cohort.year) + ROW / 2} />
          <text class="sel" x={W / 2} y={y(cohort.year) + ROW / 2 + 5}>{cohort.year}</text>
          <text class="val m" x={HALF - sx(cohort.men) - 6} y={y(cohort.year) + ROW / 2 + 5}>{int(cohort.men)}</text>
          <text class="val w" x={HALF + GAP + sx(cohort.women) + 6} y={y(cohort.year) + ROW / 2 + 5}>{int(cohort.women)}</text>
        {/if}
      </svg>
      <figcaption>
        Stand {STAND}.
        {#if OLDER_GROUP}Nicht gezeichnet: {int(OLDER_GROUP.total)} Menschen der Jahrgänge {OLDER_GROUP.from}–{OLDER_GROUP.to}, die die Stadt nur zusammen ausweist.{/if}
      </figcaption>
    </figure>
  </div>

  <details class="more">
    <summary>Alle Jahrgänge als Tabelle</summary>
    <table class="data">
      <thead><tr><th>Jahrgang</th><th class="n">zusammen</th><th class="n">Frauen</th><th class="n">Männer</th></tr></thead>
      <tbody>
        {#each [...COHORTS].reverse() as c}
          <tr><td>{c.year}</td><td class="n">{int(c.total)}</td><td class="n">{int(c.women)}</td><td class="n">{int(c.men)}</td></tr>
        {/each}
        {#if OLDER_GROUP}
          <tr><td>{OLDER_GROUP.from}–{OLDER_GROUP.to}</td><td class="n">{int(OLDER_GROUP.total)}</td><td class="n">{int(OLDER_GROUP.women)}</td><td class="n">{int(OLDER_GROUP.men)}</td></tr>
        {/if}
      </tbody>
    </table>
    <p class="source">Bei manchen Jahrgängen sind Frauen und Männer zusammen weniger als die Gesamtzahl: Das Melderegister kennt auch die Angaben „divers“ und „ohne Angabe“.</p>
  </details>

  <Source ids={['grevenbroich-die-bevoelkerung-nach-geburtsjahrgaengen', 'bevoelkerung-nach-geburtsjahrgaengen-31-12-2024']} />
</section>

<style>
  .layout {
    display: grid;
    gap: 1.5rem 3rem;
    margin-top: 2rem;
  }
  @media (min-width: 52rem) {
    .layout {
      grid-template-columns: 19rem 1fr;
      align-items: start;
    }
    .panel {
      position: sticky;
      top: 1.5rem;
    }
  }
  label {
    font-weight: 700;
    display: block;
    margin-bottom: 0.35rem;
  }
  .entry {
    display: flex;
    gap: 0.5rem;
    align-items: stretch;
  }
  .entry .btn {
    font-size: 1.5rem;
    padding: 0 0.7em;
  }
  input {
    width: 6.2ch;
    font-family: var(--display);
    font-size: 2.6rem;
    font-weight: 700;
    text-align: center;
    border: 2px solid var(--ink);
    border-radius: 0.5rem;
    padding: 0.05em 0.1em;
    color: var(--ink);
    background: var(--paper);
  }
  input::placeholder {
    color: #9aa9ae;
    font-size: 1.1rem;
    font-weight: 400;
  }
  .facts {
    margin-top: 1.4rem;
    min-height: 13rem;
  }
  .big {
    font-family: var(--display);
    font-size: 1.45rem;
    line-height: 1.2;
    font-weight: 600;
  }
  .big .n {
    display: block;
    font-size: 3.4rem;
    font-weight: 800;
    letter-spacing: -0.03em;
    line-height: 1;
    margin-bottom: 0.1em;
  }
  .muted {
    color: var(--muted);
    font-size: 0.95rem;
  }
  .sw {
    display: inline-block;
    width: 0.8em;
    height: 0.8em;
    border-radius: 2px;
    margin-right: 0.3em;
    vertical-align: -0.05em;
  }
  .sw.men {
    background: var(--men);
    margin-left: 0.2em;
  }
  .sw.women {
    background: var(--women);
  }

  figure {
    margin: 0;
    max-width: 34rem;
    width: 100%;
    justify-self: center;
  }
  .heads {
    display: flex;
    justify-content: space-between;
    font-weight: 700;
    font-size: 0.95rem;
    padding: 0 0.2rem 0.3rem;
  }
  .heads .men {
    color: var(--men-ink);
  }
  .heads .women {
    color: var(--women-ink);
  }
  svg {
    display: block;
    width: 100%;
    height: auto;
    cursor: crosshair;
    touch-action: manipulation;
  }
  rect.m {
    fill: var(--men);
  }
  rect.w {
    fill: var(--women);
  }
  .row {
    transition: opacity 0.25s;
  }
  svg.picked .row:not(.on) {
    opacity: 0.42;
  }
  .dec {
    font-size: 12px;
    fill: var(--muted);
    text-anchor: middle;
  }
  svg.picked .dec {
    opacity: 0.35;
  }
  .mark {
    stroke: var(--ink);
    stroke-width: 1;
    stroke-dasharray: 2 3;
  }
  .sel {
    font-size: 14px;
    font-weight: 700;
    text-anchor: middle;
    fill: var(--ink);
    paint-order: stroke;
    stroke: var(--paper);
    stroke-width: 4px;
  }
  .val {
    font-size: 13px;
    font-weight: 700;
    fill: var(--ink);
    paint-order: stroke;
    stroke: var(--paper);
    stroke-width: 4px;
  }
  .val.m {
    text-anchor: end;
  }
  figcaption {
    font-size: 0.85rem;
    color: var(--muted);
    margin-top: 0.4rem;
  }
</style>
