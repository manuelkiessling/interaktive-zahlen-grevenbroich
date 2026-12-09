<script lang="ts">
  import Jahrgang from './stories/Jahrgang.svelte';
  import Geburten from './stories/Geburten.svelte';
  import Notfall from './stories/Notfall.svelte';
  import Stadtteile from './stories/Stadtteile.svelte';
  import Zusammenleben from './stories/Zusammenleben.svelte';
  import Hochzeiten from './stories/Hochzeiten.svelte';
  import Spielen from './stories/Spielen.svelte';
  import Unfaelle from './stories/Unfaelle.svelte';
  import Rad from './stories/Rad.svelte';
  import Feste from './stories/Feste.svelte';
  import Kunst from './stories/Kunst.svelte';
  import Stolpersteine from './stories/Stolpersteine.svelte';
  import KurzNotiert from './stories/KurzNotiert.svelte';
  import FlugTeaser from './lib/FlugTeaser.svelte';
  import { POPULATION, STAND } from './data';
  import { int } from './lib/format';

  /** the sister site on the city's draft budget */
  const HAUSHALT_URL = 'https://manuel.kiessling.net/haushalt-grevenbroich-2027/';

  const stories = [
    { id: 'jahrgang', q: 'Wie viele Grevenbroicher sind so alt wie Sie?' },
    { id: 'stadtteile', q: 'Wo wohnen die Grevenbroicher?' },
    { id: 'zusammenleben', q: 'Wie leben die Grevenbroicher zusammen?' },
    { id: 'geburten', q: 'Wie viele Kinder kamen 2025 in Grevenbroich zur Welt?' },
    { id: 'hochzeiten', q: 'Wie oft wird in Grevenbroich geheiratet?' },
    { id: 'notfall', q: 'Wo hängt der nächste Defibrillator?' },
    { id: 'spielen', q: 'Wo ist der nächste Spielplatz?' },
    { id: 'unfaelle', q: 'Wann und wo passieren Unfälle mit Verletzten?' },
    { id: 'rad', q: 'Wann wird in Grevenbroich Rad gefahren?' },
    { id: 'feste', q: 'Wann ist wo Kirmes?' },
    { id: 'kunst', q: 'Welche Kunst steht in Grevenbroich auf der Straße?' },
    { id: 'stolpersteine', q: 'Wer wohnte hier?' },
    { id: 'kurz', q: 'Und sonst?' },
  ];
</script>

<header class="hero">
  <div class="inner">
    <FlugTeaser />
    <h1>Grevenbroich in Zahlen</h1>
    <p class="sub">
      Was die offenen Daten der Stadt über Grevenbroich erzählen: zum Ausprobieren, mit Quelle zu jeder Zahl.
      Am {STAND} lebten hier <strong>{int(POPULATION)}</strong> Menschen.
    </p>
    <nav aria-label="Geschichten">
      <ol>
        {#each stories as s}
          <li><a href="#{s.id}">{s.q}</a></li>
        {/each}
        <li><a class="ext" href={HAUSHALT_URL}>Wofür gibt die Stadt 2027 ihr Geld aus? <span>Eigene Seite zum Haushalt</span></a></li>
      </ol>
    </nav>
  </div>
</header>

<main>
  <Jahrgang />
  <Stadtteile />
  <Zusammenleben />
  <Geburten />
  <Hochzeiten />
  <Notfall />
  <Spielen />
  <Unfaelle />
  <Rad />
  <Feste />
  <Kunst />
  <Stolpersteine />
  <KurzNotiert />
</main>

<footer class="foot">
  <div class="inner">
    <p>
      Alle Zahlen stammen aus dem
      <a href="https://opendata.rhein-kreis-neuss.de/">Open-Data-Portal des Rhein-Kreises Neuss</a>, über das die Stadt Grevenbroich
      ihre Daten veröffentlicht. Die Dateien liegen unverändert im
      <a href="https://github.com/manuelkiessling/interaktive-zahlen-grevenbroich">Quellcode dieser Seite</a>.
    </p>
    <p>
      Was die Stadt 2027 einnehmen und ausgeben will, erklärt die Schwesterseite
      <a href={HAUSHALT_URL}>Haushalt Grevenbroich 2027</a>.
    </p>
    <p>
      Diese Seite setzt keine Cookies, speichert nichts und lädt nichts von fremden Servern. Einzige Ausnahme: Wer bei einer Karte die
      Straßenkarte einblendet oder seinen Standort sucht, lädt Kartenbilder von OpenStreetMap. Der Flug „Grevenbroich von oben“ lädt
      Luftbilder des Landes NRW von manuel.kiessling.net, dem Server dieser Seite.
    </p>
    <p>
      Ein privates Projekt von Manuel Kießling, kein Angebot der Stadt Grevenbroich. Quelltext unter MIT-Lizenz.
      <a href="impressum/">Impressum und Datenschutz</a>
    </p>
  </div>
</footer>

<style>
  .hero {
    background: var(--ink);
    color: var(--paper);
    padding: clamp(1.25rem, 4vw, 2.5rem) 1.25rem clamp(2.5rem, 7vw, 5rem);
  }
  .inner {
    max-width: var(--wide);
    margin-inline: auto;
  }
  h1 {
    margin-top: clamp(2.5rem, 7vw, 4.5rem);
    font-size: clamp(2.8rem, 11vw, 6.5rem);
    font-weight: 800;
    letter-spacing: -0.035em;
    max-width: 12ch;
  }
  .sub {
    font-size: clamp(1.1rem, 2.6vw, 1.35rem);
    max-width: 36rem;
    margin: 1.4rem 0 2.2rem;
    color: #d8e3e6;
  }
  .sub strong {
    color: var(--paper);
  }
  ol {
    list-style: none;
    padding: 0;
    margin: 0;
    columns: 3 16rem;
    column-gap: 2.5rem;
    border-top: 1px solid #3c5057;
  }
  li {
    break-inside: avoid;
    border-bottom: 1px solid #3c5057;
  }
  ol a {
    display: block;
    padding: 0.7rem 0 0.75rem;
    color: var(--paper);
    text-decoration: none;
    font-family: var(--display);
    font-size: 1.12rem;
    font-weight: 600;
    line-height: 1.25;
  }
  ol a.ext span {
    display: block;
    margin-top: 0.2rem;
    font-family: var(--text);
    font-size: 0.85rem;
    font-weight: 400;
    color: #a9bfc6;
  }
  ol a:hover {
    color: #a9d6ea;
  }
  .foot {
    background: var(--band);
    border-top: 1px solid var(--rule);
    padding: 3rem 1.25rem 4rem;
    font-size: 0.92rem;
    color: var(--muted);
  }
  .foot .inner {
    max-width: var(--measure);
  }
</style>
