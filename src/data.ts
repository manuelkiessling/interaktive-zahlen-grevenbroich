/**
 * The only place where the site reads the portal files (data/raw). Components get typed, derived values from here
 * and never contain numbers of their own; tests/data.test.ts checks the files against each other.
 */
import sources from '../data/sources.json';
import jg25 from '../data/raw/grevenbroich-die-bevoelkerung-nach-geburtsjahrgaengen.json';
import jg24 from '../data/raw/bevoelkerung-nach-geburtsjahrgaengen-31-12-2024.json';
import bezirke25 from '../data/raw/gv-bevoelkerungsdaten_31-12-2025.json';
import entwicklung from '../data/raw/grevenbroich-bevoelkerungsentwicklung.json';
import geburten from '../data/raw/grevenbroich-geburten.json';
import defis from '../data/raw/grevenbroich-defibrillatoren.json';
import rettung from '../data/raw/grevenbroich-rettungspunkte.json';
import notanlauf from '../data/raw/grevenbroich-notanlaufstellen-flaechendeckender-stromausfall.json';
// simplified outlines, derived from data/raw/stadtteile_grevenbroich.json by tools/derive-geometry.ts
import stadtteile from './generated/stadtteile.json';

export type SourceId = keyof typeof sources;
export const SOURCES = sources;

/** Date of the population snapshot all "Jahrgang" figures refer to */
export const STAND = '31.12.2025';
export const STAND_YEAR = 2025;

export type Cohort = { year: number; total: number; men: number; women: number };

const cohorts = (rows: { geburtsjahrgang: string; gesamt: number; mannlich: number; weiblich: number }[]) => {
  const single: Cohort[] = [];
  let older: Cohort | null = null;
  for (const r of rows) {
    const c = { year: Number(r.geburtsjahrgang), total: r.gesamt, men: r.mannlich, women: r.weiblich };
    if (/^\d{4}$/.test(r.geburtsjahrgang)) single.push(c);
    else {
      // the oldest cohorts come as one group "1924 - 1920"
      const [to, from] = r.geburtsjahrgang.split('-').map((s) => Number(s.trim()));
      older = { ...c, year: Math.min(to, from) };
    }
  }
  single.sort((a, b) => a.year - b.year);
  return { single, older: older as Cohort | null };
};

const c25 = cohorts(jg25);
/** One entry per birth year, oldest first; the years before the first single year are grouped in `olderGroup` */
export const COHORTS = c25.single;
export const OLDER_GROUP = c25.older ? { ...c25.older, from: c25.older.year, to: COHORTS[0].year - 1 } : null;
export const POPULATION = COHORTS.reduce((s, c) => s + c.total, 0) + (OLDER_GROUP?.total ?? 0);
export const COHORTS_2024 = cohorts(jg24).single;

/** Largest single cohort(s): several years can share the top size */
const TOP = Math.max(...COHORTS.map((c) => c.total));
export const LARGEST = COHORTS.filter((c) => c.total === TOP);

/** People born before / after a year (inclusive counts), for "older than x %" */
export const olderThan = (year: number) => COHORTS.filter((c) => c.year < year).reduce((s, c) => s + c.total, 0) + (OLDER_GROUP?.total ?? 0);
export const youngerThan = (year: number) => COHORTS.filter((c) => c.year > year).reduce((s, c) => s + c.total, 0);
/** Rank of a cohort by size, 1 = largest */
export const rank = (year: number) => {
  const c = COHORTS.find((c) => c.year === year);
  return c ? COHORTS.filter((d) => d.total > c.total).length + 1 : null;
};

/** Median birth year: half of the population is born in this year or earlier */
export const MEDIAN_YEAR = (() => {
  let acc = OLDER_GROUP?.total ?? 0;
  for (const c of COHORTS) {
    acc += c.total;
    if (acc >= POPULATION / 2) return c.year;
  }
  return COHORTS[COHORTS.length - 1].year;
})();

/** Population per year (31.12.) */
export const DEVELOPMENT = entwicklung.map((r) => ({ year: Number(r.jahr), total: r.anzahl })).sort((a, b) => a.year - b.year);

/** Statistical districts (31.12.2025); the first digit of the number is the Stadtteil */
export const DISTRICTS = bezirke25
  .filter((r) => r.kennnummer != null)
  .map((r) => ({ id: Number(r.kennnummer), name: r.statitischer_bezirk, total: r.gesamt, men: r.mannlich, women: r.weiblich }));
export const DISTRICT_TOTAL = bezirke25.find((r) => r.kennnummer == null)!;

/** Births registered by the Standesamt Grevenbroich, i.e. children born in the town (place of birth) */
export const REGISTERED_BIRTHS = geburten.map((r) => ({ year: Number(r.jahr), births: r.anzahl_geburten })).sort((a, b) => a.year - b.year);
/** For every year with registered births: the cohort as it lives in Grevenbroich at STAND */
export const BIRTHS_VS_COHORT = REGISTERED_BIRTHS.map((b) => ({ ...b, cohort: COHORTS.find((c) => c.year === b.year)?.total ?? null }));
/** The same comparison with the snapshot taken at the end of that very year (available for the last two years) */
export const SAME_YEAR = [
  { year: STAND_YEAR - 1, births: REGISTERED_BIRTHS.find((b) => b.year === STAND_YEAR - 1)!.births, cohort: COHORTS_2024.find((c) => c.year === STAND_YEAR - 1)!.total },
  { year: STAND_YEAR, births: REGISTERED_BIRTHS.find((b) => b.year === STAND_YEAR)!.births, cohort: COHORTS.find((c) => c.year === STAND_YEAR)!.total },
];

// ---------------------------------------------------------------- emergency map

export type Access = 'immer' | 'oeffnung' | 'sport' | 'unbekannt';
const ACCESS: Record<string, Access> = {
  'ohne Einschränkung': 'immer',
  'während der Öffnungszeiten': 'oeffnung',
  'während des Sportbetriebs': 'sport',
  'keine Informationen': 'unbekannt',
};
export const ACCESS_LABEL: Record<Access, string> = {
  immer: 'rund um die Uhr',
  oeffnung: 'während der Öffnungszeiten',
  sport: 'während des Sportbetriebs',
  unbekannt: 'keine Angabe',
};

export type Defi = { nr: number; stadtteil: string; name: string; spot: string; street: string; access: Access; lat: number; lon: number };
export const DEFIS: Defi[] = defis.map((d) => {
  const access = ACCESS[d.zuganglichkeit];
  if (!access) throw new Error(`unbekannte Zugänglichkeit: ${d.zuganglichkeit}`);
  return { nr: d.nr, stadtteil: d.stadtteil, name: d.standort, spot: d.standplatz === 'keine Informationen' ? '' : d.standplatz, street: d.strasse, access, lat: d.geokoordinaten.lat, lon: d.geokoordinaten.lon };
});

export const RESCUE_POINTS = rettung.map((r) => ({ id: r.rettungspunktbezeichnung, place: r.ortsbeschreibung_des_rettungspunktes, active: r.status === 'aktiv', lat: r.geopunkt.lat, lon: r.geopunkt.lon }));

export const BLACKOUT_POINTS = notanlauf.map((n) => ({ name: n.gebaude, stadtteil: n.ortsteil, street: n.anschrift, kind: n.typ, lat: n.geo_point_2d.lat, lon: n.geo_point_2d.lon }));

/** The nine Stadtteile as GeoJSON polygons, with their population (sum of their statistical districts) */
export const STADTTEILE = stadtteile
  .map((s) => {
    const nr = Number(s.stadtteil_nr);
    const total = DISTRICTS.filter((d) => Math.floor(d.id / 100) === nr).reduce((a, d) => a + d.total, 0);
    return { nr, name: s.stadtteil, total, geometry: s.geometry as GeoJSON.Polygon };
  })
  .sort((a, b) => a.nr - b.nr);
