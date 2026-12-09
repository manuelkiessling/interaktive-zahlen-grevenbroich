<script lang="ts">
  import { STAND } from '../data';
  import { int } from '../lib/format';
  import Source from '../lib/Source.svelte';
  import { reveal } from '../lib/reveal';
  import {
    VIEWS,
    SIZE,
    houses,
    unitsOf,
    ZENSUS_DAY,
    ZENSUS_YEAR,
    UNITS,
    SENIOR_AGE,
    BW_TITLE,
    HOUSEHOLDS_ROUND,
    PERSONS_MIN,
    AVG_MIN,
    REGISTER_ZENSUS_YEAR,
    COUPLES,
    LONE,
    LEBENSFORM_ROWS,
    STATUS_2025,
    STATUS_2024,
    MAIN,
    PARTNERSHIPS,
    MISSING_2025,
    WIDOWED,
    WIDOWED_RATIO,
    OLD,
    OLD_AGE,
    times,
    dec1,
    type Mark,
  } from './Zusammenleben.data';

  let vi = $state(0);
  let gi = $state(0);
  const v = $derived(VIEWS[vi]);
  const units = $derived(unitsOf(v));
  const cells = $derived(houses(v));
  const g = $derived(v.groups[gi]);
  const setView = (i: number) => {
    vi = i;
    gi = 0;
  };

  // the 10 × 10 houses
  const C = 30;
  const HOUSE = 'M3,13.5L15,3.5L27,13.5V27H3Z';
  /** positions of the marks inside a house: one row up to three, two rows above that */
  const spots = (marks: Mark[]) => {
    const rows = marks.length <= 3 ? [marks] : [marks.slice(0, Math.ceil(marks.length / 2)), marks.slice(Math.ceil(marks.length / 2))];
    const ys = rows.length === 1 ? [20.5] : [17.5, 23.6];
    return rows.flatMap((row, ri) => row.map((m, i) => ({ m, x: 15 + (i - (row.length - 1) / 2) * 6.6, y: ys[ri] + (m === 'c' ? 1.4 : 0) })));
  };
  const glyph = (marks: Mark[]) => spots(marks);

  // marital status: men to the left, women to the right, as in the age pyramid
  // drawn at the width of its box, so the labels keep their size on a phone
  let MW = $state(560);
  const MID = $derived(MW < 420 ? 96 : 120);
  const ROWH = 46;
  const MT = 6;
  const MH = MT + MAIN.length * ROWH;
  const HALF = $derived((MW - MID) / 2);
  const MMAX = Math.max(...MAIN.map((s) => Math.max(s.men, s.women)));
  const bw = $derived((n: number) => (n / MMAX) * (HALF - 58));
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const prev = (key: string) => STATUS_2024.find((s) => s.key === key);
</script>

<section class="story" id="zusammenleben" aria-labelledby="zusammenleben-h">
  <h2 id="zusammenleben-h">Wie leben die Grevenbroicher zusammen?</h2>
  <p class="lead">Jedes Haus steht für einen von {UNITS} Haushalten in Grevenbroich, die Punkte für die Menschen darin.</p>

  <div class="tabs" role="group" aria-label="Haushalte zeigen nach">
    {#each VIEWS as w, i (w.key)}
      <button type="button" class="btn" class:primary={i === vi} aria-pressed={i === vi} onclick={() => setView(i)}>{w.tab}</button>
    {/each}
  </div>

  <div class="wide layout">
    <figure class="waffle">
      <!-- pointing at a house is a shortcut; keyboard users choose the group in the list beside it -->
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
      <svg use:reveal viewBox="0 0 {C * 10} {C * 10}" role="img" aria-label="Von {UNITS} Haushalten: {v.groups.map((x, i) => `${units[i]} ${x.label}`).join(', ')}.">
        {#each cells as c, i (i)}
          {@const grp = v.groups[c]}
          <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
          <g
            class="house rv-pop"
            class:on={c === gi}
            class:alt={c % 2 === 1}
            style:--rv-d="{i * 14}ms"
            style:--d="{i * 4}ms"
            style:transform-origin="{(i % 10) * C + C / 2}px {Math.floor(i / 10) * C + C / 2}px"
            transform="translate({(i % 10) * C} {Math.floor(i / 10) * C})"
            onclick={() => (gi = c)}
          >
            <path d={HOUSE} />
            {#each glyph(grp.marks) as p}
              <circle class={p.m} cx={p.x} cy={p.y} r={p.m === 'c' ? 1.9 : 2.6} />
            {/each}
          </g>
        {/each}
      </svg>
      <figcaption>Zensus {ZENSUS_YEAR}, Stichtag {ZENSUS_DAY}: rund {int(HOUSEHOLDS_ROUND)} Haushalte. Gezählt sind nur Privathaushalte.</figcaption>
    </figure>

    <div class="panel">
      <p class="big" aria-live="polite">
        <span class="n">{units[gi]} <small>von {UNITS}</small></span>
        Haushalten: {g.label}
      </p>
      <p class="sub">
        {int(g.count)} Haushalte.
        {#if g.key === 'couple' || g.key === 'family'}
          Von allen Paaren sind {int(COUPLES.married)} verheiratet, {int(COUPLES.unmarried)} leben ohne Trauschein zusammen, {int(COUPLES.registered)} in eingetragener
          Lebenspartnerschaft.
        {/if}
        {#if g.key === 'family'}Kinder zählen in jedem Alter mit, solange sie bei den Eltern wohnen.{/if}
        {#if g.key === 'lone'}{int(LONE.mothers)} alleinerziehende Mütter, {int(LONE.fathers)} Väter.{/if}
        {#if v.key === 'senior'}Senioren sind hier alle ab {SENIOR_AGE} Jahren.{/if}
      </p>
      <ul class="groups">
        {#each v.groups as grp, i (grp.key)}
          <li>
            <button type="button" class:on={i === gi} aria-pressed={i === gi} onclick={() => (gi = i)}>
              <svg class="mini" viewBox="0 0 {C} {C}" aria-hidden="true">
                <path d={HOUSE} />
                {#each glyph(grp.marks) as p}
                  <circle class={p.m} cx={p.x} cy={p.y} r={p.m === 'c' ? 1.9 : 2.6} />
                {/each}
              </svg>
              <span class="gl">{grp.label}</span>
              <span class="gn">{units[i]}</span>
            </button>
          </li>
        {/each}
      </ul>
    </div>
  </div>

  <details class="more">
    <summary>Passt das zur Einwohnerzahl?</summary>
    <p>
      Rechnet man die Haushalte nach ihrer Größe zusammen (sechs und mehr als sechs), leben darin mindestens {int(PERSONS_MIN)} Menschen, im Schnitt
      mindestens {dec1(AVG_MIN)} je Haushalt. Das Melderegister der Stadt zählte Ende {ZENSUS_YEAR} {int(REGISTER_ZENSUS_YEAR)} Einwohner. Dass der Zensus
      weniger Menschen zeigt, hat belegbare Gründe: Er zählt hier nur Menschen in Privathaushalten, wer in einer Gemeinschaftsunterkunft oder einem Heim
      lebt, fehlt. Und die amtliche, auf dem Zensus beruhende Einwohnerzahl liegt für Grevenbroich ohnehin unter der Zahl des Melderegisters.
    </p>
    <p>
      Die vier Tabellen beschreiben dieselben Haushalte, ihre Summen weichen aber um wenige voneinander ab. Der Zensus verändert Zahlen aus Gründen
      des Datenschutzes geringfügig, deshalb passen Teilsummen und Gesamtzahl nicht immer genau zusammen.
    </p>
  </details>

  <details class="more">
    <summary>Haushalte als Tabelle</summary>
    {#each VIEWS as w (w.key)}
      <table class="data">
        <caption>{w.tab}</caption>
        <thead><tr><th>Haushalte</th><th class="n">Anzahl</th><th class="n">von {UNITS}</th></tr></thead>
        <tbody>
          {#each w.groups as grp, i (grp.key)}
            <tr><td>{grp.label} <span class="off">({grp.official})</span></td><td class="n">{int(grp.count)}</td><td class="n">{unitsOf(w)[i]}</td></tr>
          {/each}
          <tr><td>zusammen</td><td class="n">{int(w.total)}</td><td class="n">{int(unitsOf(w).reduce((a, b) => a + b, 0))}</td></tr>
        </tbody>
      </table>
    {/each}
    <table class="data">
      <caption>Lebensform</caption>
      <thead><tr><th>Haushalte</th><th class="n">Anzahl</th></tr></thead>
      <tbody>
        {#each LEBENSFORM_ROWS as r}
          <tr><td>{r.label}</td><td class="n">{int(r.count)}</td></tr>
        {/each}
      </tbody>
    </table>
    <p class="source">Haushalte der Größe {SIZE.groups.length} und mehr sind zusammengefasst. „Von {UNITS}“ ist auf ganze Häuser gerundet.</p>
  </details>

  <h3>Verheiratet, ledig, verwitwet</h3>
  <p class="pair">
    <span class="fig women"><span class="n">{int(WIDOWED.women)}</span> verwitwete Frauen</span>
    <span class="fig men"><span class="n">{int(WIDOWED.men)}</span> verwitwete Männer</span>
  </p>
  <p>
    {cap(times(WIDOWED_RATIO))} so viele Frauen wie Männer haben ihren Ehepartner verloren. Frauen werden im Schnitt älter: Unter den Grevenbroichern ab
    {OLD_AGE} Jahren sind {int(OLD.women)} Frauen und {int(OLD.men)} Männer.
  </p>

  <figure class="status" bind:clientWidth={MW}>
    <div class="heads" aria-hidden="true"><span class="men">Männer</span><span class="women">Frauen</span></div>
    <svg use:reveal viewBox="0 0 {MW} {MH}" role="img" aria-label="Familienstand der Grevenbroicher am {STAND}, Männer links, Frauen rechts. Die Zahlen stehen in der Tabelle darunter.">
      {#each MAIN as s, i (s.key)}
        {@const y = MT + i * ROWH}
        <g class:hl={s.key === 'widowed'}>
          <rect class="m rv-xr" style:--rv-d="{i * 120}ms" x={HALF - bw(s.men)} y={y + 8} width={bw(s.men)} height={ROWH - 18} rx="2" />
          <rect class="w rv-x" style:--rv-d="{i * 120}ms" x={HALF + MID} y={y + 8} width={bw(s.women)} height={ROWH - 18} rx="2" />
          <text class="lab" x={MW / 2} y={y + ROWH / 2 + 4}>{s.label}</text>
          <text class="val rv-fade" style:--rv-d="{i * 120 + 900}ms" x={HALF - bw(s.men) - 6} y={y + ROWH / 2 + 4} text-anchor="end">{int(s.men)}</text>
          <text class="val rv-fade" style:--rv-d="{i * 120 + 900}ms" x={HALF + MID + bw(s.women) + 6} y={y + ROWH / 2 + 4}>{int(s.women)}</text>
        </g>
      {/each}
    </svg>
    <figcaption>
      Melderegister, Stand {STAND}. Kinder zählen als ledig. Nicht gezeichnet: {int(PARTNERSHIPS)} Menschen in eingetragener oder aufgehobener
      Lebenspartnerschaft und {int(MISSING_2025.total)}, bei denen kein Familienstand eingetragen ist.
    </figcaption>
  </figure>

  <details class="more">
    <summary>Familienstand als Tabelle</summary>
    <table class="data">
      <thead>
        <tr><th>Familienstand</th><th class="n">zusammen</th><th class="n">Frauen</th><th class="n">Männer</th><th class="n">ein Jahr zuvor</th></tr>
      </thead>
      <tbody>
        {#each STATUS_2025 as s (s.key)}
          <tr>
            <td>{s.label}</td><td class="n">{int(s.total)}</td><td class="n">{int(s.women)}</td><td class="n">{int(s.men)}</td><td class="n">{prev(s.key) ? int(prev(s.key)!.total) : '–'}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    <p class="source">
      Die Zeile „ohne Eintrag“ steht für {STAND} nicht in der Datei der Stadt; sie ist hier die Differenz zur Einwohnerzahl desselben Tages. Laut
      Beschreibung des Datensatzes entsteht diese Differenz, wenn bei der Anmeldung kein Familienstand eingetragen wurde. Ein Jahr zuvor führte die Stadt
      sie als „Sonstige“.
    </p>
  </details>

  <Source
    ids={[
      'grevenbroich-haushalte-nach-haushaltsgroesse',
      'grevenbroich-haushalte-nach-typ-des-privaten-haushalts-familien',
      'grevenbroich-haushalte-nach-typ-des-privaten-haushalts-lebensform',
      'grevenbroich-haushalte-nach-seniorenstatus-des-haushalts',
      'grevenbroich-bevoelkerung-nach-familienstand',
      'bevoelkerung-nach-familienstand-31-12-2024',
      'gv-bevoelkerungsdaten_31-12-2025',
      'grevenbroich-die-bevoelkerung-nach-geburtsjahrgaengen',
      'grevenbroich-bevoelkerungsentwicklung',
    ]}
  >
    {#snippet extra()}
      Die Haushaltszahlen stammen laut Portal aus dem Zensus {ZENSUS_YEAR} der Statistischen Ämter des Bundes und der Länder. Begriffe (Privathaushalt,
      Kinder ohne Altersgrenze, Senioren ab {SENIOR_AGE}):
      <a href="https://www.statistik-bw.de/fileadmin/user_upload/Service/Veroeff/Statistisches_Monatsheft/Beitrag_26_03_03.pdf">{BW_TITLE}</a>;
      zur Lebenserwartung ebenda. Geringfügig veränderte Zahlen:
      <a href="https://www.destatis.de/DE/Themen/Gesellschaft-Umwelt/Bevoelkerung/Zensus2022/Datenbank/geheimhaltung-cell-key-methode.html">Destatis, Geheimhaltung im Zensus 2022</a>.
      Amtliche Einwohnerzahl: <a href="https://statistik.nrw/sites/default/files/municipalprofiles/l05162008.pdf">IT.NRW, Kommunalprofil Grevenbroich</a>.
    {/snippet}
  </Source>
</section>

<style>
  .tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    margin-top: 1.4rem;
  }
  .tabs .btn {
    font-size: 0.95rem;
    padding: 0.4em 0.65em;
  }
  .layout {
    display: grid;
    gap: 1.5rem 3rem;
    margin-top: 1.4rem;
  }
  @media (min-width: 52rem) {
    .layout {
      grid-template-columns: minmax(0, 26rem) minmax(0, 1fr);
      align-items: start;
    }
  }
  figure {
    margin: 0;
  }
  .waffle svg {
    display: block;
    width: 100%;
    max-width: 26rem;
    height: auto;
    margin-inline: auto;
  }
  .house {
    cursor: pointer;
  }
  .house path {
    fill: #d3dee1;
    transition: fill 0.35s ease var(--d, 0ms);
  }
  .house.alt path {
    fill: #e6edef;
  }
  .house.on path {
    fill: var(--people);
  }
  .house circle,
  .mini circle {
    fill: var(--muted);
    stroke: var(--muted);
    stroke-width: 0;
  }
  .house circle.S,
  .mini circle.S {
    fill: none;
    stroke-width: 1.4;
  }
  .house.on circle {
    fill: var(--paper);
    stroke: var(--paper);
  }
  .house.on circle.S {
    fill: none;
  }
  figcaption {
    font-size: 0.85rem;
    color: var(--muted);
    margin-top: 0.5rem;
  }

  .big {
    font-family: var(--display);
    font-size: 1.35rem;
    line-height: 1.2;
    font-weight: 600;
    margin-bottom: 0.4rem;
  }
  .big .n {
    display: block;
    font-size: clamp(3rem, 10vw, 4.2rem);
    font-weight: 800;
    letter-spacing: -0.03em;
    line-height: 1;
  }
  .big small {
    font-size: 0.42em;
    letter-spacing: 0;
    font-weight: 700;
  }
  .sub {
    color: var(--muted);
    min-height: 3.2em;
  }
  .groups {
    list-style: none;
    margin: 0.8rem 0 0;
    padding: 0;
    display: grid;
    gap: 0.25rem;
  }
  .groups button {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    width: 100%;
    text-align: left;
    border: 2px solid transparent;
    background: none;
    border-radius: 0.45rem;
    padding: 0.25rem 0.5rem 0.25rem 0.3rem;
    cursor: pointer;
    line-height: 1.25;
  }
  .groups button:hover {
    background: var(--band);
  }
  .groups button.on {
    border-color: var(--ink);
    font-weight: 700;
  }
  .mini {
    width: 2rem;
    height: 2rem;
    flex: none;
  }
  .mini path {
    fill: #d3dee1;
  }
  .groups button.on .mini path {
    fill: var(--people);
  }
  .groups button.on .mini circle {
    fill: var(--paper);
    stroke: var(--paper);
  }
  .groups button.on .mini circle.S {
    fill: none;
  }
  .gl {
    flex: 1;
  }
  .gn {
    font-family: var(--display);
    font-weight: 800;
    font-size: 1.25rem;
    font-variant-numeric: tabular-nums;
  }
  .off {
    color: var(--muted);
    font-size: 0.85em;
  }
  table caption {
    text-align: left;
    font-weight: 700;
    margin: 1rem 0 0.3rem;
  }

  h3 {
    font-size: 1.6rem;
  }
  .pair {
    display: grid;
    gap: 1rem;
    grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
    font-family: var(--display);
    font-size: 1.15rem;
    font-weight: 600;
    line-height: 1.25;
    margin: 1rem auto;
  }
  .fig {
    border-left: 6px solid;
    padding-left: 0.8rem;
  }
  .fig.women {
    border-color: var(--women);
  }
  .fig.men {
    border-color: var(--men);
  }
  .fig .n {
    display: block;
    font-size: clamp(2.8rem, 9vw, 4.2rem);
    font-weight: 800;
    letter-spacing: -0.03em;
    line-height: 1;
  }
  .status {
    margin: 1.5rem auto 0;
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
  .status svg {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
  }
  rect.m {
    fill: var(--men);
  }
  rect.w {
    fill: var(--women);
  }
  .lab {
    font-family: var(--display);
    font-size: 15px;
    font-weight: 600;
    text-anchor: middle;
    fill: var(--ink);
  }
  .hl .lab {
    font-weight: 800;
  }
  .val {
    font-size: 14px;
    font-weight: 700;
    fill: var(--ink);
  }
  g:not(.hl) .val {
    font-weight: 500;
  }
</style>
