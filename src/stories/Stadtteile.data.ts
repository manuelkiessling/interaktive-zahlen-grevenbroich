/**
 * "Wo wohnen die Grevenbroicher?": the 32 statistical districts at the end of 2025 and 2024, grouped into the nine
 * Stadtteile (the first digit of the district number is the Stadtteil), drawn on a plain SVG map of the Stadtteil
 * outlines, and the town's population since 2012. Everything the component shows is derived here.
 */
import bezirke25 from '../../data/raw/gv-bevoelkerungsdaten_31-12-2025.json';
import bezirke24 from '../../data/raw/bevoelkerungsdaten-31-12-2024.json';
import entwicklung from '../../data/raw/grevenbroich-bevoelkerungsentwicklung.json';
import { STADTTEILE as OUTLINES } from '../data';

type Row = { kennnummer: number | null; statitischer_bezirk: string; gesamt: number; mannlich: number; weiblich: number };

/** "GREVENBROICH STADTMITTE" -> "Grevenbroich Stadtmitte", "FÜRTH/FÜHRTER BERG" -> "Fürth/Führter Berg" */
export const niceName = (s: string) => s.toLocaleLowerCase('de-DE').replace(/(^|[\s\-/])(\p{L})/gu, (_, sep: string, c: string) => sep + c.toLocaleUpperCase('de-DE'));

const districtsOf = (rows: Row[]) => rows.filter((r) => r.kennnummer != null);
const totalOf = (rows: Row[]) => rows.find((r) => r.kennnummer == null)!;

export const TOTAL_2025 = totalOf(bezirke25);
export const TOTAL_2024 = totalOf(bezirke24);

export type District = {
  id: number;
  stadtteil: number;
  name: string;
  total: number;
  men: number;
  women: number;
  prev: number;
  change: number;
};

const prevById = new Map(districtsOf(bezirke24).map((r) => [r.kennnummer!, r]));

export const DISTRICTS: District[] = districtsOf(bezirke25).map((r) => {
  const p = prevById.get(r.kennnummer!);
  if (!p) throw new Error(`Bezirk ${r.kennnummer} fehlt im Vorjahr`);
  return {
    id: r.kennnummer!,
    stadtteil: Math.floor(r.kennnummer! / 100),
    name: niceName(r.statitischer_bezirk),
    total: r.gesamt,
    men: r.mannlich,
    women: r.weiblich,
    prev: p.gesamt,
    change: r.gesamt - p.gesamt,
  };
});

/** Districts whose name differs between the two years (checked in the tests; expected: none) */
export const RENAMED = districtsOf(bezirke25)
  .filter((r) => prevById.get(r.kennnummer!)?.statitischer_bezirk !== r.statitischer_bezirk)
  .map((r) => r.kennnummer!);

// ------------------------------------------------------------------ map projection
// Plain equirectangular projection around the town's mean latitude: at this size (about 15 km) the distortion is
// far below a pixel.
const rings = OUTLINES.map((s) => s.geometry.coordinates[0] as [number, number][]);
const lons = rings.flat().map((p) => p[0]);
const lats = rings.flat().map((p) => p[1]);
const LON0 = Math.min(...lons);
const LAT1 = Math.max(...lats);
const KX = Math.cos((((Math.min(...lats) + LAT1) / 2) * Math.PI) / 180);
export const MAP_W = 500;
const PAD = 14;
const SCALE = (MAP_W - 2 * PAD) / ((Math.max(...lons) - LON0) * KX);
export const MAP_H = Math.round((LAT1 - Math.min(...lats)) * SCALE + 2 * PAD);
const project = ([lon, lat]: [number, number]): [number, number] => [PAD + (lon - LON0) * KX * SCALE, PAD + (LAT1 - lat) * SCALE];

/** area-weighted centroid of a projected ring */
const centroid = (pts: [number, number][]) => {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const f = x0 * y1 - x1 * y0;
    a += f;
    cx += (x0 + x1) * f;
    cy += (y0 + y1) * f;
  }
  return [cx / (3 * a), cy / (3 * a)] as [number, number];
};

const MAX_R = 46;

export type Stadtteil = {
  nr: number;
  name: string;
  total: number;
  prev: number;
  change: number;
  men: number;
  women: number;
  districts: District[];
  path: string;
  cx: number;
  cy: number;
  r: number;
};

const biggest = Math.max(...OUTLINES.map((s) => s.total));

/** The nine Stadtteile, largest first */
export const STADTTEILE: Stadtteil[] = OUTLINES.map((s) => {
  const pts = (s.geometry.coordinates[0] as [number, number][]).map(project);
  const [cx, cy] = centroid(pts);
  const districts = DISTRICTS.filter((d) => d.stadtteil === s.nr).sort((a, b) => b.total - a.total);
  const sum = (k: 'total' | 'prev' | 'men' | 'women') => districts.reduce((a, d) => a + d[k], 0);
  return {
    nr: s.nr,
    name: s.name,
    total: sum('total'),
    prev: sum('prev'),
    change: sum('total') - sum('prev'),
    men: sum('men'),
    women: sum('women'),
    districts,
    path: 'M' + pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L') + 'Z',
    cx,
    cy,
    // circle area proportional to the number of residents
    r: MAX_R * Math.sqrt(sum('total') / biggest),
  };
}).sort((a, b) => b.total - a.total);

export const BY_SIZE = [...DISTRICTS].sort((a, b) => b.total - a.total);
export const LARGEST_DISTRICT = BY_SIZE[0];
export const SMALLEST_DISTRICT = BY_SIZE[BY_SIZE.length - 1];
/** the district with the most uneven share of men and women */
export const MOST_UNEVEN = [...DISTRICTS].sort((a, b) => Math.abs(b.men - b.women) / b.total - Math.abs(a.men - a.women) / a.total)[0];
export const GREW = DISTRICTS.filter((d) => d.change > 0).length;
export const SHRANK = DISTRICTS.filter((d) => d.change < 0).length;

// ------------------------------------------------------------------ the town since 2012
/** every figure in the series is taken at the end of the year */
export const YEAR_END = '31.12.';
export const DEVELOPMENT = entwicklung.map((r) => ({ year: Number(r.jahr), total: r.anzahl })).sort((a, b) => a.year - b.year);
const declines = DEVELOPMENT.filter((d, i) => i > 0 && d.total < DEVELOPMENT[i - 1].total);
/** first year of the series in which the population fell (null if it never did) */
export const FIRST_DECLINE = declines[0] ?? null;
/** true if every year before the first decline was a gain */
export const GREW_UNTIL_THEN = FIRST_DECLINE != null && DEVELOPMENT.filter((d) => d.year < FIRST_DECLINE.year).every((d, i, a) => i === 0 || d.total > a[i - 1].total);
export const PEAK = DEVELOPMENT.reduce((a, b) => (b.total > a.total ? b : a));
export const FIRST = DEVELOPMENT[0];
export const LAST = DEVELOPMENT[DEVELOPMENT.length - 1];

/** round axis ticks for the line chart: about four steps of 1, 2 or 5 times a power of ten */
export const ticks = (lo: number, hi: number) => {
  const raw = (hi - lo) / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let v = Math.floor(lo / step) * step; v <= Math.ceil(hi / step) * step; v += step) out.push(v);
  return out;
};

/** "+20" / "−96" / "±0" with a real minus sign */
export const signed = (n: number, fmt: (n: number) => string) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `−${fmt(-n)}` : '±0');
