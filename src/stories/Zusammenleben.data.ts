/**
 * "Wie leben die Grevenbroicher zusammen?": private households from the Zensus 2022 (four tables of the same
 * households) and the population by marital status from the town's register (31.12.2025, 31.12.2024).
 */
import groesse from '../../data/raw/grevenbroich-haushalte-nach-haushaltsgroesse.json';
import senioren from '../../data/raw/grevenbroich-haushalte-nach-seniorenstatus-des-haushalts.json';
import familien from '../../data/raw/grevenbroich-haushalte-nach-typ-des-privaten-haushalts-familien.json';
import lebensform from '../../data/raw/grevenbroich-haushalte-nach-typ-des-privaten-haushalts-lebensform.json';
import stand25 from '../../data/raw/grevenbroich-bevoelkerung-nach-familienstand.json';
import stand24 from '../../data/raw/bevoelkerung-nach-familienstand-31-12-2024.json';
import bezirke25 from '../../data/raw/gv-bevoelkerungsdaten_31-12-2025.json';
import { COHORTS, OLDER_GROUP, STAND_YEAR, DEVELOPMENT } from '../data';

/**
 * Reference date of the household tables. It is not in the rows; the dataset descriptions on the portal say
 * "Stichpunkt: 15.05.2022, Herkunft der Daten: ZENSUS 2022 - Statistische Ämter des Bundes und der Länder 2024".
 */
export const ZENSUS_DAY = '15.05.2022';
export const ZENSUS_YEAR = 2022;
/** houses in the unit chart */
export const UNITS = 100;
/** Zensus 2022: "Senioren" are people aged 65 or older on the reference day (see the source note in the component) */
export const SENIOR_AGE = 65;
/** title of the cited article */
export const BW_TITLE = 'Statistisches Landesamt Baden-Württemberg, Monatsheft 3/2026';

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
type RawRow = { anzahl: number; id: number };
const find = <T extends RawRow>(rows: T[], key: (r: T) => string, re: RegExp) => {
  const hit = rows.filter((r) => re.test(norm(key(r))));
  if (hit.length !== 1) throw new Error(`${re}: ${hit.length} Treffer`);
  return hit[0];
};

/** a mark inside a house: A adult, c child, S person aged 65 or older, Y younger person */
export type Mark = 'A' | 'c' | 'S' | 'Y';
export type Group = { key: string; label: string; official: string; count: number; portalPct: number; marks: Mark[] };
export type View = { key: string; tab: string; groups: Group[]; total: number };

const group = <T extends RawRow>(rows: T[], key: (r: T) => string, re: RegExp, g: Omit<Group, 'count' | 'portalPct' | 'official'>): Group => {
  const r = find(rows, key, re);
  return { ...g, official: norm(key(r)), count: r.anzahl, portalPct: r.id };
};
const view = (key: string, tab: string, groups: Group[]): View => ({ key, tab, groups, total: groups.reduce((s, g) => s + g.count, 0) });

const gk = (r: (typeof groesse)[number]) => r.haushaltsgrosse;
const fk = (r: (typeof familien)[number]) => r.haushaltstyp;
const sk = (r: (typeof senioren)[number]) => r.haushalte;

export const SIZE = view('size', 'Wie viele?', [
  group(groesse, gk, /^1 Person$/, { key: 'p1', label: 'allein', marks: ['A'] }),
  group(groesse, gk, /^2 Personen$/, { key: 'p2', label: 'zu zweit', marks: ['A', 'A'] }),
  group(groesse, gk, /^3 Personen$/, { key: 'p3', label: 'zu dritt', marks: ['A', 'A', 'A'] }),
  group(groesse, gk, /^4 Personen$/, { key: 'p4', label: 'zu viert', marks: ['A', 'A', 'A', 'A'] }),
  group(groesse, gk, /^5 Personen$/, { key: 'p5', label: 'zu fünft', marks: ['A', 'A', 'A', 'A', 'A'] }),
  group(groesse, gk, /^6 und mehr Personen$/, { key: 'p6', label: 'zu sechst oder mehr', marks: ['A', 'A', 'A', 'A', 'A', 'A'] }),
]);
/** smallest household size of each group (the last group is "6 and more") */
const SIZES = [1, 2, 3, 4, 5, 6];

export const TYPE = view('type', 'Wer mit wem?', [
  group(familien, fk, /^Einpersonenhaushalte/, { key: 'single', label: 'allein', marks: ['A'] }),
  group(familien, fk, /^Paare ohne Kind/, { key: 'couple', label: 'Paar ohne Kinder', marks: ['A', 'A'] }),
  group(familien, fk, /^Paare mit Kind/, { key: 'family', label: 'Paar mit Kindern', marks: ['A', 'A', 'c'] }),
  group(familien, fk, /^Alleinerziehende/, { key: 'lone', label: 'alleinerziehend', marks: ['A', 'c'] }),
  group(familien, fk, /^Mehrpersonenhaushalte ohne Kernfamilie$/, { key: 'other', label: 'mehrere Personen, aber kein Paar und keine Eltern mit Kind', marks: ['A', 'A', 'A'] }),
]);

export const SENIOR = view('senior', 'Mit Senioren?', [
  group(senioren, sk, /ausschließlich Senioren/, { key: 'old', label: 'nur Senioren', marks: ['S'] }),
  group(senioren, sk, /mit Senioren\/-innen und Jüngeren/, { key: 'mixed', label: 'Senioren und Jüngere', marks: ['S', 'Y'] }),
  group(senioren, sk, /^Haushalte ohne Senioren/, { key: 'young', label: 'keine Senioren', marks: ['Y'] }),
]);

export const VIEWS = [SIZE, TYPE, SENIOR];

/**
 * Whole houses for "von 100": largest remainder, so the units always add up to 100 and a group never gets more
 * than one unit away from its exact share.
 */
export const hundred = (counts: number[]) => {
  const total = counts.reduce((a, b) => a + b, 0);
  const exact = counts.map((c) => (UNITS * c) / total);
  const units = exact.map(Math.floor);
  const order = exact.map((e, i) => ({ i, rest: e - Math.floor(e) })).sort((a, b) => b.rest - a.rest);
  const missing = UNITS - units.reduce((a, b) => a + b, 0);
  for (let k = 0; k < missing; k++) units[order[k].i]++;
  return units;
};

/** the 100 houses of a view, in the order of its groups */
export const houses = (v: View) => {
  const units = hundred(v.groups.map((g) => g.count));
  return v.groups.flatMap((g, gi) => Array.from({ length: units[gi] }, () => gi));
};
export const unitsOf = (v: View) => hundred(v.groups.map((g) => g.count));

/** The four tables describe the same households; their totals differ by a few because the Zensus blurs small amounts (Cell-Key-Methode) */
export const HOUSEHOLDS = Math.round(VIEWS.reduce((s, v) => s + v.total, 0) / VIEWS.length);
export const HOUSEHOLDS_ROUND = Math.round(HOUSEHOLDS / 1000) * 1000;
export const TOTALS_SPREAD = Math.max(...VIEWS.map((v) => v.total)) - Math.min(...VIEWS.map((v) => v.total));

/** People in these households, counting "6 and more" as 6: a lower bound */
export const PERSONS_MIN = SIZE.groups.reduce((s, g, i) => s + g.count * SIZES[i], 0);
export const AVG_MIN = PERSONS_MIN / SIZE.total;
/** the register's count at the end of the Zensus year, for comparison */
export const REGISTER_ZENSUS_YEAR = DEVELOPMENT.find((d) => d.year === ZENSUS_YEAR)!.total;

// ------------------------------------------------------------------ couples and single parents (Lebensform)
const lk = (r: (typeof lebensform)[number]) => r.haushaltstyp;
export const COUPLES = {
  married: find(lebensform, lk, /^Ehepaare$/).anzahl,
  unmarried: find(lebensform, lk, /^Nichteheliche Lebensgemeinschaften$/).anzahl,
  registered: find(lebensform, lk, /^Eingetragene Lebenspartnerschaften$/).anzahl,
};
export const COUPLES_TOTAL = COUPLES.married + COUPLES.unmarried + COUPLES.registered;
export const LONE = {
  mothers: find(lebensform, lk, /^Alleinerziehende Mütter$/).anzahl,
  fathers: find(lebensform, lk, /^Alleinerziehende Väter$/).anzahl,
};
export const LEBENSFORM_ROWS = lebensform.map((r) => ({ label: norm(r.haushaltstyp), count: r.anzahl, portalPct: r.id }));

// ------------------------------------------------------------------ marital status (Melderegister)
type StandRow = { familienstand: string; personen_gesamt: number; mannlich: number; weiblich: number };
export type Status = { key: string; label: string; total: number; men: number; women: number };
const KEYS: [RegExp, string, string][] = [
  [/^Verheiratet$/, 'married', 'verheiratet'],
  [/^Ledig$/, 'single', 'ledig'],
  [/^Geschieden$/, 'divorced', 'geschieden'],
  [/^Verwitwet$/, 'widowed', 'verwitwet'],
  [/^Lebenspartnerschaft$/, 'lp', 'eingetragene Lebenspartnerschaft'],
  [/^Aufgehobene Lebenspartnerschaft$/, 'lpEnded', 'aufgehobene Lebenspartnerschaft'],
  [/^Sonstige/, 'none', 'ohne Eintrag'],
];
const statuses = (rows: StandRow[]) =>
  rows.map((r): Status => {
    const k = KEYS.find(([re]) => re.test(norm(r.familienstand)));
    if (!k) throw new Error(`unbekannter Familienstand: ${r.familienstand}`);
    return { key: k[1], label: k[2], total: r.personen_gesamt, men: r.mannlich, women: r.weiblich };
  });
const ordered = (l: Status[]) => KEYS.map(([, key]) => l.find((s) => s.key === key)).filter((s): s is Status => s != null);

const POP = bezirke25.find((r) => r.kennnummer == null)!;
const s25 = statuses(stand25);
/**
 * 2025: the file has no row for people without an entry (2024 had "Sonstige"); the dataset description says the
 * difference to the population comes from such missing entries. It is computed here from the district total of
 * the same day.
 */
const missing25: Status = {
  key: 'none',
  label: 'ohne Eintrag',
  total: POP.gesamt - s25.reduce((a, s) => a + s.total, 0),
  men: POP.mannlich - s25.reduce((a, s) => a + s.men, 0),
  women: POP.weiblich - s25.reduce((a, s) => a + s.women, 0),
};
export const STATUS_2025 = ordered(s25.some((s) => s.key === 'none') ? s25 : [...s25, missing25]);
export const STATUS_2024 = ordered(statuses(stand24));
export const MISSING_2025 = STATUS_2025.find((s) => s.key === 'none')!;
export const POPULATION_2025 = POP.gesamt;
/** the four large groups drawn as bars */
export const MAIN = STATUS_2025.filter((s) => ['married', 'single', 'divorced', 'widowed'].includes(s.key));
/** registered partnerships, still running or dissolved */
export const PARTNERSHIPS = STATUS_2025.filter((s) => s.key === 'lp' || s.key === 'lpEnded').reduce((a, s) => a + s.total, 0);
export const WIDOWED = STATUS_2025.find((s) => s.key === 'widowed')!;

const WORDS: Record<number, string> = { 2: 'doppelt', 3: 'dreimal', 4: 'viermal', 5: 'fünfmal', 6: 'sechsmal', 7: 'siebenmal', 8: 'achtmal', 9: 'neunmal', 10: 'zehnmal' };
/** 4.0 -> "viermal", 3.97 -> "knapp viermal", 3.7 -> "fast viermal", 4.3 -> "gut viermal", 2.0 -> "doppelt" */
export const times = (r: number) => {
  const n = Math.round(r);
  const w = WORDS[n] ?? `${n}-mal`;
  const d = r - n;
  if (Math.abs(d) < 0.01) return w;
  if (d < 0) return (d > -0.1 ? 'knapp ' : 'fast ') + w;
  return 'gut ' + w;
};
export const WIDOWED_RATIO = WIDOWED.women / WIDOWED.men;

/** Women and men aged 80 or older at the end of the year (birth year STAND_YEAR - 80 or earlier) */
export const OLD_AGE = 80;
const old = COHORTS.filter((c) => c.year <= STAND_YEAR - OLD_AGE);
export const OLD = {
  women: old.reduce((a, c) => a + c.women, 0) + (OLDER_GROUP?.women ?? 0),
  men: old.reduce((a, c) => a + c.men, 0) + (OLDER_GROUP?.men ?? 0),
};

export const dec1 = (n: number) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(n);
