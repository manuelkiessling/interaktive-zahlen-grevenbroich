<script lang="ts">
  import { MARRIAGES, LATEST, MOST, FEWEST, CORONA, BEFORE, AFTER, BEFORE_MEAN, AFTER_MEAN, AFTER_RANGE, perWeek, dec1 } from './Hochzeiten.data';
  import { int, pct } from '../lib/format';
  import Source from '../lib/Source.svelte';
  import { reveal } from '../lib/reveal';

  /** the year the reader tipped; null until then */
  let pick = $state<number | null>(null);
  let skipped = $state(false);
  const revealed = $derived(pick != null || skipped);
  /** the year whose number is shown large */
  let chosen = $state(LATEST.year);
  const shown = $derived(MARRIAGES.find((r) => r.year === chosen) ?? LATEST);
  const picked = $derived(MARRIAGES.find((r) => r.year === pick) ?? null);

  // the tip is answered with the year of the most weddings; afterwards every column can be chosen
  const choose = (year: number) => {
    if (!revealed) {
      pick = year;
      chosen = MOST.year;
    } else chosen = year;
  };

  // chart geometry in screen pixels: the drawing is as wide as its box, so the labels keep their size on the phone
  let w = $state(640);
  const H = 250;
  const T = 30;
  const slot = $derived(w / MARRIAGES.length);
  const bw = $derived(Math.min(46, slot * 0.62));
  const sy = (v: number) => ((H - T) * v) / MOST.n;
  const cx = (i: number) => slot * (i + 0.5);
  const corona = MARRIAGES.map((r, i) => ({ r, i })).filter(({ r }) => (CORONA as readonly number[]).includes(r.year));
</script>

<section class="story" id="hochzeiten" aria-labelledby="hochzeiten-h">
  <h2 id="hochzeiten-h">Wie oft wird in Grevenbroich geheiratet?</h2>

  {#if !revealed}
    <p class="lead">In welchem Jahr haben die meisten Paare beim Standesamt Grevenbroich geheiratet? Tippen Sie auf ein Jahr.</p>
  {:else}
    <div class="answer" aria-live="polite">
      <p class="big">
        <span class="n">{int(shown.n)}</span>
        Trauungen im Jahr {shown.year}{shown.year === MOST.year ? `, mehr als in jedem anderen Jahr seit ${MARRIAGES[0].year}` : ''}. Im Schnitt
        {dec1(perWeek(shown))} pro Woche.
      </p>
      {#if picked}
        <p class="tip">
          {#if picked.year === MOST.year}
            Richtig getippt.
          {:else}
            Ihr Tipp: {picked.year} mit {int(picked.n)} Trauungen.
          {/if}
        </p>
      {/if}
    </div>
  {/if}

  <figure class="wide chart">
    <div class="plot" bind:clientWidth={w}>
      {#key revealed}
        <svg
          use:reveal
          width={w}
          height={H}
          viewBox="0 0 {w} {H}"
          role="img"
          aria-label={revealed
            ? `Trauungen beim Standesamt Grevenbroich je Jahr, ${MARRIAGES[0].year} bis ${LATEST.year}. Die Zahlen stehen in der Tabelle darunter.`
            : `Leere Säulen für die Jahre ${MARRIAGES[0].year} bis ${LATEST.year}, noch ohne Zahlen.`}
        >
          {#if revealed && corona.length}
            <rect class="band rv-fade" style:--rv-d="900ms" x={slot * corona[0].i} y="0" width={slot * corona.length} height={H} />
            <text class="band-t rv-fade" style:--rv-d="1000ms" x={slot * (corona[0].i + corona.length / 2)} y="12">
              {w < 560 ? 'Corona' : 'Corona-Beschränkungen'}
            </text>
          {/if}
          {#each MARRIAGES as r, i (r.year)}
            {#if revealed}
              <rect class="bar rv-y" class:on={r.year === chosen} style:--rv-d="{i * 60}ms" x={cx(i) - bw / 2} y={H - sy(r.n)} width={bw} height={sy(r.n)} rx="2" />
              <text class="v rv-fade" class:on={r.year === chosen} style:--rv-d="{700 + i * 60}ms" x={cx(i)} y={H - sy(r.n) - 6}>{int(r.n)}</text>
            {:else}
              <rect class="ghost" x={cx(i) - bw / 2} y={T + (H - T) * 0.25} width={bw} height={(H - T) * 0.75} rx="2" />
              <text class="q" x={cx(i)} y={T + (H - T) * 0.25 + 24}>?</text>
            {/if}
          {/each}
          <line class="base" x1="0" x2={w} y1={H - 0.5} y2={H - 0.5} />
        </svg>
      {/key}
      <div class="cols" style:--n={MARRIAGES.length} role="group" aria-label={revealed ? 'Jahr wählen' : 'Ihr Tipp: Jahr mit den meisten Trauungen'}>
        {#each MARRIAGES as r (r.year)}
          <button
            type="button"
            aria-pressed={revealed ? r.year === chosen : r.year === pick}
            aria-label={revealed ? `${r.year}: ${int(r.n)} Trauungen` : `Tipp ${r.year}`}
            onclick={() => choose(r.year)}
          >
            <span class="yr"><span class="long">{r.year}</span><span class="short">’{String(r.year).slice(2)}</span></span>
            {#if r.year === pick}<span class="mark">Tipp</span>{/if}
          </button>
        {/each}
      </div>
    </div>
    {#if !revealed}
      <button class="skip" type="button" onclick={() => ((skipped = true), (chosen = MOST.year))}>Ohne Tipp auflösen</button>
    {/if}
  </figure>

  {#if revealed}
    <p>
      Am seltensten wurde {FEWEST.year} geheiratet, mit {int(FEWEST.n)} Trauungen. {CORONA[0]} und {CORONA[1]} waren die Jahre der Corona-Beschränkungen.
      Seit {AFTER[0].year} sind es jedes Jahr zwischen {int(AFTER_RANGE.min)} und {int(AFTER_RANGE.max)}, im Schnitt
      {pct(BEFORE_MEAN - AFTER_MEAN, BEFORE_MEAN)} weniger als in den Jahren {BEFORE[0].year} bis {BEFORE[BEFORE.length - 1].year}.
    </p>
    <p class="note">
      Wie bei den Geburten zählt das Standesamt, was in Grevenbroich geschieht: jede Trauung, die es vornimmt, gleich wo das Paar wohnt. Paare von
      außerhalb heiraten hier, Grevenbroicher heiraten auch in anderen Städten. Wie viele Grevenbroicher in einem Jahr geheiratet haben, steht
      deshalb nicht in diesen Zahlen.
    </p>

    <details class="more">
      <summary>Als Tabelle</summary>
      <table class="data">
        <thead><tr><th>Jahr</th><th class="n">Trauungen</th><th class="n">im Schnitt pro Woche</th></tr></thead>
        <tbody>
          {#each [...MARRIAGES].reverse() as r (r.year)}
            <tr><td>{r.year}</td><td class="n">{int(r.n)}</td><td class="n">{dec1(perWeek(r))}</td></tr>
          {/each}
        </tbody>
      </table>
    </details>
  {/if}

  <Source ids={['grevenbroich-eheschliessungen']} />
</section>

<style>
  .big {
    font-family: var(--display);
    font-size: 1.2rem;
    font-weight: 600;
    line-height: 1.25;
    border-left: 6px solid var(--accent);
    padding-left: 0.8rem;
  }
  .big .n {
    display: block;
    font-size: clamp(3.2rem, 10vw, 5rem);
    font-weight: 800;
    letter-spacing: -0.03em;
    line-height: 1;
  }
  .tip {
    color: var(--muted);
  }
  .chart {
    margin: 1.6rem auto 0;
  }
  .plot {
    position: relative;
    padding-bottom: 2.2rem;
  }
  svg {
    display: block;
    overflow: visible;
  }
  .bar {
    fill: var(--accent);
  }
  .bar.on {
    fill: var(--ink);
  }
  .ghost {
    fill: none;
    stroke: var(--muted);
    stroke-width: 1.5;
    stroke-dasharray: 4 4;
  }
  .q {
    font-family: var(--display);
    font-size: 18px;
    font-weight: 700;
    fill: var(--muted);
    text-anchor: middle;
  }
  .band {
    fill: var(--ink);
    opacity: 0.06;
  }
  .band-t {
    font-size: 12px;
    fill: var(--muted);
    text-anchor: middle;
  }
  .v {
    font-size: 13px;
    font-weight: 600;
    fill: var(--muted);
    text-anchor: middle;
    font-variant-numeric: tabular-nums;
  }
  .v.on {
    font-weight: 800;
    fill: var(--ink);
  }
  .base {
    stroke: var(--muted);
  }
  .cols {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-columns: repeat(var(--n), 1fr);
  }
  .cols button {
    position: relative;
    border: 0;
    background: transparent;
    cursor: pointer;
    padding: 0;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    align-items: center;
    border-radius: 0.3rem;
  }
  .cols button:hover {
    background: rgba(23, 38, 43, 0.05);
  }
  .yr {
    height: 2.2rem;
    display: flex;
    align-items: center;
    font-size: 0.9rem;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .cols button[aria-pressed='true'] .yr {
    color: var(--ink);
    font-weight: 800;
  }
  .short {
    display: none;
  }
  @media (max-width: 34rem) {
    .long {
      display: none;
    }
    .short {
      display: inline;
    }
  }
  .mark {
    position: absolute;
    top: 0;
    left: 50%;
    translate: -50% 0;
    font-size: 0.75rem;
    font-weight: 700;
    background: var(--ink);
    color: var(--paper);
    border-radius: 0.25rem;
    padding: 0 0.3em;
  }
  .skip {
    margin-top: 0.6rem;
    border: 0;
    background: none;
    padding: 0;
    color: var(--accent-ink);
    text-decoration: underline;
    text-underline-offset: 0.18em;
    cursor: pointer;
    font-size: 0.95rem;
  }
  .note {
    font-size: 0.95rem;
    color: var(--muted);
  }
</style>
