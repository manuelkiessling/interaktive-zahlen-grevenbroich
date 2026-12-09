<!--
  The town map shared by the map stories (Notfall, Spielen, Kunst, Stolpersteine): the nine Stadtteile as outlines without
  any tiles, names in a pane between the areas and the markers, a build-up when the map scrolls into view, and the two
  ways to the street map (OpenStreetMap tiles): the button, or a successful search for the reader's own position.
  Nothing is loaded from another server before either of those. The story adds its own markers in `onready` and
  reacts to the reader's position in `onlocate`.
-->
<script lang="ts" module>
  import type * as Leaflet from 'leaflet';
  export type OrtskarteApi = {
    map: Leaflet.Map;
    areas: Leaflet.GeoJSON;
    /**
     * A marker icon: the class gives the shape (`mk <cls>`), the label is read out by screen readers. Markers build up
     * in the order their icons were made. `text` goes inside the shape (a count, for instance).
     */
    icon: (cls: string, label: string, opts?: { size?: number; text?: string }) => Leaflet.DivIcon;
  };
</script>

<script lang="ts">
  import { onMount } from 'svelte';
  import L from 'leaflet';
  import 'leaflet/dist/leaflet.css';
  import { STADTTEILE } from '../data';
  import { reveal } from './reveal';
  import { esc, type LatLon } from './geo';

  let {
    label,
    locateLabel,
    onready,
    onlocate,
    build = 'rv-pop',
    step = 16,
  }: {
    /** accessible name of the map region */
    label: string;
    /** text of the button that looks for the reader's position */
    locateLabel: string;
    onready: (api: OrtskarteApi) => void;
    /** after the position was found, the tiles are on and the position marker is set */
    onlocate?: (here: LatLon) => void;
    /** how markers build up: grow into place (rv-pop) or fade in (rv-fade) */
    build?: 'rv-pop' | 'rv-fade';
    /** delay between two markers of the build-up, in ms */
    step?: number;
  } = $props();

  let tiles = $state(false);
  let locating = $state(false);
  let locError = $state('');

  let box: HTMLDivElement;
  let map: L.Map;
  let areas: L.GeoJSON;
  let hereMarker: L.Marker | null = null;

  let popOrder = 0;
  const icon = (cls: string, label: string, opts: { size?: number; text?: string } = {}) => {
    const size = opts.size ?? 22;
    return L.divIcon({
      className: `mk ${cls}`,
      html: `<span class="${build}" style="--rv-d:${400 + popOrder++ * step}ms" aria-hidden="true">${opts.text ? esc(opts.text) : ''}</span><b class="visually-hidden">${esc(label)}</b>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
      popupAnchor: [0, -10],
    });
  };

  onMount(() => {
    map = L.map(box, { scrollWheelZoom: false, dragging: !L.Browser.mobile, zoomSnap: 0.25, attributionControl: true });
    map.attributionControl.setPrefix(false);
    // Stadtteil names sit above the areas but below the markers
    map.createPane('labels').style.zIndex = '450';

    areas = L.geoJSON(
      { type: 'FeatureCollection', features: STADTTEILE.map((s) => ({ type: 'Feature', properties: { name: s.name, total: s.total }, geometry: s.geometry })) } as GeoJSON.FeatureCollection,
      {
        style: () => ({ color: '#52646a', weight: 1.2, fillColor: '#dfe8ea', fillOpacity: 0.7, className: 'rv-fade' }),
        onEachFeature: (f, layer) => {
          layer.bindTooltip(`${esc(f.properties.name)}`, { permanent: true, direction: 'center', className: 'area-label', pane: 'labels' });
        },
      },
    ).addTo(map);
    map.fitBounds(areas.getBounds(), { padding: [8, 8] });
    // at town scale on small screens the names would cover the markers
    const labels = map.getPane('labels')!;
    const showLabels = () => (labels.style.display = map.getZoom() >= 11.5 ? '' : 'none');
    map.on('zoomend', showLabels);
    showLabels();

    onready({ map, areas, icon });
    return () => map.remove();
  });

  const loadTiles = () => {
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-Mitwirkende',
      // the tile servers ask for the origin of the page; nothing else is sent
      referrerPolicy: 'strict-origin-when-cross-origin',
    }).addTo(map);
    // whoever asks for the street map wants to see the points now, not after a build-up
    if (box.dataset.rv === 'wait') box.dataset.rv = 'done';
    areas.setStyle({ fillOpacity: 0.08, weight: 2, color: '#17262b' });
    areas.eachLayer((l) => l.closeTooltip());
    tiles = true;
  };

  const locate = () => {
    locError = '';
    if (!('geolocation' in navigator)) {
      locError = 'Ihr Browser kann den Standort nicht bestimmen.';
      return;
    }
    locating = true;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        locating = false;
        const here = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        // around one's own position the town outline alone says little: show the streets
        if (!tiles) loadTiles();
        hereMarker?.remove();
        hereMarker = L.marker([here.lat, here.lon], { icon: icon('here', 'Ihr Standort'), zIndexOffset: 1000 }).addTo(map);
        onlocate?.(here);
      },
      () => {
        locating = false;
        locError = 'Der Standort ließ sich nicht bestimmen (nicht erlaubt oder nicht verfügbar).';
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };
</script>

<div class="map" use:reveal bind:this={box} role="region" aria-label={label}></div>

<div class="actions">
  <button class="btn primary" type="button" onclick={locate} disabled={locating}>
    {locating ? 'Standort wird bestimmt …' : locateLabel}
  </button>
  {#if !tiles}
    <button class="btn" type="button" onclick={loadTiles}>Straßenkarte einblenden</button>
  {/if}
</div>
<p class="note">
  Ihr Standort wird nur in Ihrem Browser verwendet und nirgendwohin geschickt.
  {#if !tiles}
    Die Straßenkarte, die auch zur Standortsuche erscheint, kommt von OpenStreetMap: Ihr Browser lädt dann Kartenbilder von openstreetmap.org, der Dienst sieht dabei Ihre
    IP-Adresse und diese Seite als Herkunft.
  {:else}
    Kartenbilder: © OpenStreetMap-Mitwirkende, geladen von openstreetmap.org.
  {/if}
</p>
{#if locError}<p class="note err">{locError}</p>{/if}

<style>
  .map {
    aspect-ratio: 1 / 1;
    max-height: min(36rem, 75vh);
    width: 100%;
    border: 1px solid var(--rule);
    border-radius: 0.6rem;
    background: #f7fafa;
    z-index: 0;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.6rem;
    margin-top: 0.9rem;
  }
  .note {
    font-size: 0.88rem;
    color: var(--muted);
    margin-top: 0.6rem;
    max-width: var(--measure);
  }
  .err {
    color: #a3132a;
  }

  /* markers: the story's class on .mk gives the shape and colour of the span; this is the common base */
  :global(.mk) {
    background: none;
    border: 0;
  }
  :global(.mk span) {
    display: inline-block;
    vertical-align: -3px;
    border: 2px solid #fff;
    box-shadow: 0 0 0 1px rgba(23, 38, 43, 0.55);
    width: 18px;
    height: 18px;
    margin: 2px;
  }
  :global(.mk.here span) {
    background: var(--ink);
    border-radius: 50%;
    box-shadow: 0 0 0 4px rgba(23, 38, 43, 0.25);
  }
  :global(.leaflet-container) {
    font-family: var(--text);
    font-size: 0.9rem;
  }
  :global(.area-label) {
    background: none;
    border: 0;
    box-shadow: none;
    color: var(--muted);
    font-weight: 700;
    font-size: 0.8rem;
  }
  :global(.area-label::before) {
    display: none;
  }
</style>
