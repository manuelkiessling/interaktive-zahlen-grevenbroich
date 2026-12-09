/**
 * Marriages registered by the Standesamt Grevenbroich, one number per year.
 *
 * Like births, the Standesamt counts where the event takes place: every couple married by the Grevenbroich registry
 * office, wherever the two live. Couples from elsewhere marry here, Grevenbroicher marry elsewhere. So the numbers say
 * how busy the registry office is, not how many Grevenbroicher marry.
 */
import ehe from '../../data/raw/grevenbroich-eheschliessungen.json';

export type Year = { year: number; n: number };

export const MARRIAGES: Year[] = ehe.map((r) => ({ year: Number(r.jahr), n: r.anzahl })).sort((a, b) => a.year - b.year);

export const FIRST = MARRIAGES[0];
export const LATEST = MARRIAGES[MARRIAGES.length - 1];
export const MOST = MARRIAGES.reduce((a, b) => (b.n > a.n ? b : a));
export const FEWEST = MARRIAGES.reduce((a, b) => (b.n < a.n ? b : a));

const daysInYear = (y: number) => (Date.UTC(y + 1, 0, 1) - Date.UTC(y, 0, 1)) / 864e5;
/** average weddings per week in a year */
export const perWeek = (r: Year) => r.n / (daysInYear(r.year) / 7);

/**
 * The years of the Corona restrictions, named only as a time span (the data say nothing about causes).
 * Before: all years up to the first of them; after: all years from the end of the second one.
 */
export const CORONA = [2020, 2021] as const;
export const BEFORE = MARRIAGES.filter((r) => r.year < CORONA[0]);
export const AFTER = MARRIAGES.filter((r) => r.year > CORONA[1]);
const mean = (rs: Year[]) => rs.reduce((s, r) => s + r.n, 0) / rs.length;
export const BEFORE_MEAN = mean(BEFORE);
export const AFTER_MEAN = mean(AFTER);
export const AFTER_RANGE = { min: Math.min(...AFTER.map((r) => r.n)), max: Math.max(...AFTER.map((r) => r.n)) };

const d1 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
/** 6,7 */
export const dec1 = (n: number) => d1.format(n);
