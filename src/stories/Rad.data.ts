/**
 * The bike counter of the Rhein-Kreis Neuss on the Erft-Radweg near Wevelinghoven: induction loops in the path count
 * every bicycle that passes. Two summaries of the hourly portal data (see data/sources.json for the queries):
 * one sum per day, and one sum per weekday and hour over the whole period.
 *
 * The counter has dropped out several times; it then reports 0 for weeks. Such stretches are gaps, not days
 * without cyclists, and are left out of every average here.
 */
import tage from '../../data/raw/radzaehlstelle-grevenbroich-tage.json';
import wochenstunden from '../../data/raw/radzaehlstelle-grevenbroich-wochentag-stunde.json';

export const COUNTER = { lat: 51.098904, lon: 6.60465 };

export const WEEKDAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
export const WD_SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
export const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
export const MONTHS_SHORT = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

/** Zero runs separated by no more than this many counted days are one gap (the counter flickered back briefly) */
export const ISLAND = 3;
/** A year counts as complete (comparable) with at most this many gap days */
export const MAX_GAP_DAYS = 3;

/** ISO weekday 0 = Monday … 6 = Sunday, from a yyyy-mm-dd date */
export const weekdayOf = (iso: string) => (new Date(iso + 'T12:00:00Z').getUTCDay() + 6) % 7;
const addDays = (iso: string, n: number) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const daysInYear = (y: number) => (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 366 : 365);

export type Day = { date: string; n: number; weekday: number; gap: boolean };

const sorted = [...tage].sort((a, b) => a.tag.localeCompare(b.tag));

/**
 * Finds the gaps: runs of days with 0 (or missing from the file), where runs that are only a few counted days
 * apart are merged. Returns the gaps as [from, to] (inclusive).
 */
export function findGaps(days: { date: string; n: number }[], island = ISLAND) {
  // fill in dates missing from the file as zeros
  const full: { date: string; n: number }[] = [];
  for (const d of days) {
    while (full.length && full[full.length - 1].date < d.date && addDays(full[full.length - 1].date, 1) !== d.date)
      full.push({ date: addDays(full[full.length - 1].date, 1), n: 0 });
    full.push(d);
  }
  const runs: { from: number; to: number }[] = [];
  full.forEach((d, i) => {
    if (d.n !== 0) return;
    const last = runs[runs.length - 1];
    if (last && i - last.to - 1 <= island) last.to = i;
    else runs.push({ from: i, to: i });
  });
  return runs.map((r) => ({ from: full[r.from].date, to: full[r.to].date, days: r.to - r.from + 1 }));
}

export const GAPS = findGaps(sorted.map((r) => ({ date: r.tag, n: r.anzahl })));
const inGap = (iso: string) => GAPS.some((g) => g.from <= iso && iso <= g.to);

export const DAYS: Day[] = sorted.map((r) => ({ date: r.tag, n: r.anzahl, weekday: weekdayOf(r.tag), gap: inGap(r.tag) }));
const BY_DATE = new Map(DAYS.map((d) => [d.date, d]));
export const dayAt = (iso: string) => BY_DATE.get(iso) ?? null;
/** Days that were really counted */
export const COUNTED = DAYS.filter((d) => !d.gap);

export const TOTAL = DAYS.reduce((s, d) => s + d.n, 0);
export const FIRST = DAYS[0].date;
/** Last day of the file, and the last day before the final gap (where the counting really ends) */
export const LAST = DAYS[DAYS.length - 1].date;
export const LAST_COUNTED = COUNTED[COUNTED.length - 1].date;
export const GAP_DAYS = DAYS.length - COUNTED.length;

export const TOP_DAY = DAYS.reduce((a, b) => (b.n > a.n ? b : a));
/** Share of counted days with fewer bikes than on `n` */
export const fewerThan = (n: number) => COUNTED.filter((d) => d.n < n).length / COUNTED.length;

// ---------------------------------------------------------------- years

export const YEARS = [...new Set(DAYS.map((d) => Number(d.date.slice(0, 4))))].map((year) => {
  const ds = DAYS.filter((d) => d.date.startsWith(`${year}-`));
  const gapDays = ds.filter((d) => d.gap).length;
  const total = ds.reduce((s, d) => s + d.n, 0);
  const missing = daysInYear(year) - ds.length;
  return { year, total, days: ds.length, gapDays, missing, complete: missing === 0 && gapDays <= MAX_GAP_DAYS };
});
export const COMPLETE_YEARS = YEARS.filter((y) => y.complete);

// ---------------------------------------------------------------- weekday x hour

/**
 * The hour file groups by date_format "e" (day of week). Its numbers 1…7 are Monday…Sunday; tests/traffic.test.ts
 * checks this against the daily file, where the weekday follows from the date.
 */
export const E_TO_WEEKDAY = (e: string) => Number(e) - 1;

/** Counted days per weekday: days with a count above 0 (zero days add nothing to the hour sums either) */
const DAYS_PER_WD = WEEKDAYS.map((_, wd) => DAYS.filter((d) => d.weekday === wd && d.n > 0).length);

/** Sum per weekday (0 = Monday) and hour (0–23), over the whole period */
export const HOUR_SUMS: number[][] = WEEKDAYS.map(() => Array(24).fill(0));
for (const r of wochenstunden) HOUR_SUMS[E_TO_WEEKDAY(r.wochentag)][Number(r.stunde)] += r.anzahl;

/** Average bikes per hour on a counted day of that weekday */
export const HOUR_AVG = HOUR_SUMS.map((hs, wd) => hs.map((n) => n / DAYS_PER_WD[wd]));
/** Average bikes per counted day, per weekday */
export const DAY_AVG = HOUR_SUMS.map((hs, wd) => hs.reduce((a, b) => a + b, 0) / DAYS_PER_WD[wd]);
export const HOUR_MAX = Math.max(...HOUR_AVG.flat());

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
export const WORKDAY_AVG = mean(DAY_AVG.slice(0, 5));
export const SUNDAY_AVG = DAY_AVG[6];
export const SATURDAY_AVG = DAY_AVG[5];
/** Average hour profile Monday–Friday */
export const WORKDAY_HOURS = Array.from({ length: 24 }, (_, h) => mean(HOUR_AVG.slice(0, 5).map((r) => r[h])));
const argmax = (xs: number[], from = 0, to = xs.length) => {
  let best = from;
  for (let i = from; i < to; i++) if (xs[i] > xs[best]) best = i;
  return best;
};
/** Busiest hour on workdays in the morning (before noon) and overall, and on Sundays */
export const WORKDAY_MORNING_PEAK = argmax(WORKDAY_HOURS, 0, 12);
export const WORKDAY_PEAK = argmax(WORKDAY_HOURS);
export const SUNDAY_PEAK = argmax(HOUR_AVG[6]);

// ---------------------------------------------------------------- months

/** Average bikes per counted day in each calendar month, over all years */
export const MONTH_AVG = MONTHS.map((_, m) => {
  const ds = COUNTED.filter((d) => Number(d.date.slice(5, 7)) === m + 1);
  return ds.reduce((s, d) => s + d.n, 0) / ds.length;
});
export const BEST_MONTH = argmax(MONTH_AVG);
export const WORST_MONTH = MONTH_AVG.indexOf(Math.min(...MONTH_AVG));

/** "2,3" – one decimal, German */
export const factor = (a: number, b: number) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(a / b);
/** "Donnerstag, 25. Mai 2017" */
export const longDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return `${WEEKDAYS[weekdayOf(iso)]}, ${d}.\u00a0${MONTHS[m - 1]} ${y}`;
};
/** "8. Dezember 2015" */
export const shortDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d}.\u00a0${MONTHS[m - 1]} ${y}`;
};
