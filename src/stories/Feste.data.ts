/**
 * Local festivals: the city's calendar of Volks- und Heimatfeste 2027 (one entry per festival, with the fairground),
 * the Sankt-Martin processions 2026 (as announced by the organisers, Stand 08.10.2026), the carnival parades of the
 * Rhein-Kreis Neuss 2026 (only those in Grevenbroich), the list of Brauchtumsvereine and the city's list of
 * Stadtschützenorden (only year, place of the festival and club are used here; the names of the people are left out).
 *
 * The places in these files are Ortsteile (villages and quarters such as Münchrath or Südstadt), not the nine
 * statistical Stadtteile of the population figures.
 */
import feste from '../../data/raw/grevenbroich-volks-und-heimatfeste-2027.json';
import martin from '../../data/raw/grevenbroich-sankt-martinsumzuege-2026.json';
import karneval from '../../data/raw/rhein-kreis-neuss-ueberblick-karnevalsumzuege.json';
import vereine from '../../data/raw/grevenbroich-brauchtumsvereine.json';
import orden from '../../data/raw/grevenbroich-stadtschuetzenorden.json';

export const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
export const MONTHS_SHORT = ['Jan', 'Feb', 'März', 'Apr', 'Mai', 'Juni', 'Juli', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
export const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

const utc = (iso: string) => Date.parse(iso + 'T00:00:00Z');
/** whole days from a to b (both yyyy-mm-dd) */
export const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / 864e5);
const parts = (iso: string) => {
  const d = new Date(utc(iso));
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), wd: d.getUTCDay() };
};
/** Fr 23.4. */
export const dayShort = (iso: string) => {
  const p = parts(iso);
  return `${WD[p.wd]} ${p.d}.${p.m + 1}.`;
};
/** Fr 23. April */
export const dayLong = (iso: string) => {
  const p = parts(iso);
  return `${WD[p.wd]} ${p.d}. ${MONTHS[p.m]}`;
};
/** Fr 23. bis Mo 26. April / Fr 30. Juli bis Mo 2. August */
export const rangeLong = (a: string, b: string) => {
  const p = parts(a);
  const q = parts(b);
  return p.m === q.m ? `${WD[p.wd]} ${p.d}. bis ${WD[q.wd]} ${q.d}. ${MONTHS[q.m]}` : `${dayLong(a)} bis ${dayLong(b)}`;
};
/** 23.–26.4. / 30.7.–2.8. */
export const rangeShort = (a: string, b: string) => {
  const p = parts(a);
  const q = parts(b);
  return p.m === q.m ? `${p.d}.–${q.d}.${q.m + 1}.` : `${p.d}.${p.m + 1}.–${q.d}.${q.m + 1}.`;
};
/** today as yyyy-mm-dd in local time */
export const isoToday = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

/** the carnival file says "Innenstadt" where the others say "Stadtmitte" */
const ORT_ALIAS: Record<string, string> = { Innenstadt: 'Stadtmitte' };
const ort = (s: string) => ORT_ALIAS[s] ?? s;

// ---------------------------------------------------------------- Volks- und Heimatfeste

export type Fest = { ort: string; kind: string; start: string; end: string; url: string; lat: number; lon: number; month: string };

/** "23.04. - 26.04.2027" → start and end as yyyy-mm-dd (the year is only given once, at the end) */
export const parseRange = (s: string) => {
  const m = s.match(/^(\d{2})\.(\d{2})\.\s*-\s*(\d{2})\.(\d{2})\.(\d{4})$/);
  if (!m) throw new Error(`unbekanntes Datum: ${s}`);
  const [, d1, m1, d2, m2, y] = m;
  const y1 = Number(m1) > Number(m2) ? Number(y) - 1 : Number(y);
  return { start: `${y1}-${m1}-${d1}`, end: `${y}-${m2}-${d2}` };
};

export const FESTE: Fest[] = feste
  .map((f) => ({ ort: f.stadtteil, kind: f.veranstaltung, ...parseRange(f.datum), url: f.informationen, lat: f.kirmesplatz.lat, lon: f.kirmesplatz.lon, month: f.monat }))
  .sort((a, b) => a.start.localeCompare(b.start) || a.ort.localeCompare(b.ort, 'de'));

export const FEST_YEAR = Number(FESTE[0].start.slice(0, 4));
/** the chart runs over whole months, from the first festival's month to the last one's */
export const SEASON = (() => {
  const first = FESTE[0].start;
  const last = FESTE.reduce((a, f) => (f.end > a ? f.end : a), FESTE[0].end);
  const from = `${first.slice(0, 7)}-01`;
  const lm = parts(last);
  const end = new Date(Date.UTC(lm.y, lm.m + 1, 0)).toISOString().slice(0, 10);
  const months: { iso: string; m: number }[] = [];
  for (let m = parts(from).m; m <= lm.m; m++) months.push({ iso: `${lm.y}-${String(m + 1).padStart(2, '0')}-01`, m });
  return { from, to: end, days: daysBetween(from, end) + 1, months };
})();

export const KINDS = [...new Set(FESTE.map((f) => f.kind))];
export const SCHUETZENFESTE = FESTE.filter((f) => f.kind === 'Schützenfest');
/** the weekend with the most festivals at once */
export const BUSIEST = (() => {
  let best = { day: FESTE[0].start, n: 0 };
  for (let i = 0; i < SEASON.days; i++) {
    const day = new Date(utc(SEASON.from) + i * 864e5).toISOString().slice(0, 10);
    const n = FESTE.filter((f) => f.start <= day && day <= f.end).length;
    if (n > best.n) best = { day, n };
  }
  return best;
})();

// ---------------------------------------------------------------- Sankt Martin 2026

export type Martin = { date: string | null; time: string | null; ort: string; by: string; parade: boolean; fire: boolean; place: string };
export const MARTIN: Martin[] = martin
  .map((r) => ({
    date: r.datum,
    time: r.uhrzeit ? r.uhrzeit.slice(0, 5) : null,
    ort: ort(r.stadtteil),
    by: r.veranstalter,
    parade: r.umzug === 'ja',
    fire: r.brauchtumsfeuer === 'ja',
    place: r.aufstellort_martinsfeuer,
  }))
  .sort((a, b) => (a.date ?? '9').localeCompare(b.date ?? '9') || (a.time ?? '99').localeCompare(b.time ?? '99') || a.ort.localeCompare(b.ort, 'de'));
export const MARTIN_DATED = MARTIN.filter((m) => m.date != null) as (Martin & { date: string })[];
export const MARTIN_UNDATED = MARTIN.filter((m) => m.date == null);
export const MARTIN_DAYS = (() => {
  const first = MARTIN_DATED[0].date;
  const last = MARTIN_DATED[MARTIN_DATED.length - 1].date;
  const out: { iso: string; list: Martin[] }[] = [];
  for (let i = 0; i <= daysBetween(first, last); i++) {
    const iso = new Date(utc(first) + i * 864e5).toISOString().slice(0, 10);
    out.push({ iso, list: MARTIN_DATED.filter((m) => m.date === iso) });
  }
  return out;
})();
export const MARTIN_YEAR = Number(MARTIN_DATED[0].date.slice(0, 4));

// ---------------------------------------------------------------- carnival (Kreis file, Grevenbroich only)

export const KARNEVAL = karneval
  .filter((k) => k.kommune === 'Grevenbroich')
  .map((k) => ({ date: k.datum, time: k.start_uhrzeit.slice(0, 5), ort: ort(k.ortsteil ?? k.kommune), label: k.ortsteil ?? k.kommune, name: k.name_des_umzuges, place: k.treffpunkt_evtl }))
  .sort((a, b) => a.date.localeCompare(b.date));

// ---------------------------------------------------------------- clubs and Stadtschützenorden

export const VEREINE = vereine.map((v) => ({ name: v.bezeichnung, kind: v.kategorie, ort: ort(v.ortsteil), url: v.internet }));

/** per Ortsteil: in which years the city's list has a Stadtschützenorden at the festival there, and how many */
export const ORDEN = (() => {
  const by = new Map<string, Map<number, number>>();
  for (const o of orden) {
    const y = Number(o.jahr);
    const m = by.get(o.fest_ortsteil) ?? new Map<number, number>();
    m.set(y, (m.get(y) ?? 0) + 1);
    by.set(o.fest_ortsteil, m);
  }
  return by;
})();
export const ORDEN_YEARS = [...new Set(orden.map((o) => Number(o.jahr)))].sort((a, b) => a - b);
export const ORDEN_TOTAL = orden.length;
export const ordenFor = (o: string) =>
  [...(ORDEN.get(o) ?? new Map<number, number>()).entries()].sort((a, b) => a[0] - b[0]).map(([year, n]) => ({ year, n }));

// ---------------------------------------------------------------- places

export const ORTE = [...new Set([...FESTE.map((f) => f.ort), ...MARTIN.map((m) => m.ort), ...KARNEVAL.map((k) => k.ort), ...VEREINE.map((v) => v.ort)])].sort(
  (a, b) => a.localeCompare(b, 'de'),
);
