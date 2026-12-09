/**
 * Downloads the map data for "Grevenbroich von oben" (flug/index.html) from OpenStreetMap through the Overpass API:
 * buildings, roads, railways, water, land use, tall structures (chimneys, cooling towers, wind turbines) and the named
 * places some landmarks are matched against. Runs once while preparing a build, never at run time; the result is
 * committed as data/flug/osm-grevenbroich.json.gz (gzipped Overpass JSON, as delivered) and turned into the compact
 * model by tools/flug/build-city.ts.
 *
 *   npx tsx tools/flug/fetch-osm.ts
 *
 * Map data © OpenStreetMap contributors, licensed under the Open Database License (ODbL),
 * https://www.openstreetmap.org/copyright – the page names this on screen.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const ENDPOINT = 'https://overpass-api.de/api/interpreter';

/**
 * Everything inside the administrative boundary of the town (admin_level 8). Ways that cross the boundary come in
 * full. `out geom` puts the coordinates on every way, so no node lookup is needed later; `qt` sorts by tile, which
 * is faster on the server.
 */
export const QUERY = `[out:json][timeout:600][maxsize:1073741824];
area["boundary"="administrative"]["admin_level"="8"]["name"="Grevenbroich"]->.gv;
(
  way["building"](area.gv);
  relation["building"](area.gv);
  way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|pedestrian|service|track|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$"](area.gv);
  way["railway"~"^(rail|light_rail|narrow_gauge|disused|abandoned)$"](area.gv);
  way["waterway"~"^(river|canal|stream|ditch|drain)$"](area.gv);
  way["natural"~"^(water|wood|scrub|grassland|heath|wetland)$"](area.gv);
  relation["natural"~"^(water|wood|scrub|grassland|heath|wetland)$"](area.gv);
  way["landuse"](area.gv);
  relation["landuse"](area.gv);
  way["leisure"~"^(park|pitch|garden|golf_course|playground|stadium|track)$"](area.gv);
  way["amenity"~"^(parking|grave_yard)$"](area.gv);
  node["man_made"~"^(chimney|cooling_tower|tower|mast|water_tower)$"](area.gv);
  way["man_made"~"^(chimney|cooling_tower|tower|water_tower)$"](area.gv);
  node["power"="generator"]["generator:source"="wind"](area.gv);
  way["power"="line"](area.gv);
  node["power"="tower"](area.gv);
  nwr["amenity"~"^(school|kindergarten|townhall|hospital|fire_station|community_centre|arts_centre|library)$"](area.gv);
  nwr["leisure"~"^(sports_centre|sports_hall|swimming_pool)$"](area.gv);
  nwr["name"~"Gasthausbusch|Feuerwache|Elisabeth|Schwimmbad|Hallenbad|Gesamtschule|Festplatz|Flutgraben",i](area.gv);
);
out geom qt;
relation["boundary"="administrative"]["admin_level"="8"]["name"="Grevenbroich"];
out geom;`;

const res = await fetch(ENDPOINT, {
  method: 'POST',
  headers: { 'user-agent': 'open-data-visualisation build script (one-off download)', 'content-type': 'application/x-www-form-urlencoded' },
  body: 'data=' + encodeURIComponent(QUERY),
});
if (!res.ok) throw new Error(`Overpass: ${res.status} ${await res.text()}`);
const text = await res.text();
const json = JSON.parse(text) as { elements: unknown[]; osm3s: { timestamp_osm_base: string } };
mkdirSync('data/flug', { recursive: true });
writeFileSync('data/flug/osm-grevenbroich.json.gz', gzipSync(text, { level: 9 }));
writeFileSync(
  'data/flug/osm-meta.json',
  JSON.stringify({ source: 'OpenStreetMap (Overpass API)', license: 'ODbL 1.0, © OpenStreetMap-Mitwirkende', endpoint: ENDPOINT, query: QUERY, osmBase: json.osm3s.timestamp_osm_base, fetched: new Date().toISOString().slice(0, 10), elements: json.elements.length }, null, 2) + '\n',
);
console.log(`${json.elements.length} Elemente, Stand ${json.osm3s.timestamp_osm_base}, ${(text.length / 1e6).toFixed(1)} MB`);
