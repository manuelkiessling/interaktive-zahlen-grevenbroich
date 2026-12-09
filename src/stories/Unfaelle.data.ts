/**
 * Unfallatlas 2021 for Grevenbroich: every road accident with injured or killed people that the police recorded,
 * with month, weekday, hour and place (no day, no names). Accidents with only damage to property are not in it.
 * The is* flags say who was involved, not who caused the accident.
 */
import raw from '../../data/raw/grevenbroich-2021-unfallatlas.json';
import { stadtteilAt } from '../lib/townmap';

export const YEAR = 2021;

export type Party = 'rad' | 'fuss' | 'krad' | 'pkw' | 'gkfz' | 'sonstig';
type Field = 'istrad' | 'istfuss' | 'istkrad' | 'istpkw' | 'istgkfz' | 'istsonstig';

/** In the order the filter offers them; `with` completes "Unfälle mit …" */
export const PARTIES: { id: Party; field: Field; label: string; with: string }[] = [
  { id: 'rad', field: 'istrad', label: 'Fahrrad', with: 'Fahrrad' },
  { id: 'fuss', field: 'istfuss', label: 'zu Fuß', with: 'Fußgängern' },
  { id: 'krad', field: 'istkrad', label: 'Motorrad, Moped', with: 'Motorrad oder Moped' },
  { id: 'pkw', field: 'istpkw', label: 'Auto', with: 'Auto' },
  { id: 'gkfz', field: 'istgkfz', label: 'Lkw', with: 'Lkw' },
  { id: 'sonstig', field: 'istsonstig', label: 'anderes Fahrzeug', with: 'anderem Fahrzeug' },
];

export const WEEKDAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
export const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

const CATEGORY: Record<string, 'killed' | 'severe' | 'light'> = {
  'Unfall mit Getöteten': 'killed',
  'Unfall mit Schwerverletzten': 'severe',
  'Unfall mit Leichtverletzten': 'light',
};

export type Accident = {
  id: number;
  month: number;
  hour: number;
  weekday: number;
  category: 'killed' | 'severe' | 'light';
  kind: string;
  light: string;
  wet: boolean;
  parties: Party[];
  stadtteil: string;
  lat: number;
  lon: number;
};

export const ACCIDENTS: Accident[] = raw.map((r, i) => {
  const category = CATEGORY[r.ukategorie];
  if (!category) throw new Error(`unbekannte Unfallkategorie: ${r.ukategorie}`);
  const weekday = WEEKDAYS.indexOf(r.uwochentag);
  if (weekday < 0) throw new Error(`unbekannter Wochentag: ${r.uwochentag}`);
  const { lat, lon } = r.geo_point_2d;
  return {
    id: i,
    month: Number(r.umonat),
    hour: Number(r.ustunde),
    weekday,
    category,
    // the portal text has doubled spaces ("einbiegendem / kreuzendem  Fahrzeug")
    kind: r.uart.replace(/\s+/g, ' ').replace(/\s*\/\s*/g, '/'),
    light: r.ulichtverh,
    wet: r.ustrzustan !== 'trocken',
    parties: PARTIES.filter((p) => r[p.field] === '1').map((p) => p.id),
    stadtteil: stadtteilAt(lon, lat),
    lat,
    lon,
  };
});

export const TOTAL = ACCIDENTS.length;
export const count = (list: Accident[], c: Accident['category']) => list.filter((a) => a.category === c).length;
export const KILLED = count(ACCIDENTS, 'killed');
export const SEVERE = count(ACCIDENTS, 'severe');
export const LIGHT = count(ACCIDENTS, 'light');

export const withParty = (p: Party | null) => (p ? ACCIDENTS.filter((a) => a.parties.includes(p)) : ACCIDENTS);
export const PARTY_COUNTS = PARTIES.map((p) => ({ ...p, n: withParty(p.id).length }));

/** Accidents per hour of the day (0–23), split by severity */
export const byHour = (list: Accident[]) =>
  Array.from({ length: 24 }, (_, h) => {
    const at = list.filter((a) => a.hour === h);
    return { hour: h, severe: at.filter((a) => a.category !== 'light').length, light: count(at, 'light'), n: at.length };
  });

/** The `len` consecutive hours with the most accidents: from `from` o'clock to `to` o'clock (exclusive) */
export const busiest = (list: Accident[], len = 5) => {
  const h = byHour(list).map((r) => r.n);
  let best = { from: 0, to: len, n: -1 };
  for (let s = 0; s + len <= 24; s++) {
    const n = h.slice(s, s + len).reduce((a, b) => a + b, 0);
    if (n > best.n) best = { from: s, to: s + len, n };
  }
  return best;
};

/** Of the accidents in `list`, how many also involved party `p` */
export const alsoWith = (list: Accident[], p: Party) => list.filter((a) => a.parties.includes(p)).length;
/** Accidents in `list` with only one kind of road user involved (e.g. a cyclist falling alone, or two cyclists) */
export const onlyOwnKind = (list: Accident[], p: Party) => list.filter((a) => a.parties.length === 1 && a.parties[0] === p).length;
export const inDark = (list: Accident[]) => list.filter((a) => a.light !== 'Tageslicht').length;

/** Below this many accidents the hour chart shows no "busiest hours" mark: too few cases for a pattern */
export const MIN_FOR_PATTERN = 25;
