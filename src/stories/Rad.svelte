<script lang="ts">
  import {
    COUNTER,
    DAYS,
    COUNTED,
    TOTAL,
    FIRST,
    LAST,
    LAST_COUNTED,
    GAPS,
    GAP_DAYS,
    TOP_DAY,
    YEARS,
    COMPLETE_YEARS,
    WEEKDAYS,
    WD_SHORT,
    MONTHS,
    MONTHS_SHORT,
    HOUR_AVG,
    HOUR_MAX,
    DAY_AVG,
    WORKDAY_AVG,
    SUNDAY_AVG,
    WORKDAY_PEAK,
    SUNDAY_PEAK,
    MONTH_AVG,
    BEST_MONTH,
    WORST_MONTH,
    dayAt,
    factor,
    longDate,
    shortDate,
    MAX_GAP_DAYS,
  } from './Rad.data';
  import { int, pct } from '../lib/format';
  import { townMap } from '../lib/townmap';
  import Source from '../lib/Source.svelte';
  import { reveal } from '../lib/reveal';

  // ---- colour ramp for amounts (one hue, light = few, dark = many)
  const STOPS = ['#e3eef2', '#a9cddc', '#5f9fc0', '#1d6f99', '#0b3a50'].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
  const ramp = (t: number) => {
    const u = Math.min(1, Math.max(0, t)) * (STOPS.length - 1);
    const i = Math.min(STOPS.length - 2, Math.floor(u));
    const f = u - i;
    return `rgb(${STOPS[i].map((c, k) => Math.round(c + (STOPS[i + 1][k] - c) * f)).join(',')})`;
  };
  const GRADIENT = `linear-gradient(to right, ${[0, 0.25, 0.5, 0.75, 1].map(ramp).join(', ')})`;
  const r0 = (n: number) => int(Math.round(n));

  // ---- locator
  const LOC = townMap(240, 8);
  const cx = LOC.x(COUNTER.lon);
  const cy = LOC.y(COUNTER.lat);

  // ---- weekday x hour
  let wd = $state<number | null>(null);
  let cell = $state<{ wd: number; h: number } | null>(null);
  let hw = $state(0);
  const HW = $derived(Math.max(hw, 300));
  const LW = 30;
  const TH = 20;
  const CH = 26;
  const WEEKEND_GAP = 6;
  const cwid = $derived((HW - LW) / 24);
  const rowY = (d: number) => TH + d * CH + (d >= 5 ? WEEKEND_GAP : 0);
  const HH = TH + 7 * CH + WEEKEND_GAP;
  const PEAK_CELL = { wd: HOUR_AVG.findIndex((r) => r.includes(HOUR_MAX)), h: 0 };
  PEAK_CELL.h = HOUR_AVG[PEAK_CELL.wd].indexOf(HOUR_MAX);
  let heat: SVGSVGElement;
  const cellAt = (ev: PointerEvent) => {
    const r = heat.getBoundingClientRect();
    const x = ev.clientX - r.left - LW;
    const y = ev.clientY - r.top;
    const h = Math.floor(x / cwid);
    const d = [0, 1, 2, 3, 4, 5, 6].find((d) => y >= rowY(d) && y < rowY(d) + CH);
    return h >= 0 && h < 24 && d != null ? { wd: d, h } : null;
  };
  const peakOf = (d: number) => HOUR_AVG[d].indexOf(Math.max(...HOUR_AVG[d]));

  // ---- months
  let mw = $state(0);
  const MW = $derived(Math.max(mw, 300));
  const MH = 170;
  const MT = 22;
  const MB = 22;
  const MONTH_MAX = Math.max(...MONTH_AVG);
  const mcol = $derived(MW / 12);
  const msy = (v: number) => ((MH - MT - MB) * v) / MONTH_MAX;

  // ---- every day, one row per year
  let bwid = $state(0);
  const BWW = $derived(Math.max(bwid, 300));
  const YL = 40;
  const YR = 74;
  const RH = 16;
  const RG = 8;
  const bandW = $derived(BWW - YL - YR - 8);
  const dx = $derived(bandW / 366);
  const BH = YEARS.length * (RH + RG);
  const doy = (iso: string) => (Date.parse(iso + 'T00:00:00Z') - Date.parse(iso.slice(0, 4) + '-01-01T00:00:00Z')) / 864e5;
  const rowOf = (iso: string) => YEARS.findIndex((y) => y.year === Number(iso.slice(0, 4)));
  const bandY = (i: number) => i * (RH + RG);
  const TOP = TOP_DAY.n;
  const COMPLETE_MAX = Math.max(...COMPLETE_YEARS.map((y) => y.total));
  /** gap stretches cut at year ends, for the hatching */
  const GAP_PIECES = GAPS.flatMap((g) => {
    const out: { row: number; from: number; to: number }[] = [];
    for (let y = Number(g.from.slice(0, 4)); y <= Number(g.to.slice(0, 4)); y++) {
      const a = g.from > `${y}-01-01` ? g.from : `${y}-01-01`;
      const b = g.to < `${y}-12-31` ? g.to : `${y}-12-31`;
      out.push({ row: rowOf(a), from: doy(a), to: doy(b) });
    }
    return out;
  });
  const LONG_GAPS = GAPS.filter((g) => g.days > 1);
  const SHORT_GAPS = GAPS.filter((g) => g.days === 1);

  let date = $state(TOP_DAY.date);
  const day = $derived(dayAt(date));
  const counted = $derived(day && !day.gap ? day : null);
  let band: SVGSVGElement;
  const dateAt = (ev: MouseEvent) => {
    const r = band.getBoundingClientRect();
    const x = ev.clientX - r.left - YL;
    const y = ev.clientY - r.top;
    const row = Math.floor(y / (RH + RG));
    const yr = YEARS[row];
    if (!yr || x < 0 || x > bandW) return null;
    const iso = new Date(Date.UTC(yr.year, 0, 1) + Math.floor(x / dx) * 864e5).toISOString().slice(0, 10);
    return iso.startsWith(String(yr.year)) && dayAt(iso) ? iso : null;
  };
</script>

<section class="story" id="rad" aria-labelledby="rad-h">
  <h2 id="rad-h">Wann wird in Grevenbroich Rad gefahren?</h2>

  <div class="intro">
    <figure class="loc">
      <svg viewBox="0 0 {LOC.w} {LOC.h}" role="img" aria-label="Umrisskarte der Stadtteile: Die Zählstelle liegt im Stadtteil Wevelinghoven.">
        {#each LOC.areas as a}
          <path class="larea" class:on={a.name === 'Wevelinghoven'} d={a.d} />
        {/each}
        <circle class="counter" {cx} {cy} r="6" />
        <text class="ltext" x={cx + 10} y={cy + 4}>Zählstelle</text>
      </svg>
    </figure>
    <p class="lead">
      Auf dem Erft-Radweg bei Wevelinghoven liegen Zählschleifen im Boden. Sie zählen jedes Fahrrad, das darüber fährt, Stunde für Stunde: vom
      {shortDate(FIRST)} bis zum {shortDate(LAST_COUNTED)} zusammen <strong>{int(TOTAL)}</strong>. Das zeigt, wann an dieser Stelle geradelt wird,
      nicht wie viel in der ganzen Stadt.
    </p>
  </div>

  <h3>Welcher Tag, welche Stunde?</h3>
  <p class="big">
    <span class="n">{factor(SUNDAY_AVG, WORKDAY_AVG)}-mal</span>
    so viele Räder wie an einem Werktag kommen an einem Sonntag vorbei: im Schnitt {r0(SUNDAY_AVG)} statt {r0(WORKDAY_AVG)}.
  </p>

  <div class="wide">
    <div class="days" role="group" aria-label="Wochentag wählen">
      {#each WD_SHORT as s, d}
        <button type="button" class="btn day" aria-pressed={wd === d} aria-label={WEEKDAYS[d]} onclick={() => (wd = wd === d ? null : d)}>{s}</button>
      {/each}
    </div>
    <p class="readout" aria-live="polite">
      {#if cell}
        {WEEKDAYS[cell.wd]}, {cell.h}–{cell.h + 1} Uhr: im Schnitt <strong>{r0(HOUR_AVG[cell.wd][cell.h])}</strong> Räder.
      {:else if wd != null}
        {WEEKDAYS[wd]}: im Schnitt <strong>{r0(DAY_AVG[wd])}</strong> Räder am Tag, die meisten zwischen {peakOf(wd)} und {peakOf(wd) + 1} Uhr
        (rund {r0(HOUR_AVG[wd][peakOf(wd)])}).
      {:else}
        Werktags ist zwischen {WORKDAY_PEAK} und {WORKDAY_PEAK + 1} Uhr am meisten los, sonntags zwischen {SUNDAY_PEAK} und {SUNDAY_PEAK + 1} Uhr. Früh
        am Morgen fahren hier nur wenige.
      {/if}
    </p>

    <figure bind:clientWidth={hw}>
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <svg
        use:reveal
        bind:this={heat}
        width={HW}
        height={HH}
        viewBox="0 0 {HW} {HH}"
        role="img"
        aria-label="Raster: durchschnittliche Zahl der Räder je Wochentag und Stunde. Am dunkelsten ist der Sonntagmittag. Die Werte stehen in der Tabelle darunter."
        onpointermove={(e) => (cell = e.pointerType === 'mouse' ? cellAt(e) : cell)}
        onpointerdown={(e) => e.pointerType !== 'mouse' && (cell = cellAt(e))}
        onpointerleave={() => (cell = null)}
      >
        {#each [0, 6, 12, 18] as t}
          <text class="tick" x={LW + t * cwid} y="13">{t} Uhr</text>
        {/each}
        {#each HOUR_AVG as row, d}
          <text class="wdl" class:sel={wd === d} x="0" y={rowY(d) + CH / 2 + 4}>{WD_SHORT[d]}</text>
          {#each row as v, h}
            <rect class="cell rv-fade" style:--rv-d="{h * 40}ms" x={LW + h * cwid} y={rowY(d)} width={cwid + 0.4} height={CH - 2} fill={ramp(v / HOUR_MAX)} />
          {/each}
        {/each}
        <text class="pk rv-fade" style:--rv-d="1100ms" x={LW + (PEAK_CELL.h + 0.5) * cwid} y={rowY(PEAK_CELL.wd) + CH / 2 + 3}>{r0(HOUR_MAX)}</text>
        {#if wd != null}
          <rect class="selrow" x={LW - 1} y={rowY(wd) - 1} width={24 * cwid + 2} height={CH} />
        {/if}
        {#if cell}
          <rect class="selcell" x={LW + cell.h * cwid} y={rowY(cell.wd)} width={cwid} height={CH - 2} />
        {/if}
      </svg>
      <div class="scale" aria-hidden="true">
        <span>{0}</span><span class="grad" style:background={GRADIENT}></span><span>{r0(HOUR_MAX)} Räder in der Stunde</span>
      </div>
      <figcaption>Durchschnitt aller gezählten Tage, {FIRST.slice(0, 4)} bis {LAST_COUNTED.slice(0, 4)}. Tage, an denen die Zählstelle ausgefallen war, sind nicht mitgerechnet.</figcaption>
    </figure>
  </div>

  <details class="more">
    <summary>Wochentage und Stunden als Tabelle</summary>
    <div class="scroll">
      <table class="data">
        <thead>
          <tr><th>Stunde</th>{#each WD_SHORT as s, d}<th class="n"><abbr title={WEEKDAYS[d]}>{s}</abbr></th>{/each}</tr>
        </thead>
        <tbody>
          {#each HOUR_AVG[0] as _, h}
            <tr><td>{h}–{h + 1} Uhr</td>{#each HOUR_AVG as row}<td class="n">{r0(row[h])}</td>{/each}</tr>
          {/each}
          <tr><th>ganzer Tag</th>{#each DAY_AVG as v}<th class="n">{r0(v)}</th>{/each}</tr>
        </tbody>
      </table>
    </div>
    <p class="source">Durchschnittliche Zahl der Räder an einem gezählten Tag; gerundet.</p>
  </details>

  <h3>Welche Jahreszeit?</h3>
  <p>
    Im {MONTHS[BEST_MONTH]} fahren hier im Schnitt {r0(MONTH_AVG[BEST_MONTH])} Räder am Tag, im {MONTHS[WORST_MONTH]} {r0(MONTH_AVG[WORST_MONTH])}:
    rund {factor(MONTH_AVG[BEST_MONTH], MONTH_AVG[WORST_MONTH])}-mal so viele.
  </p>
  <figure class="wide months" bind:clientWidth={mw}>
    <svg use:reveal width={MW} height={MH} viewBox="0 0 {MW} {MH}" role="img" aria-label="Durchschnittliche Zahl der Räder pro Tag in jedem Monat. Die Werte stehen in der Tabelle darunter.">
      {#each MONTH_AVG as v, m}
        <rect class="mcol rv-y" style:--rv-d="{m * 70}ms" x={m * mcol + 3} y={MH - MB - msy(v)} width={mcol - 6} height={msy(v)} rx="2" fill={ramp(0.25 + (0.75 * v) / MONTH_MAX)} />
        <text class="mlab" x={(m + 0.5) * mcol} y={MH - 6}>{MONTHS_SHORT[m]}</text>
        {#if m === BEST_MONTH || m === WORST_MONTH}
          <text class="mval rv-fade" style:--rv-d="1000ms" x={(m + 0.5) * mcol} y={MH - MB - msy(v) - 6}>{r0(v)}</text>
        {/if}
      {/each}
      <line class="base" x1="0" x2={MW} y1={MH - MB} y2={MH - MB} />
    </svg>
    <figcaption>Räder pro Tag, Durchschnitt aller gezählten Tage des jeweiligen Monats.</figcaption>
  </figure>
  <details class="more">
    <summary>Monate als Tabelle</summary>
    <table class="data">
      <thead><tr><th>Monat</th><th class="n">Räder pro Tag im Schnitt</th></tr></thead>
      <tbody>
        {#each MONTH_AVG as v, m}<tr><td>{MONTHS[m]}</td><td class="n">{r0(v)}</td></tr>{/each}
      </tbody>
    </table>
  </details>

  <h3>Jeder Tag seit {FIRST.slice(0, 4)}</h3>
  <p>
    Jeder Strich ist ein Tag, je dunkler, desto mehr Räder. Schraffiert sind Tage, an denen die Zählstelle kein einziges Rad meldet, meist wochenlang am Stück:
    Dort hat sie nicht gezählt. Eine Jahressumme steht deshalb nur bei vollständig gezählten Jahren.
  </p>

  <div class="wide">
    <div class="pick">
      <label for="rad-day">Wählen Sie einen Tag</label>
      <input id="rad-day" type="date" min={FIRST} max={LAST} bind:value={date} />
    </div>
    <p class="readout" aria-live="polite">
      {#if !date}
        &nbsp;
      {:else if !day}
        Für diesen Tag gibt es keine Zahlen. Gezählt wurde vom {shortDate(FIRST)} bis zum {shortDate(LAST_COUNTED)}.
      {:else if !counted}
        {longDate(day.date)}: An diesem Tag hat die Zählstelle nicht gezählt.
      {:else}
        {longDate(counted.date)}: <strong>{int(counted.n)}</strong> Räder.
        {#if counted.n === TOP_DAY.n}Kein anderer Tag hatte so viele.{:else}An {pct(COUNTED.filter((d) => d.n < counted.n).length, COUNTED.length)} der gezählten Tage waren es weniger.{/if}
      {/if}
    </p>

    <figure bind:clientWidth={bwid}>
      <!-- tapping a day is a shortcut; keyboard users choose the day in the date field above -->
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
      <svg
        class="band"
        use:reveal
        bind:this={band}
        width={BWW}
        height={BH}
        viewBox="0 0 {BWW} {BH}"
        role="img"
        aria-label="Alle Tage von {shortDate(FIRST)} bis {shortDate(LAST)}, eine Zeile je Jahr, mit den Lücken der Zählung und den Summen vollständiger Jahre. Die Summen stehen in der Tabelle darunter."
        onclick={(e) => {
          const iso = dateAt(e);
          if (iso) date = iso;
        }}
      >
        <defs>
          <pattern id="rad-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="5" height="5" fill="#fff" />
            <line x1="0" y1="0" x2="0" y2="5" stroke="#7d8e94" stroke-width="2" />
          </pattern>
        </defs>
        {#each YEARS as y, i}
          <text class="yl" x="0" y={bandY(i) + RH - 3}>{y.year}</text>
          <g class="rv-x" style:--rv-d="{i * 90}ms">
            {#each DAYS.filter((d) => d.date.startsWith(`${y.year}-`) && !d.gap) as d (d.date)}
              <rect x={YL + doy(d.date) * dx} y={bandY(i)} width={dx + 0.35} height={RH} fill={ramp(Math.sqrt(d.n / TOP))} />
            {/each}
            {#each GAP_PIECES.filter((g) => g.row === i) as g}
              <rect class="gap" x={YL + g.from * dx} y={bandY(i)} width={Math.max((g.to - g.from + 1) * dx, 2)} height={RH} />
            {/each}
          </g>
          {#if y.complete}
            <text class="yt rv-fade" style:--rv-d="{900 + i * 90}ms" x={BWW} y={bandY(i) + RH - 5}>{int(y.total)}</text>
            <rect class="ybar rv-x" style:--rv-d="{900 + i * 90}ms" x={BWW - YR + 8} y={bandY(i) + RH} width={((YR - 8) * y.total) / COMPLETE_MAX} height="3" />
          {:else}
            <text class="yt part rv-fade" style:--rv-d="{900 + i * 90}ms" x={BWW} y={bandY(i) + RH - 4}>lückenhaft</text>
          {/if}
        {/each}
        {#if day}
          <rect class="mark" x={YL + doy(day.date) * dx - 1} y={bandY(rowOf(day.date)) - 4} width={Math.max(dx, 2) + 2} height={RH + 8} />
        {/if}
      </svg>
      <div class="scale" aria-hidden="true">
        <span>wenig</span><span class="grad" style:background={GRADIENT}></span><span>viel</span>
        <span class="hatch"></span><span>keine Zählung</span>
      </div>
      <figcaption>
        Ohne Zählung: {LONG_GAPS.map((g) => `${shortDate(g.from)} bis ${shortDate(g.to)}`).join(', ')}{#if SHORT_GAPS.length}, außerdem
          {SHORT_GAPS.map((g) => shortDate(g.from)).join(' und ')}{/if}; zusammen {int(GAP_DAYS)} Tage. Ein Jahr gilt hier als vollständig, wenn höchstens
        {int(MAX_GAP_DAYS)} Tage fehlen.
      </figcaption>
    </figure>
  </div>

  <details class="more">
    <summary>Jahre als Tabelle</summary>
    <table class="data">
      <thead><tr><th>Jahr</th><th class="n">gezählte Räder</th><th class="n">Tage ohne Zählung</th><th>vergleichbar</th></tr></thead>
      <tbody>
        {#each YEARS as y}
          <tr>
            <td>{y.year}</td>
            <td class="n">{int(y.total)}</td>
            <td class="n">{int(y.gapDays + y.missing)}</td>
            <td>{y.complete ? 'ja' : 'nein'}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    <p class="source">„Tage ohne Zählung“ umfasst auch die Tage vor Beginn und nach Ende der Daten.</p>
  </details>

  <Source ids={['radzaehlstelle-grevenbroich-tage', 'radzaehlstelle-grevenbroich-wochentag-stunde', 'stadtteile_grevenbroich']} />
</section>

<style>
  .intro::after {
    content: '';
    display: block;
    clear: both;
  }
  .loc {
    float: right;
    width: clamp(6.5rem, 30vw, 10rem);
    margin: 0.3rem 0 0.6rem 1rem;
  }
  .loc svg {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
  }
  .larea {
    fill: var(--band);
    stroke: #9aaab0;
    stroke-width: 1;
  }
  .larea.on {
    fill: #c9d8dd;
    stroke: var(--muted);
  }
  .counter {
    fill: var(--ink);
    stroke: var(--paper);
    stroke-width: 2.5;
  }
  .ltext {
    font-size: 20px;
    font-weight: 700;
    fill: var(--ink);
    paint-order: stroke;
    stroke: var(--paper);
    stroke-width: 4px;
  }
  h3 {
    font-size: 1.45rem;
    margin-top: 2.6rem;
  }
  .big {
    font-family: var(--display);
    font-size: 1.3rem;
    font-weight: 600;
    line-height: 1.25;
  }
  .big .n {
    display: block;
    font-size: clamp(3.2rem, 10vw, 4.8rem);
    font-weight: 800;
    letter-spacing: -0.03em;
    line-height: 1;
    margin-bottom: 0.1em;
  }
  .days {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
    margin-top: 0.4rem;
  }
  .btn.day {
    min-width: 2.55rem;
    justify-content: center;
    padding: 0.4em 0.4em;
  }
  .btn.day[aria-pressed='true'] {
    background: var(--ink);
    color: var(--paper);
  }
  .readout {
    min-height: 3.2em;
    margin: 0.8rem 0 0.6rem;
  }
  figure {
    margin: 0;
  }
  figure > svg {
    display: block;
    overflow: visible;
    touch-action: manipulation;
  }
  .tick {
    font-size: 12px;
    fill: var(--muted);
  }
  .wdl {
    font-size: 13px;
    font-weight: 700;
    fill: var(--muted);
  }
  .wdl.sel {
    fill: var(--ink);
  }
  .pk {
    font-size: 11px;
    font-weight: 700;
    fill: #fff;
    text-anchor: middle;
  }
  .selrow {
    fill: none;
    stroke: var(--ink);
    stroke-width: 2;
  }
  .selcell {
    fill: none;
    stroke: var(--ink);
    stroke-width: 2;
  }
  .scale {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.4rem;
    font-size: 0.85rem;
    color: var(--muted);
    margin-top: 0.5rem;
  }
  .grad {
    display: inline-block;
    width: 7rem;
    height: 0.7rem;
    border-radius: 2px;
  }
  .hatch {
    display: inline-block;
    width: 1.4rem;
    height: 0.7rem;
    margin-left: 1rem;
    background: repeating-linear-gradient(45deg, #fff 0 2px, #7d8e94 2px 4px);
  }
  figcaption {
    font-size: 0.85rem;
    color: var(--muted);
    margin-top: 0.4rem;
    max-width: var(--measure);
  }
  .months {
    margin: 1rem auto 0;
  }
  .mlab {
    font-size: 12px;
    fill: var(--muted);
    text-anchor: middle;
  }
  .mval {
    font-size: 13px;
    font-weight: 700;
    fill: var(--ink);
    text-anchor: middle;
  }
  .base {
    stroke: var(--muted);
  }
  .pick {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem 0.8rem;
    align-items: center;
    margin-top: 1rem;
  }
  .pick label {
    font-weight: 700;
  }
  .pick input {
    font: inherit;
    font-size: 1.1rem;
    border: 2px solid var(--ink);
    border-radius: 0.5rem;
    padding: 0.25em 0.5em;
    background: var(--paper);
    color: var(--ink);
  }
  .band {
    cursor: pointer;
  }
  .band rect {
    shape-rendering: crispEdges;
  }
  .gap {
    fill: url(#rad-hatch);
  }
  .yl {
    font-size: 12px;
    font-weight: 700;
    fill: var(--muted);
  }
  .yt {
    font-size: 12px;
    font-weight: 700;
    fill: var(--ink);
    text-anchor: end;
    font-variant-numeric: tabular-nums;
  }
  .yt.part {
    font-weight: 400;
    font-style: italic;
    fill: var(--muted);
  }
  .ybar {
    fill: var(--ink);
  }
  .mark {
    fill: none;
    stroke: var(--ink);
    stroke-width: 2;
  }
  .scroll {
    overflow-x: auto;
  }
</style>
