/**
 * Places for children and young people, from nine portal files: the town's lists of Spielplätze, Bolzplätze,
 * Basketballplätze, Sportplätze, tennis clubs, Offener Ganztag and youth centres, and the state's lists of
 * Kindertageseinrichtungen and schools (other publisher and licence; see data/sources.json).
 *
 * The files name their own "Stadtteil", mostly the village (Allrath, Orken, Südstadt …). Counts per Stadtteil here
 * use the nine official Stadtteile instead, the ones the population figures are given for: every point is placed
 * by its coordinates into one of the nine outlines, never by the name field.
 */
import spielplaetze from '../../data/raw/spielplaetze.json';
import bolz from '../../data/raw/grevenbroich-bolzplaetze.json';
import basket from '../../data/raw/grevenbroich-basketballplaetze.json';
import tennis from '../../data/raw/grevenbroich-tennisplaetze.json';
import sport from '../../data/raw/sportplaetze.json';
import kitas from '../../data/raw/grevenbroich-kindertageseinrichtungen.json';
import schulen from '../../data/raw/grevenbroich-schulen.json';
import ogs from '../../data/raw/ogs-grevenbroich.json';
import jugend from '../../data/raw/grevenbroich-jugendfreizeiteinrichtungen.json';
import { STADTTEILE } from '../data';
import { stadtteilOf } from '../lib/geo';

export type Kind = 'spiel' | 'bolz' | 'basket' | 'sport' | 'tennis' | 'kita' | 'schule' | 'ogs';
export type Place = {
  kind: Kind;
  name: string;
  /** street, as given */
  addr: string;
  /** the place name the file gives (village or quarter), may be empty */
  ort: string;
  /** a further line for the popup (places, school type …), may be empty */
  info: string;
  lat: number;
  lon: number;
  /** one of the nine official Stadtteile, by the coordinates */
  stadtteil: string;
  /** metres outside the town outline (0 inside); such points go to the nearest Stadtteil */
  outside: number;
};

export const KIND_LABEL: Record<Kind, string> = {
  spiel: 'Spielplatz',
  bolz: 'Bolzplatz',
  basket: 'Basketballplatz',
  sport: 'Sportplatz',
  tennis: 'Tennisverein',
  kita: 'Kita',
  schule: 'Schule',
  ogs: 'Offener Ganztag',
};

const place = (p: Omit<Place, 'stadtteil' | 'outside'>): Place => {
  const s = stadtteilOf(p);
  if (!s) throw new Error(`außerhalb des Stadtgebiets: ${p.kind} ${p.name} ${p.addr}`);
  return { ...p, stadtteil: s.name, outside: s.outside };
};

const PLACES: Place[] = [
  ...spielplaetze.map((r) => place({ kind: 'spiel', name: r.adresse, addr: r.adresse, ort: r.stadtteil, info: '', lat: r.gps_koordinaten.lat, lon: r.gps_koordinaten.lon })),
  ...bolz.map((r) => place({ kind: 'bolz', name: r.adresse, addr: r.adresse, ort: r.stadtteil, info: '', lat: r.gps_koordinaten.lat, lon: r.gps_koordinaten.lon })),
  ...basket.map((r) => place({ kind: 'basket', name: r.adresse, addr: r.adresse, ort: r.stadtteil, info: '', lat: r.gps_koordinaten.lat, lon: r.gps_koordinaten.lon })),
  ...sport.map((r) =>
    place({
      kind: 'sport',
      name: r.strasse,
      addr: r.strasse,
      ort: r.stadtteil,
      info: [`Fußball: ${r.fussball}`, r.leichtathletik === 'Ja' ? 'mit Leichtathletik' : ''].filter(Boolean).join(', '),
      lat: r.geokoordinaten.lat,
      lon: r.geokoordinaten.lon,
    }),
  ),
  ...tennis.map((r) => place({ kind: 'tennis', name: r.verein, addr: r.strasse, ort: r.stadtteil, info: '', lat: r.gps.lat, lon: r.gps.lon })),
  ...kitas.map((r) =>
    place({
      kind: 'kita',
      name: r.name.replace(/\s+/g, ' ').trim(),
      addr: r.strasse,
      ort: '',
      info: `${r.gesamtplatze} Plätze, davon ${r.u3plaetze} für Kinder unter drei Jahren`,
      lat: r.geo_point_2d.lat,
      lon: r.geo_point_2d.lon,
    }),
  ),
  ...schulen.map((r) => place({ kind: 'schule', name: schoolName(r.schulbezeichnung_1, r.kurzbezeichnung), addr: r.strasse, ort: '', info: r.schulform, lat: r.geo.lat, lon: r.geo.lon })),
  ...ogs.map((r) => place({ kind: 'ogs', name: r.schule, addr: r.strasse, ort: r.stadtteil, info: `Träger: ${r.trager}`, lat: r.geokoordinaten.lat, lon: r.geokoordinaten.lon })),
];
export { PLACES };

/** The official school names are long ("Erasmus-Gymnasium Gymnasium der Stadt Grevenbroich - Sekundarstufen I und II -"): keep the first part */
export function schoolName(full: string, short: string) {
  let name = full
    .replace(/\s+/g, ' ')
    .replace(/\s*-\s*(Primarstufe|Sekundarstufe|P, Sek).*$/, '')
    .replace(/- grundschule/, 'grundschule');
  if (/^Städt/.test(name)) name = name.replace(/^Städt\S*\s+/, '').replace('Grevenbroich-', '');
  else name = name.split(/,?\s+(?:Städt\.|Städtische|Gesamtschule der|Gymnasium der|Realschule der|Förderschule des|Berufskolleg des)\s/)[0];
  return name.trim() || short.replace(/^Grevenbroich,\s*/, '');
}

export const byKind = (k: Kind) => PLACES.filter((p) => p.kind === k);
export const COUNT = Object.fromEntries((Object.keys(KIND_LABEL) as Kind[]).map((k) => [k, byKind(k).length])) as Record<Kind, number>;

/** Layers of the map: what can be switched on and off together */
export const LAYERS = [
  { id: 'spiel', label: 'Spielplätze', kinds: ['spiel'] as Kind[], on: true },
  { id: 'bolz', label: 'Bolz- und Basketballplätze', kinds: ['bolz', 'basket'] as Kind[], on: true },
  { id: 'sport', label: 'Sportplätze und Tennisvereine', kinds: ['sport', 'tennis'] as Kind[], on: false },
  { id: 'kita', label: 'Kitas', kinds: ['kita'] as Kind[], on: false },
  { id: 'schule', label: 'Schulen und Offener Ganztag', kinds: ['schule', 'ogs'] as Kind[], on: false },
] as const;


// ---------------------------------------------------------------- Spielplätze per Stadtteil

export type StadtteilRow = { name: string; total: number; playgrounds: number; perPlayground: number | null };
/** For each of the nine Stadtteile: inhabitants (31.12.2025), Spielplätze, inhabitants per Spielplatz; most inhabitants per Spielplatz first */
export const PER_STADTTEIL: StadtteilRow[] = STADTTEILE.map((s) => {
  const playgrounds = byKind('spiel').filter((p) => p.stadtteil === s.name).length;
  return { name: s.name, total: s.total, playgrounds, perPlayground: playgrounds ? s.total / playgrounds : null };
}).sort((a, b) => (b.perPlayground ?? Infinity) - (a.perPlayground ?? Infinity));

const POP = STADTTEILE.reduce((s, t) => s + t.total, 0);
/** town-wide: inhabitants per Spielplatz */
export const PER_PLAYGROUND_ALL = POP / COUNT.spiel;

// ---------------------------------------------------------------- youth centres (no coordinates in the file)

export const YOUTH = jugend
  .map((r) => ({ name: r.name_einrichtung, by: r.trager, addr: r.adresse_standort, ort: r.ortsteil }))
  .sort((a, b) => a.ort.localeCompare(b.ort, 'de') || a.addr.localeCompare(b.addr, 'de'));
