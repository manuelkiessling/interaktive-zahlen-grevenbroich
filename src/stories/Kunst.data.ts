/**
 * Art in public space: the town's list of 68 works (sculptures, fountains, steles, memorials) with artist, year of
 * installation, place and a description written by the town (Fachbereich Kultur). The descriptions are shown as they are.
 */
import kunst from '../../data/raw/grevenbroich-kunst-im-offenen-raum.json';
import { stadtteilOf } from '../lib/geo';

/** Two titles carry an obvious typing error in the file; the descriptions give the right word */
export const TITLE_FIX: Record<number, string> = {
  32: 'Junge mit Rad', // file: "Junge mir Rad"
  58: 'Stürmische Zeiten', // file: "Stümische Zeiten"; the description speaks of figures that "einem Sturm trotzen"
};

export type Work = {
  nr: number;
  name: string;
  artist: string;
  /** year of installation; null where the file has none */
  year: number | null;
  /** place as given ("Stadtpark Grevenbroich, Mäanderinsel") */
  place: string;
  /** village or quarter as given, may be empty */
  ort: string;
  /** one of the nine official Stadtteile, by the coordinates */
  stadtteil: string;
  text: string;
  lat: number;
  lon: number;
};

export const WORKS: Work[] = kunst
  .map((r) => {
    const p = { lat: r.geo_koordinaten.lat, lon: r.geo_koordinaten.lon };
    const s = stadtteilOf(p);
    if (!s) throw new Error(`Kunstwerk außerhalb des Stadtgebiets: ${r.name}`);
    return {
      nr: r.lfd_nr,
      name: TITLE_FIX[r.lfd_nr] ?? r.name,
      artist: r.kunstler ?? '',
      year: r.aufstellung ? Number(r.aufstellung) : null,
      place: r.ort,
      ort: r.ortsteil ?? '',
      stadtteil: s.name,
      text: r.beschreibung ?? '',
      ...p,
    };
  })
  .sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999) || a.name.localeCompare(b.name, 'de'));

export const DATED = WORKS.filter((w) => w.year != null) as (Work & { year: number })[];
export const UNDATED = WORKS.filter((w) => w.year == null);
export const OLDEST = DATED[0];
export const NEWEST = DATED[DATED.length - 1];

/** works installed in the 1980s and 1990s */
export const EIGHTIES_NINETIES = DATED.filter((w) => w.year >= 1980 && w.year <= 1999).length;

/** artists with the most works, most first */
export const BY_ARTIST = Object.entries(
  WORKS.filter((w) => w.artist).reduce<Record<string, number>>((m, w) => ((m[w.artist] = (m[w.artist] ?? 0) + 1), m), {}),
)
  .map(([artist, n]) => ({ artist, n }))
  .sort((a, b) => b.n - a.n || a.artist.localeCompare(b.artist, 'de'));

/** the time line groups the years in bins of this many years */
export const BIN = 5;
export const FIRST_BIN = Math.floor(OLDEST.year / BIN) * BIN;
export const LAST_BIN = Math.floor(NEWEST.year / BIN) * BIN;
/** bins from the oldest to the newest work, each with its works (oldest at the bottom) */
export const BINS = Array.from({ length: (LAST_BIN - FIRST_BIN) / BIN + 1 }, (_, i) => {
  const from = FIRST_BIN + i * BIN;
  return { from, to: from + BIN - 1, works: DATED.filter((w) => w.year >= from && w.year < from + BIN) };
});
export const MAX_IN_BIN = Math.max(...BINS.map((b) => b.works.length));

/** the work shown first: Alt-Elfgen, about the village given up for the open-cast mine */
export const START = WORKS.find((w) => w.nr === 2)!;

/** works per decade, for the table */
export const DECADES = [...new Set(DATED.map((w) => Math.floor(w.year / 10) * 10))].map((d) => ({ decade: d, n: DATED.filter((w) => Math.floor(w.year / 10) * 10 === d).length }));
