<script lang="ts">
  import L from 'leaflet';
  import { DEFIS, RESCUE_POINTS, BLACKOUT_POINTS, ACCESS_LABEL, type Defi } from '../data';
  import { int, distance } from '../lib/format';
  import Source from '../lib/Source.svelte';
  import Ortskarte, { type OrtskarteApi } from '../lib/Ortskarte.svelte';
  import { esc, metres, type LatLon } from '../lib/geo';

  const always = DEFIS.filter((d) => d.access === 'immer');
  const byStadtteil = [...new Set(DEFIS.map((d) => d.stadtteil))].sort((a, b) => a.localeCompare(b, 'de')).map((s) => ({ s, list: DEFIS.filter((d) => d.stadtteil === s) }));

  let onlyAlways = $state(false);
  let showRescue = $state(true);
  let showBlackout = $state(true);
  let here = $state<LatLon | null>(null);

  let api = $state.raw<OrtskarteApi | null>(null);
  let defiLayer: L.LayerGroup, alwaysLayer: L.LayerGroup, rescueLayer: L.LayerGroup, blackoutLayer: L.LayerGroup;

  const nearest = $derived(
    here
      ? DEFIS.filter((d) => !onlyAlways || d.access === 'immer')
          .map((d) => ({ d, m: metres(here!, d) }))
          .sort((a, b) => a.m - b.m)
          .slice(0, 3)
      : [],
  );
  /** if none of the nearest three is open around the clock: the nearest one that is */
  const nearestAlways = $derived(
    here && nearest.every((n) => n.d.access !== 'immer') ? always.map((d) => ({ d, m: metres(here!, d) })).sort((a, b) => a.m - b.m)[0] : null,
  );

  const defiPopup = (d: Defi) =>
    `<strong>${esc(d.name)}</strong><br>${d.spot ? esc(d.spot) + '<br>' : ''}${esc(d.street)}, ${esc(d.stadtteil)}<br><em>zugänglich: ${esc(ACCESS_LABEL[d.access])}</em>`;

  const ready = (m: OrtskarteApi) => {
    const { map, icon } = m;
    defiLayer = L.layerGroup(DEFIS.filter((d) => d.access !== 'immer').map((d) => L.marker([d.lat, d.lon], { icon: icon('defi part', 'Defibrillator, eingeschränkt zugänglich') }).bindPopup(defiPopup(d))));
    alwaysLayer = L.layerGroup(always.map((d) => L.marker([d.lat, d.lon], { icon: icon('defi', 'Defibrillator, rund um die Uhr') }).bindPopup(defiPopup(d))));
    rescueLayer = L.layerGroup(
      RESCUE_POINTS.map((p) =>
        L.marker([p.lat, p.lon], { icon: icon('rescue', 'Rettungspunkt') }).bindPopup(`<strong>Rettungspunkt ${esc(p.id)}</strong><br>${esc(p.place)}`),
      ),
    );
    blackoutLayer = L.layerGroup(
      BLACKOUT_POINTS.map((p) => L.marker([p.lat, p.lon], { icon: icon('blackout', 'Notanlaufstelle') }).bindPopup(`<strong>${esc(p.name)}</strong><br>${esc(p.street)}, ${esc(p.stadtteil)}<br><em>${esc(p.kind)} bei Stromausfall</em>`)),
    );
    alwaysLayer.addTo(map);
    api = m;
  };

  $effect(() => {
    if (!api) return;
    const map = api.map;
    const toggle = (layer: L.LayerGroup, on: boolean) => (on ? layer.addTo(map) : layer.remove());
    toggle(defiLayer, !onlyAlways);
    toggle(rescueLayer, showRescue);
    toggle(blackoutLayer, showBlackout);
  });

  const located = (pos: LatLon) => {
    here = pos;
    const n = nearest[0];
    if (n) api!.map.fitBounds(L.latLngBounds([pos.lat, pos.lon], [n.d.lat, n.d.lon]), { padding: [40, 40], maxZoom: 16 });
  };
</script>

<section class="story" id="notfall" aria-labelledby="notfall-h">
  <h2 id="notfall-h">Wo hängt der nächste Defibrillator?</h2>
  <p class="lead">
    Die Liste der Stadt nennt <strong>{int(DEFIS.length)}</strong> Defibrillatoren. Rund um die Uhr zugänglich sind davon
    <strong>{int(always.length)}</strong>; die übrigen hängen in Gebäuden und sind nur während der Öffnungszeiten oder des Sportbetriebs
    erreichbar.
  </p>

  <div class="wide">
    <fieldset class="controls">
      <legend class="visually-hidden">Was die Karte zeigt</legend>
      <label><input type="checkbox" bind:checked={onlyAlways} /> nur Defibrillatoren, die rund um die Uhr zugänglich sind</label>
      <label><input type="checkbox" bind:checked={showRescue} /> <span class="key rescue"></span> Rettungspunkte im Grünen ({int(RESCUE_POINTS.length)})</label>
      <label><input type="checkbox" bind:checked={showBlackout} /> <span class="key blackout"></span> Anlaufstellen bei Stromausfall ({int(BLACKOUT_POINTS.length)})</label>
    </fieldset>

    <ul class="legend" aria-label="Zeichenerklärung">
      <li><span class="key defi"></span> Defibrillator, rund um die Uhr</li>
      {#if !onlyAlways}<li><span class="key defi part"></span> Defibrillator, eingeschränkt zugänglich</li>{/if}
      {#if here}<li><span class="key here"></span> Ihr Standort</li>{/if}
    </ul>

    <Ortskarte label="Karte der Notfall-Standorte in Grevenbroich" locateLabel="Nächsten Defibrillator zu meinem Standort finden" onready={ready} onlocate={located} />

    {#if nearest.length}
      <ol class="nearest" aria-label="Die nächsten Defibrillatoren">
        {#each nearest as { d, m }}
          <li>
            <span class="dist">{distance(m)}</span>
            <span><strong>{d.name}</strong>, {d.spot ? `${d.spot}, ` : ''}{d.street} <em>({ACCESS_LABEL[d.access]})</em></span>
          </li>
        {/each}
        {#if nearestAlways}
          <li class="always">
            <span class="dist">{distance(nearestAlways.m)}</span>
            <span>
              Nächster rund um die Uhr zugänglicher: <strong>{nearestAlways.d.name}</strong>,
              {nearestAlways.d.spot ? `${nearestAlways.d.spot}, ` : ''}{nearestAlways.d.street}
            </span>
          </li>
        {/if}
      </ol>
      <p class="note">Entfernung in Luftlinie. Im Notfall zuerst die 112 anrufen.</p>
    {/if}
  </div>

  <h3>Was sind Rettungspunkte?</h3>
  <p>
    Ausgeschilderte Treffpunkte in Parks, Wäldern und auf Feldwegen, an denen der Rettungsdienst Sie schnell findet. Wer dort einen Notfall meldet,
    nennt der 112 die Nummer vom Schild.
  </p>
  <h3>Und die Anlaufstellen bei Stromausfall?</h3>
  <p>
    Fällt der Strom großflächig und länger aus, funktionieren Telefon und Handynetz oft nicht mehr. Dann sollen die Feuerwehr-Gerätehäuser, die
    Hauptwache und das Bürgerbüro im Rathaus besetzt sein: Dort lässt sich ein Notruf absetzen, und es gibt Informationen.
  </p>

  <details class="more">
    <summary>Alle {int(DEFIS.length)} Defibrillatoren als Liste</summary>
    <table class="data">
      <thead><tr><th>Stadtteil</th><th>Ort</th><th>zugänglich</th></tr></thead>
      <tbody>
        {#each byStadtteil as g}
          {#each g.list as d, i}
            <tr>
              <td>{i === 0 ? g.s : ''}</td>
              <td><strong>{d.name}</strong>, {d.spot ? `${d.spot}, ` : ''}{d.street}</td>
              <td>{ACCESS_LABEL[d.access]}</td>
            </tr>
          {/each}
        {/each}
      </tbody>
    </table>
  </details>

  <Source ids={['grevenbroich-defibrillatoren', 'grevenbroich-rettungspunkte', 'grevenbroich-notanlaufstellen-flaechendeckender-stromausfall', 'stadtteile_grevenbroich']} />
</section>

<style>
  h3 {
    font-size: 1.35rem;
  }
  .controls {
    border: 0;
    padding: 0;
    margin: 1.5rem 0 0.8rem;
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem 1.6rem;
  }
  .controls label {
    display: inline-flex;
    align-items: center;
    gap: 0.4em;
    cursor: pointer;
  }
  .controls input {
    width: 1.15rem;
    height: 1.15rem;
    accent-color: var(--ink);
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
  .note {
    font-size: 0.88rem;
    color: var(--muted);
    margin-top: 0.6rem;
    max-width: var(--measure);
  }
  .nearest {
    list-style: none;
    padding: 0;
    margin: 1rem 0 0;
    display: grid;
    gap: 0.5rem;
  }
  .nearest li {
    display: grid;
    grid-template-columns: 5.5rem 1fr;
    gap: 0.8rem;
    align-items: baseline;
  }
  .nearest li.always {
    border-top: 1px solid var(--rule);
    padding-top: 0.5rem;
  }
  .dist {
    font-family: var(--display);
    font-weight: 800;
    font-size: 1.35rem;
    text-align: right;
  }

  /* marker shapes carry the meaning as well as the colours: heart-circle, diamond, square, ring
     (the common base of the map markers sits in Ortskarte.svelte; .key repeats it for the legend) */
  .key {
    display: inline-block;
    width: 16px;
    height: 16px;
    vertical-align: -3px;
    border: 2px solid #fff;
    box-shadow: 0 0 0 1px rgba(23, 38, 43, 0.55);
  }
  .key.defi,
  :global(.mk.defi span) {
    background: var(--defi);
    border-radius: 50%;
  }
  .key.defi.part,
  :global(.mk.defi.part span) {
    background: #fff;
    border: 4px solid var(--defi);
    box-shadow: 0 0 0 1px #fff;
  }
  .key.rescue,
  :global(.mk.rescue span) {
    background: var(--rescue);
    transform: rotate(45deg) scale(0.85);
    border-radius: 2px;
  }
  .key.blackout,
  :global(.mk.blackout span) {
    background: var(--blackout);
    border-radius: 3px;
  }
  .key.here {
    background: var(--ink);
    border-radius: 50%;
    box-shadow: 0 0 0 4px rgba(23, 38, 43, 0.25);
  }
</style>
