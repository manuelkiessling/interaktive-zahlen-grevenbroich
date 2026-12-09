/**
 * The Stolpersteine in Grevenbroich: one entry per stone, with the inscription as it is on the stone and, separately,
 * the town's table fields (birth date, deportation, fate, date and place of death). The two do not always agree
 * (spellings, dates); both are shown as published. The stones remember victims of the persecution in the NS era
 * (dataset description: "Opfer der Judenvernichtung und der politischen Verfolgung im Nationalsozialismus").
 */
import steine from '../../data/raw/grevenbroich-stolpersteine-gv-18012023.json';
import { stadtteilOf } from '../lib/geo';

/** Place names as the file writes them (without diacritics, with the German name in brackets) → how the page writes them */
const PLACE_NAMES: [RegExp, string][] = [
  [/Lodz/g, 'Łódź'],
  [/Chelmno|Chelmo/g, 'Chełmno'],
  [/Terezin/g, 'Terezín'],
  [/Sobibor/g, 'Sobibór'],
  [/Kazlu Ruda/g, 'Kazlų Rūda'],
  [/\bVL\b/g, 'Vernichtungslager'],
];
export const placeName = (s: string) => PLACE_NAMES.reduce((t, [re, to]) => t.replace(re, to), s);

/** Where people were deported to, as the page lists it; key = the file's value */
const DEPORT: Record<string, { label: string }> = {
  'Riga (Lettland)': { label: 'Riga (Lettland)' },
  'Lodz (Litzmannstadt)': { label: 'Łódź (Litzmannstadt)' },
  'Terezin (Theresienstadt)': { label: 'Theresienstadt (Terezín)' },
  'Auschwitz (Polen)': { label: 'Auschwitz (Polen)' },
  'Sobibor (Polen)': { label: 'Sobibór (Polen)' },
  'Izbica (Polen)': { label: 'Izbica (Polen)' },
  'Minsk (Weißrussland)': { label: 'Minsk (Weißrussland)' },
  Buchenwald: { label: 'Buchenwald' },
};
export const NO_DEPORTATION = 'keine Deportation';
export const UNKNOWN = 'unbekannt oder ohne Angabe';

/** "00.09.1942" → "September 1942", "00.00.1942" → "1942", "1944-07-28 00:00:00" → "28.07.1944" */
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
export function fuzzyDate(s: string | null): string {
  if (!s) return '';
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) return `${iso[3]}.${iso[2]}.${iso[1]}`;
  const de = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(s);
  if (!de) return s;
  const [, d, m, y] = de;
  if (m === '00') return y;
  if (d === '00') return `${MONTHS[+m - 1]} ${y}`;
  return `${d}.${m}.${y}`;
}
const isoDay = (s: string | null) => (s ? s.slice(0, 10).split('-').reverse().join('.') : '');

/** completed years between two yyyy-mm-dd dates */
const ageAt = (born: string, at: string) => {
  const [by, bm, bd] = born.split('-').map(Number);
  const [ay, am, ad] = at.split('-').map(Number);
  return ay - by - (am < bm || (am === bm && ad < bd) ? 1 : 0);
};

export type Stone = {
  nr: number;
  name: string;
  /** "Hier wohnte" or "Hier lernte" … as the stone begins */
  inscription: string;
  /** year of birth: from the birth date, else the "Jg." line of the inscription */
  born: number | null;
  bornDate: string;
  street: string;
  ort: string;
  /** one of the nine official Stadtteile, by the coordinates */
  stadtteil: string;
  lat: number;
  lon: number;
  laid: string;
  deportDate: string;
  /** label as the page lists it; NO_DEPORTATION or UNKNOWN where there was none or nothing is known */
  deport: string;
  /** age at deportation, where birth and deportation date are both given */
  ageDeported: number | null;
  fate: string;
  /** fate grouped for the overview: the file's word, with the flights abroad taken together */
  fateGroup: string;
  died: string;
  diedPlace: string;
  /** stones at the same spot share this key */
  spot: string;
};

export const STONES: Stone[] = steine.map((r) => {
  const p = { lat: r.geo_punkte.lat, lon: r.geo_punkte.lon };
  const s = stadtteilOf(p);
  if (!s) throw new Error(`Stolperstein außerhalb des Stadtgebiets: ${r.lfd_nr}`);
  const jg = /\b[JS][go]\.?\s*(\d{4})/.exec(r.steinbeschriftung);
  const dep = r.deportation_ort;
  return {
    nr: r.lfd_nr,
    name: `${r.vorname} ${r.nachname}`,
    inscription: r.steinbeschriftung.trim(),
    born: r.geburtsdatum ? Number(r.geburtsdatum.slice(0, 4)) : jg ? Number(jg[1]) : null,
    bornDate: isoDay(r.geburtsdatum),
    street: `${r.strasse} ${r.nr}`.trim(),
    ort: r.ortsteil,
    stadtteil: s.name,
    ...p,
    laid: isoDay(r.verlegetag),
    deportDate: isoDay(r.deportation_datum),
    deport: dep === NO_DEPORTATION ? NO_DEPORTATION : dep && DEPORT[dep] ? DEPORT[dep].label : UNKNOWN,
    ageDeported: r.geburtsdatum && r.deportation_datum ? ageAt(r.geburtsdatum, r.deportation_datum) : null,
    fate: r.schicksal,
    fateGroup: r.schicksal.startsWith('Flucht ins Ausland') ? 'Flucht ins Ausland' : r.schicksal,
    died: fuzzyDate(r.sterbedatum),
    diedPlace: r.sterbeort && r.sterbeort !== 'unbekannt' ? placeName(r.sterbeort) : r.sterbeort ? 'unbekannt' : '',
    spot: `${p.lat.toFixed(6)},${p.lon.toFixed(6)}`,
  };
});

export const MURDERED = STONES.filter((s) => s.fate === 'ermordet').length;
/** stones that begin "Hier lernte" (a school, not a home) */
export const LEARNED = STONES.filter((s) => /^Hier lernte/i.test(s.inscription)).length;
export const FIRST_LAID = STONES.map((s) => s.laid).filter(Boolean).map((d) => Number(d.slice(-4))).sort((a, b) => a - b)[0];
export const NOT_LAID_DATE = STONES.filter((s) => !s.laid).length;

/** stones by spot (several stones often lie together in front of one house) */
export const SPOTS = [...new Set(STONES.map((s) => s.spot))]
  .map((key) => {
    const list = STONES.filter((s) => s.spot === key);
    return { key, lat: list[0].lat, lon: list[0].lon, street: [...new Set(list.map((s) => s.street))].join(' / '), ort: list[0].ort, stones: list };
  })
  .sort((a, b) => a.ort.localeCompare(b.ort, 'de') || a.street.localeCompare(b.street, 'de'));

const count = (key: (s: Stone) => string) =>
  Object.entries(STONES.reduce<Record<string, Stone[]>>((m, s) => ((m[key(s)] ??= []).push(s), m), {}))
    .map(([label, stones]) => ({ label, stones }))
    .sort((a, b) => b.stones.length - a.stones.length || a.label.localeCompare(b.label, 'de'));

/** deportation places, most first; "keine Deportation" and "unbekannt" at the end */
export const BY_DEPORT = [
  ...count((s) => s.deport).filter((g) => g.label !== NO_DEPORTATION && g.label !== UNKNOWN),
  ...count((s) => s.deport).filter((g) => g.label === NO_DEPORTATION || g.label === UNKNOWN),
];
export const DEPORTED = STONES.filter((s) => s.deport !== NO_DEPORTATION && s.deport !== UNKNOWN).length;

/** fate as the file says it, most first */
export const BY_FATE = count((s) => s.fateGroup);

/** ages at deportation (where both dates are given) in bins of five years */
export const AGE_BIN = 5;
export const WITH_AGE = STONES.filter((s) => s.ageDeported != null) as (Stone & { ageDeported: number })[];
const MAX_AGE = Math.max(...WITH_AGE.map((s) => s.ageDeported));
export const AGE_BINS = Array.from({ length: Math.floor(MAX_AGE / AGE_BIN) + 1 }, (_, i) => ({
  from: i * AGE_BIN,
  stones: WITH_AGE.filter((s) => Math.floor(s.ageDeported / AGE_BIN) === i).sort((a, b) => a.ageDeported - b.ageDeported),
}));
export const YOUNGEST_AGE = Math.min(...WITH_AGE.map((s) => s.ageDeported));
export const YOUNGEST = WITH_AGE.filter((s) => s.ageDeported === YOUNGEST_AGE);
export const OLDEST_AGE = MAX_AGE;
export const OLDEST = WITH_AGE.filter((s) => s.ageDeported === MAX_AGE);
/** age of majority, for the count of children and young people */
export const ADULT = 18;
export const UNDER_ADULT = WITH_AGE.filter((s) => s.ageDeported < ADULT).length;
