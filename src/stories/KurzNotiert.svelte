<script lang="ts">
  import { LIB, LIB_PREV, CHARGE, GLASS, CEMETERIES, PARTNERS, LODGING, SENIORS, SPORT, round10, dec1 } from './KurzNotiert.data';
  import { int } from '../lib/format';
  import Source from '../lib/Source.svelte';
  import { reveal } from '../lib/reveal';

  const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} und ${xs[xs.length - 1]}`);

  // charging points as dots: fast ones filled, the others as rings
  const PER_ROW = 30;
  const DOT = 10;
  const dots = Array.from({ length: CHARGE.points }, (_, i) => ({ i, fast: i < CHARGE.fastPoints }));
  const DW = PER_ROW * DOT;
  const DH = Math.ceil(CHARGE.points / PER_ROW) * DOT;

  // partner towns: one bar per town, length = distance
  let pw = $state(300);
  const ROW = 40;
  const maxKm = Math.max(...PARTNERS.map((p) => p.km));
  const bar = (k: number) => ((pw - 64) * k) / maxKm;
</script>

<section class="story" id="kurz" aria-labelledby="kurz-h">
  <h2 id="kurz-h">Und sonst?</h2>
  <p class="lead">Ein paar Zahlen aus den übrigen Daten der Stadt, jede mit Quelle.</p>

  <div class="wide notes">
    <article>
      <p class="kick">Stadtbücherei</p>
      <p class="fig"><span class="n">{int(LIB.loans)}</span> Ausleihen</p>
      <p>
        bei {int(LIB.visits)} Besuchen im Jahr {LIB.year}, also im Schnitt {dec1(LIB.loans / LIB.visits)} Medien pro Besuch. Im Bestand waren
        {int(LIB.stock)} Medien.
        {#if LIB_PREV}{LIB_PREV.year}: {int(LIB_PREV.loans)} Ausleihen, {int(LIB_PREV.visits)} Besuche.{/if}
      </p>
      <Source ids={['grevenbroich-stadtbuecherei-bestand-und-entleihungen', 'grevenbroich-stadtbuecherei-besuche']} />
    </article>

    <article>
      <p class="kick">Strom tanken</p>
      <p class="fig"><span class="n">{int(CHARGE.points)}</span> Ladepunkte</p>
      <p>
        für Elektroautos an {int(CHARGE.stations)} Ladesäulen, die bei der Bundesnetzagentur gemeldet sind. {int(CHARGE.fastPoints)} davon sind
        Schnellladepunkte an {int(CHARGE.fastStations)} Säulen.
      </p>
      <svg use:reveal class="dots" viewBox="-1 -1 {DW + 2} {DH + 2}" role="img" aria-label="{int(CHARGE.points)} Ladepunkte als Punkte, davon {int(CHARGE.fastPoints)} Schnellladepunkte ausgefüllt">
        {#each dots as d (d.i)}
          <circle
            class="dot rv-pop"
            class:fast={d.fast}
            style:--rv-d="{d.i * 14}ms"
            cx={(d.i % PER_ROW) * DOT + DOT / 2}
            cy={Math.floor(d.i / PER_ROW) * DOT + DOT / 2}
            r={DOT / 2 - 1.4}
          />
        {/each}
      </svg>
      <p class="legend"><span class="sw fast"></span> Schnellladepunkt <span class="sw"></span> Normalladepunkt</p>
      <Source ids={['grevenbroich-e-ladesaeulen']} />
    </article>

    <article>
      <p class="kick">Altglas</p>
      <p class="fig"><span class="n">{int(GLASS.sites)}</span> Standorte</p>
      <p>
        für Glascontainer, verteilt über {int(GLASS.places)} Ortsteile und Gebiete. {int(GLASS.fair)} stehen am Kirmesplatz, {int(GLASS.cemetery)} am
        Friedhof.
      </p>
      <Source ids={['grevenbroich-glascontainer-standorte']} />
    </article>

    <article>
      <p class="kick">Friedhöfe</p>
      <p class="fig"><span class="n">{int(CEMETERIES.inUse)}</span> Friedhöfe in Nutzung</p>
      <p>
        und {int(CEMETERIES.closed)} alte, die nicht mehr genutzt werden. Dazu kommen {int(CEMETERIES.jewish.length)} jüdische Friedhöfe: in
        {list(CEMETERIES.jewish)}.
      </p>
      <Source ids={['grevenbroich-friedhoefe', 'grevenbroich-juedische-friedhoefe']} />
    </article>

    <article>
      <p class="kick">Partnerstädte</p>
      <p class="fig"><span class="n">{int(PARTNERS.length)}</span> Partnerstädte</p>
      <div class="partners" bind:clientWidth={pw}>
        <svg use:reveal width={pw} height={PARTNERS.length * ROW} viewBox="0 0 {pw} {PARTNERS.length * ROW}" role="img" aria-label="Entfernung der Partnerstädte von Grevenbroich in Luftlinie. Die Werte stehen in der Tabelle am Ende.">
          {#each PARTNERS as p, i (p.town)}
            <text class="town rv-fade" style:--rv-d="{i * 120}ms" x="0" y={i * ROW + 14}>{p.town}<tspan class="land">{'\u00a0·\u00a0'}{p.country}</tspan></text>
            <rect class="pbar rv-x" style:--rv-d="{200 + i * 120}ms" x="0" y={i * ROW + 21} width={Math.max(bar(p.km), 3)} height="10" rx="2" />
            <text class="km rv-fade" style:--rv-d="{900 + i * 120}ms" x={Math.max(bar(p.km), 3) + 6} y={i * ROW + 30}>{int(round10(p.km))} km</text>
          {/each}
        </svg>
      </div>
      <p class="small">Luftlinie ab der Stadtmitte, auf zehn Kilometer gerundet.</p>
      <Source ids={['grevenbroich-partnerstaedte']} />
    </article>

    <article>
      <p class="kick">Übernachten</p>
      <p class="fig"><span class="n">{int(LODGING.all)}</span> Unterkünfte</p>
      <p>
        nennt Grevenbroich Tourismus für den Raum Grevenbroich, {int(LODGING.hotels)} davon Hotels. {int(LODGING.all - LODGING.inTown)} liegen schon in
        Nachbarstädten: {list(LODGING.neighbours)}.
      </p>
      <Source ids={['grevenbroich-unterkuenfte']} />
    </article>

    <article>
      <p class="kick">Im Alter</p>
      <p class="fig"><span class="n">{int(SENIORS.places)}</span> Heimplätze</p>
      <p>
        in {int(SENIORS.homes)} Seniorenheimen, {int(SENIORS.centreHomes)} davon mit zusammen {int(SENIORS.centrePlaces)} Plätzen in der Stadtmitte. Dazu
        kommen {int(SENIORS.dayCentres)} Altentagesstätten, Treffpunkte für ältere Menschen.
      </p>
      <Source ids={['seniorenwohnheime', 'grevenbroich-altentagesstaetten']} />
    </article>

    <article>
      <p class="kick">Sport unter Dach</p>
      <p class="fig"><span class="n">{int(SPORT.halls)}</span> Sporthallen</p>
      <p>
        {int(SPORT.triple)} davon Dreifachhallen, {int(SPORT.cityHalls)} gehören der Stadt. Schwimmen:
        {SPORT.publicPools.length === 1 ? `ein öffentliches ${SPORT.publicPools[0].kind} (${SPORT.publicPools[0].where})` : `${int(SPORT.publicPools.length)} öffentliche Bäder`},
        dazu {int(SPORT.schoolPools)} kleine Becken für Schul- und Vereinssport.
      </p>
      <Source ids={['sporthallen', 'schwimmbaeder']} />
    </article>
  </div>

  <details class="more">
    <summary>Alle Zahlen als Tabelle</summary>
    <table class="data">
      <tbody>
        <tr><td>Stadtbücherei {LIB.year}: Ausleihen / Besuche / Bestand</td><td class="n">{int(LIB.loans)} / {int(LIB.visits)} / {int(LIB.stock)}</td></tr>
        {#if LIB_PREV}
          <tr><td>Stadtbücherei {LIB_PREV.year}: Ausleihen / Besuche / Bestand</td><td class="n">{int(LIB_PREV.loans)} / {int(LIB_PREV.visits)} / {int(LIB_PREV.stock)}</td></tr>
        {/if}
        <tr><td>Ladesäulen / Ladepunkte</td><td class="n">{int(CHARGE.stations)} / {int(CHARGE.points)}</td></tr>
        <tr><td>Schnellladesäulen / Schnellladepunkte</td><td class="n">{int(CHARGE.fastStations)} / {int(CHARGE.fastPoints)}</td></tr>
        <tr><td>Glascontainer-Standorte (am Kirmesplatz / am Friedhof)</td><td class="n">{int(GLASS.sites)} ({int(GLASS.fair)} / {int(GLASS.cemetery)})</td></tr>
        <tr><td>Friedhöfe in Nutzung / nicht mehr genutzt / jüdische</td><td class="n">{int(CEMETERIES.inUse)} / {int(CEMETERIES.closed)} / {int(CEMETERIES.jewish.length)}</td></tr>
        {#each PARTNERS as p (p.town)}
          <tr><td>Partnerstadt {p.town} ({p.country}), Luftlinie</td><td class="n">{int(round10(p.km))} km</td></tr>
        {/each}
        <tr><td>Unterkünfte / in Grevenbroich / Hotels</td><td class="n">{int(LODGING.all)} / {int(LODGING.inTown)} / {int(LODGING.hotels)}</td></tr>
        <tr><td>Seniorenheime / Plätze / Altentagesstätten</td><td class="n">{int(SENIORS.homes)} / {int(SENIORS.places)} / {int(SENIORS.dayCentres)}</td></tr>
        <tr><td>Sporthallen / Dreifachhallen / städtisch</td><td class="n">{int(SPORT.halls)} / {int(SPORT.triple)} / {int(SPORT.cityHalls)}</td></tr>
        <tr><td>Schwimmbäder / davon öffentlich</td><td class="n">{int(SPORT.pools)} / {int(SPORT.publicPools.length)}</td></tr>
      </tbody>
    </table>
  </details>
</section>

<style>
  .notes {
    margin: 2rem auto 0;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(17rem, 1fr));
    gap: 2.6rem 3rem;
  }
  article {
    border-top: 3px solid var(--ink);
    padding-top: 0.7rem;
  }
  .kick {
    font-size: 0.78rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--muted);
    margin: 0 0 0.2rem;
  }
  .fig {
    font-family: var(--display);
    font-weight: 600;
    font-size: 1.15rem;
    line-height: 1.1;
    margin: 0 0 0.4rem;
  }
  .fig .n {
    display: block;
    font-size: clamp(2.8rem, 8vw, 3.8rem);
    font-weight: 800;
    letter-spacing: -0.035em;
    line-height: 0.95;
    font-variant-numeric: tabular-nums;
  }
  article p {
    max-width: 30rem;
  }
  article :global(.source) {
    font-size: 0.75rem;
    margin-top: 0.6rem;
  }
  .dots {
    display: block;
    width: 100%;
    max-width: 22rem;
    height: auto;
    margin-top: 0.4rem;
  }
  .dot {
    transform-box: fill-box;
    transform-origin: center;
    fill: var(--paper);
    stroke: var(--accent);
    stroke-width: 1.6;
  }
  .dot.fast {
    fill: var(--accent);
  }
  .legend {
    font-size: 0.82rem;
    color: var(--muted);
    margin-top: 0.4rem;
  }
  .sw {
    display: inline-block;
    width: 0.75em;
    height: 0.75em;
    border-radius: 50%;
    border: 1.6px solid var(--accent);
    vertical-align: -0.05em;
    margin-left: 0.5em;
  }
  .sw:first-child {
    margin-left: 0;
  }
  .sw.fast {
    background: var(--accent);
  }
  .partners {
    margin: 0.6rem 0 0.2rem;
  }
  .partners svg {
    display: block;
    overflow: visible;
  }
  .town {
    font-size: 14px;
    font-weight: 600;
    fill: var(--ink);
  }
  .land {
    font-weight: 400;
    fill: var(--muted);
  }
  .pbar {
    fill: var(--accent);
  }
  .km {
    font-size: 13px;
    fill: var(--ink);
    font-variant-numeric: tabular-nums;
  }
  .small {
    font-size: 0.82rem;
    color: var(--muted);
  }
</style>
