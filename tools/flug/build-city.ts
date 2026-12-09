/**
 * Turns the OpenStreetMap download (data/flug/osm-grevenbroich.json.gz, see fetch-osm.ts) into the compact city model
 * of "Grevenbroich von oben":
 *
 *   src/flug/generated/city.ts        the model (format: src/flug/city-format.ts), base64 inside a JS module
 *   src/flug/generated/city-stats.json what went in: counts, how many heights are estimates, sizes
 *   src/flug/generated/places.json    named OSM objects that landmarks are anchored to (matched by name, see PLACES)
 *
 *   npx tsx tools/flug/build-city.ts
 *
 * Geometry is simplified (Douglas–Peucker) and quantised to 0.5 m; small sheds below MIN_BUILDING_AREA are left out.
 * Building heights: the OSM tag `height` if present, else `building:levels` × 3 m + 1 m, else an ESTIMATE by building
 * type and footprint (DEFAULT_HEIGHT below). Estimated heights are flagged in the model; the page says so in its notes.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, ringArea, simplify, simplifyRing, type XZ } from '../../src/flug/geo.ts';
import { A, B, L, S, encodeCity, type Area, type Building, type Line, type Structure } from '../../src/flug/city-format.ts';

type LatLon = { lat: number; lon: number };
type El = {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
  geometry?: (LatLon | null)[];
  bounds?: { minlat: number; minlon: number; maxlat: number; maxlon: number };
  members?: { type: string; ref: number; role: string; geometry?: (LatLon | null)[]; lat?: number; lon?: number }[];
};

const osm = JSON.parse(gunzipSync(readFileSync('data/flug/osm-grevenbroich.json.gz')).toString()) as { elements: El[]; osm3s: { timestamp_osm_base: string } };
const els = osm.elements;

export const MIN_BUILDING_AREA = 12; // m²
const MIN_AREA = 150; // m², land use

const num = (s: string | undefined) => {
  if (!s) return null;
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(m)?\s*$/.exec(s);
  return m ? Number(m[1].replace(',', '.')) : null;
};
const pts = (g: (LatLon | null)[] | undefined): XZ[] => (g ?? []).filter((p): p is LatLon => !!p).map((p) => project(p.lat, p.lon));
const openRing = (r: XZ[]) => (r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r.slice(0, -1) : r);
const ccw = (r: XZ[]) => (ringArea(r) < 0 ? [...r].reverse() : r);
const demolished = (t: Record<string, string>) => Object.keys(t).some((k) => k.startsWith('demolished:') || k.startsWith('razed:') || k.startsWith('abandoned:building'));

/** joins open ways (as point lists) into closed rings by matching end points */
function joinRings(parts: XZ[][]): XZ[][] {
  const key = (p: XZ) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`;
  const open = parts.filter((p) => p.length > 1).map((p) => [...p]);
  const rings: XZ[][] = [];
  while (open.length) {
    let cur = open.shift()!;
    let grew = true;
    while (key(cur[0]) !== key(cur[cur.length - 1]) && grew) {
      grew = false;
      for (let i = 0; i < open.length; i++) {
        const o = open[i];
        const end = key(cur[cur.length - 1]);
        if (key(o[0]) === end) cur = [...cur, ...o.slice(1)];
        else if (key(o[o.length - 1]) === end) cur = [...cur, ...[...o].reverse().slice(1)];
        else if (key(o[o.length - 1]) === key(cur[0])) cur = [...o, ...cur.slice(1)];
        else if (key(o[0]) === key(cur[0])) cur = [...[...o].reverse(), ...cur.slice(1)];
        else continue;
        open.splice(i, 1);
        grew = true;
        break;
      }
    }
    if (key(cur[0]) === key(cur[cur.length - 1]) && cur.length >= 4) rings.push(cur.slice(0, -1));
  }
  return rings;
}

function inRing(p: XZ, ring: XZ[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** outer rings with their holes, from a closed way or a multipolygon relation */
function polygons(e: El): XZ[][][] {
  if (e.type === 'way') {
    const r = pts(e.geometry);
    if (r.length < 4 || r[0][0] !== r[r.length - 1][0] || r[0][1] !== r[r.length - 1][1]) return [];
    return [[r.slice(0, -1)]];
  }
  if (e.type !== 'relation' || !e.members) return [];
  const outers = joinRings(e.members.filter((m) => m.type === 'way' && m.role !== 'inner').map((m) => pts(m.geometry)));
  const inners = joinRings(e.members.filter((m) => m.type === 'way' && m.role === 'inner').map((m) => pts(m.geometry)));
  return outers.map((o) => [o, ...inners.filter((i) => inRing(i[0], o))]);
}

// ------------------------------------------------------------------ buildings

/**
 * ESTIMATED heights in metres when OSM has neither `height` nor `building:levels` (most buildings): typical values
 * for the building type, for plain `building=yes` by footprint. They are a guess for the picture, not a measurement.
 */
const DEFAULT_HEIGHT: Record<string, number> = {
  house: 8, detached: 8, semidetached_house: 8, terrace: 9, residential: 9, bungalow: 5, apartments: 13, dormitory: 12,
  garage: 3, garages: 3, carport: 3, carports: 3, shed: 3, hut: 3, roof: 4, kiosk: 3, toilets: 3, service: 3, transformer_tower: 6, bunker: 4,
  industrial: 10, warehouse: 10, manufacture: 10, hangar: 10, digester: 8, storage_tank: 10,
  commercial: 8, retail: 7, supermarket: 7, office: 12, shop: 6,
  school: 10, kindergarten: 6, public: 10, civic: 10, hospital: 14, fire_station: 8, townhall: 12, government: 10, sports_hall: 10, train_station: 8,
  church: 18, chapel: 8, religious: 12, mosque: 10,
  farm: 8, farm_auxiliary: 7, barn: 8, stable: 6, cowshed: 6, greenhouse: 4, construction: 6, ruins: 4,
};
const KIND: Record<string, number> = {
  apartments: B.apartments, dormitory: B.apartments,
  commercial: B.commercial, retail: B.commercial, supermarket: B.commercial, office: B.commercial, shop: B.commercial, kiosk: B.commercial,
  industrial: B.industrial, warehouse: B.industrial, manufacture: B.industrial, hangar: B.industrial, digester: B.industrial, storage_tank: B.industrial, construction: B.industrial, service: B.small, transformer_tower: B.small,
  school: B.public, kindergarten: B.public, public: B.public, civic: B.public, hospital: B.public, fire_station: B.public, townhall: B.public, government: B.public, sports_hall: B.public, train_station: B.public, university: B.public,
  church: B.religious, chapel: B.religious, religious: B.religious, mosque: B.religious,
  garage: B.small, garages: B.small, carport: B.small, carports: B.small, shed: B.small, hut: B.small, roof: B.small, toilets: B.small, bunker: B.small,
  farm: B.farm, farm_auxiliary: B.farm, barn: B.farm, stable: B.farm, cowshed: B.farm, greenhouse: B.greenhouse,
};

function buildingHeight(t: Record<string, string>, area: number): { h: number; est: boolean } {
  const h = num(t.height);
  if (h && h > 1) return { h, est: false };
  const lv = num(t['building:levels']);
  if (lv != null) return { h: lv * 3 + (num(t['roof:levels']) ?? 0) * 2 + 1, est: false };
  const d = DEFAULT_HEIGHT[t.building];
  if (d) return { h: d, est: true };
  return { h: area < 30 ? 3 : area < 250 ? 8 : area < 1500 ? 9 : 11, est: true };
}

const isCooling = (t: Record<string, string>) => t['tower:type'] === 'cooling' || t.man_made === 'cooling_tower';

const buildings: Building[] = [];
let estimated = 0;
for (const e of els) {
  const t = e.tags;
  if (!t?.building || t.building === 'no' || demolished(t) || isCooling(t) || t.man_made === 'chimney') continue;
  if (t.location === 'underground' || t.building === 'underground') continue;
  for (const poly of polygons(e)) {
    let ring = ccw(simplifyRing(poly[0], 0.5));
    if (ring.length < 3) continue;
    const area = ringArea(ring);
    if (area < MIN_BUILDING_AREA) continue;
    for (let tol = 1; ring.length > 255; tol *= 1.5) ring = ccw(simplifyRing(poly[0], tol));
    const { h, est } = buildingHeight(t, area);
    if (est) estimated++;
    let kind = KIND[t.building] ?? B.house;
    if (t.building === 'yes' && area > 1500) kind = B.industrial;
    if (h >= 60) kind = B.plant;
    buildings.push({ pts: ring, height: h, kind, estimated: est });
  }
}
// spatial order (by 250 m cells) keeps neighbouring buildings together: smaller differences, better compression
const cell = (p: XZ) => Math.floor(p[1] / 250) * 1000 + Math.floor(p[0] / 250);
buildings.sort((a, b) => cell(a.pts[0]) - cell(b.pts[0]));

// ------------------------------------------------------------------ lines

const ROAD: Record<string, [number, number]> = {
  motorway: [L.motorway, 24], trunk: [L.motorway, 18], motorway_link: [L.motorway, 8], trunk_link: [L.motorway, 8],
  primary: [L.primary, 12], primary_link: [L.primary, 8], secondary: [L.secondary, 10], secondary_link: [L.secondary, 7],
  tertiary: [L.tertiary, 9], tertiary_link: [L.tertiary, 7], unclassified: [L.minor, 7], residential: [L.minor, 7], living_street: [L.minor, 6],
  pedestrian: [L.path, 7], service: [L.service, 4], track: [L.track, 3],
};
const lines: Line[] = [];
for (const e of els) {
  const t = e.tags;
  if (e.type !== 'way' || !t || demolished(t)) continue;
  let kw: [number, number] | null = null;
  if (t.highway && ROAD[t.highway] && t.tunnel !== 'yes' && t.area !== 'yes') kw = ROAD[t.highway];
  else if (t.railway && t.tunnel !== 'yes') kw = /^(disused|abandoned)$/.test(t.railway) ? [L.disused, 4] : [L.rail, t.service ? 4 : 6];
  else if (t.waterway === 'river' || t.waterway === 'canal') kw = [L.river, num(t.width) ?? (t.waterway === 'river' ? 14 : 10)];
  else if (t.waterway === 'stream') kw = [L.stream, num(t.width) ?? 3];
  else if (t.power === 'line') kw = [L.power, 0];
  if (!kw) continue;
  const p = kw[0] === L.power ? pts(e.geometry) : simplify(pts(e.geometry), 1.5);
  if (p.length < 2) continue;
  lines.push({ pts: p, kind: kw[0], width: Math.min(120, kw[1]) });
}
lines.sort((a, b) => a.kind - b.kind || cell(a.pts[0]) - cell(b.pts[0]));

// ------------------------------------------------------------------ areas

function areaKind(t: Record<string, string>): number | null {
  const lu = t.landuse;
  if (lu) {
    if (lu === 'residential') return A.residential;
    if (/^(commercial|retail)$/.test(lu)) return A.commercial;
    if (/^(industrial|railway|construction|brownfield|landfill|quarry|military|garages|depot)$/.test(lu)) return A.industrial;
    if (/^(farmland|greenfield|animal_keeping)$/.test(lu)) return A.farmland;
    if (/^(meadow|grass|village_green|recreation_ground|flowerbed)$/.test(lu)) return A.meadow;
    if (lu === 'farmyard') return A.farmyard;
    if (/^(orchard|vineyard|plant_nursery|greenhouse_horticulture|allotments)$/.test(lu)) return A.orchard;
    if (lu === 'forest') return A.forest;
    if (/^(cemetery|religious)$/.test(lu)) return A.cemetery;
    if (/^(basin|reservoir)$/.test(lu)) return A.water;
  }
  const n = t.natural;
  if (n === 'wood') return A.forest;
  if (n === 'scrub' || n === 'heath') return A.scrub;
  if (n === 'grassland' || n === 'wetland') return A.meadow;
  if (n === 'water') return A.water;
  const l = t.leisure;
  if (l && /^(park|garden|golf_course|common)$/.test(l)) return A.park;
  if (l && /^(pitch|playground|stadium|track)$/.test(l)) return A.pitch;
  if (t.amenity === 'parking') return A.parking;
  if (t.amenity === 'grave_yard') return A.cemetery;
  return null;
}

const areas: Area[] = [];
for (const e of els) {
  const t = e.tags;
  if (!t || e.type === 'node' || t.building || demolished(t)) continue;
  if (e.type === 'relation' && t.type !== 'multipolygon') continue;
  const kind = areaKind(t);
  if (kind == null) continue;
  const tol = kind === A.water ? 1.5 : 2.5;
  for (const poly of polygons(e)) {
    const rings = poly.map((r, i) => {
      const s = simplifyRing(openRing(r), tol);
      return i === 0 ? ccw(s) : ccw(s).reverse();
    });
    if (rings[0].length < 3 || ringArea(rings[0]) < MIN_AREA) continue;
    const kept = [rings[0], ...rings.slice(1).filter((h) => h.length >= 3 && Math.abs(ringArea(h)) >= MIN_AREA)];
    if (kept.length > 255) kept.length = 255;
    areas.push({ rings: kept, kind });
  }
}
areas.sort((a, b) => a.kind - b.kind || cell(a.rings[0][0]) - cell(b.rings[0][0]));

// ------------------------------------------------------------------ tall structures

const structures: Structure[] = [];
const estStructures: string[] = [];
function centreRadius(e: El): { c: XZ; r: number } | null {
  if (e.type === 'node' && e.lat != null && e.lon != null) return { c: project(e.lat, e.lon), r: 0 };
  const ring = openRing(pts(e.geometry));
  if (ring.length < 3) return null;
  const xs = ring.map((p) => p[0]);
  const zs = ring.map((p) => p[1]);
  return { c: [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2], r: Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) / 2 };
}
for (const e of els) {
  const t = e.tags;
  if (!t || demolished(t)) continue;
  const cr = centreRadius(e);
  if (!cr) continue;
  const [x, z] = cr.c;
  const h = num(t.height);
  if (t.man_made === 'chimney') {
    if (!h) estStructures.push(`chimney ${e.type}/${e.id}`);
    structures.push({ kind: S.chimney, x, z, height: h ?? 60, radius: Math.max(2, cr.r || 3) });
  } else if (isCooling(t)) {
    // OSM has heights only for the Neurath towers; otherwise ESTIMATED from the base diameter
    if (!h) estStructures.push(`cooling ${e.type}/${e.id}`);
    structures.push({ kind: S.cooling, x, z, height: h ?? Math.max(20, Math.min(130, cr.r * 2 * 1.25)), radius: Math.max(5, cr.r) });
  } else if (t.power === 'generator' && t['generator:source'] === 'wind') {
    const hub = num(t['height:hub']) ?? num(t.hub_height);
    const rotor = num(t['rotor:diameter']);
    if (!hub && !h) estStructures.push(`wind ${e.type}/${e.id}`);
    structures.push({ kind: S.wind, x, z, height: hub ?? (h && rotor ? h - rotor / 2 : h ? h * 0.75 : 100), radius: rotor ? rotor / 2 : 45 });
  } else if (t.power === 'tower') {
    structures.push({ kind: S.pylon, x, z, height: h ?? 45, radius: 4 });
  }
}

// ------------------------------------------------------------------ places landmarks are anchored to

/**
 * Named OSM objects the landmarks need. Each is found by its tags (not by id, so a new download still matches) and
 * must be found exactly once (several segments of one street count as one place: their common centre is used).
 */
const PLACES: Record<string, { label: string; match: (t: Record<string, string>, e: El) => boolean; many?: boolean }> = {
  rathaus: { label: 'Rathaus (Am Markt)', match: (t, e) => e.type === 'way' && t.amenity === 'townhall' && t.name === 'Altes Rathaus' },
  krankenhaus: { label: 'Elisabethkrankenhaus', match: (t) => t.amenity === 'hospital' && /Elisabeth/i.test(`${t.name} ${t.alt_name}`) },
  alteFeuerwache: { label: 'Alte Feuerwache, Schloßstraße 12', match: (t) => !!t.building && t.name === 'Alte Feuerwache' },
  gasthausbusch: { label: 'Straße „Am Gasthausbusch“', match: (t) => !!t.highway && t.name === 'Am Gasthausbusch', many: true },
  friedelNetzerWeg: { label: 'Friedel-Netzer-Weg (Neukirchen)', match: (t) => !!t.highway && t.name === 'Friedel-Netzer-Weg', many: true },
  peterKauertzPlatz: { label: 'Peter-Kauertz-Platz (Neurath)', match: (t) => !!t.highway && t.name === 'Peter-Kauertz-Platz', many: true },
  anStMartin: { label: 'Kirchplatz „An St. Martin“ (Frimmersdorf)', match: (t) => !!t.highway && t.name === 'An St. Martin', many: true },
};
const places: Record<string, { label: string; lat: number; lon: number; osm: string[] }> = {};
for (const [key, p] of Object.entries(PLACES)) {
  const hits = els.filter((e) => e.tags && p.match(e.tags, e));
  if (hits.length === 0 || (hits.length > 1 && !p.many)) throw new Error(`Ort ${key}: ${hits.length} Treffer`);
  const all: LatLon[] = hits.flatMap((e) => (e.geometry ? e.geometry.filter((g): g is LatLon => !!g) : e.lat != null ? [{ lat: e.lat, lon: e.lon! }] : []));
  const lat = all.reduce((s, q) => s + q.lat, 0) / all.length;
  const lon = all.reduce((s, q) => s + q.lon, 0) / all.length;
  places[key] = { label: p.label, lat: +lat.toFixed(6), lon: +lon.toFixed(6), osm: hits.map((e) => `${e.type}/${e.id}`) };
}

// ------------------------------------------------------------------ write

const bytes = encodeCity({ buildings, lines, areas, structures });
const b64 = Buffer.from(bytes).toString('base64');
mkdirSync('src/flug/generated', { recursive: true });
writeFileSync(
  'src/flug/generated/city.ts',
  `// generated by tools/flug/build-city.ts from OpenStreetMap data (© OpenStreetMap-Mitwirkende, ODbL) – do not edit\nexport default '${b64}';\n`,
);
const stats = {
  osmBase: osm.osm3s.timestamp_osm_base,
  buildings: buildings.length,
  buildingsEstimatedHeight: estimated,
  lines: lines.length,
  areas: areas.length,
  structures: { chimney: structures.filter((s) => s.kind === S.chimney).length, cooling: structures.filter((s) => s.kind === S.cooling).length, wind: structures.filter((s) => s.kind === S.wind).length, pylon: structures.filter((s) => s.kind === S.pylon).length },
  structuresEstimatedHeight: estStructures.length,
  bytes: bytes.length,
};
writeFileSync('src/flug/generated/city-stats.json', JSON.stringify(stats, null, 2) + '\n');
writeFileSync('src/flug/generated/places.json', JSON.stringify(places, null, 2) + '\n');
console.log(stats);
