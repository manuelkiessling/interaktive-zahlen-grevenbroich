import { describe, expect, it } from 'vitest';
import * as S from '../src/stories/Stadtteile.data';
import * as Z from '../src/stories/Zusammenleben.data';
import * as D from '../src/data';
import sources from '../data/sources.json';
import b25 from '../data/raw/gv-bevoelkerungsdaten_31-12-2025.json';
import b24 from '../data/raw/bevoelkerungsdaten-31-12-2024.json';
import fam24 from '../data/raw/bevoelkerung-nach-familienstand-31-12-2024.json';

const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);

describe('Stadtteile: districts and Stadtteile', () => {
  it('both years list the same 32 districts under the same names', () => {
    expect(S.DISTRICTS).toHaveLength(32);
    expect(b24.filter((r) => r.kennnummer != null).map((r) => r.kennnummer).sort()).toEqual(b25.filter((r) => r.kennnummer != null).map((r) => r.kennnummer).sort());
    expect(S.RENAMED).toEqual([]);
  });
  it('districts add up to the total rows, in both years and for women and men', () => {
    for (const rows of [b25, b24]) {
      const d = rows.filter((r) => r.kennnummer != null);
      const t = rows.find((r) => r.kennnummer == null)!;
      expect(sum(d.map((r) => r.gesamt))).toBe(t.gesamt);
      expect(sum(d.map((r) => r.mannlich))).toBe(t.mannlich);
      expect(sum(d.map((r) => r.weiblich))).toBe(t.weiblich);
      // women and men never exceed the total (the rest is "divers" or "ohne Angabe")
      for (const r of d) expect(r.mannlich + r.weiblich).toBeLessThanOrEqual(r.gesamt);
    }
  });
  it('every district belongs to one of the nine Stadtteile with an outline, and each Stadtteil has districts', () => {
    const nrs = new Set(D.STADTTEILE.map((s) => s.nr));
    expect(nrs.size).toBe(9);
    for (const d of S.DISTRICTS) expect(nrs.has(d.stadtteil)).toBe(true);
    for (const s of S.STADTTEILE) expect(s.districts.length).toBeGreaterThan(0);
    expect(sum(S.STADTTEILE.map((s) => s.districts.length))).toBe(S.DISTRICTS.length);
  });
  it('the first district of each Stadtteil (x01) carries the Stadtteil name', () => {
    for (const s of S.STADTTEILE) {
      const first = S.DISTRICTS.find((d) => d.id === s.nr * 100 + 1)!;
      expect(first.name.toLowerCase()).toContain(s.name.toLowerCase());
    }
  });
  it('Stadtteil sums agree with data.ts and with the total, now and a year before', () => {
    for (const s of S.STADTTEILE) expect(s.total).toBe(D.STADTTEILE.find((t) => t.nr === s.nr)!.total);
    expect(sum(S.STADTTEILE.map((s) => s.total))).toBe(S.TOTAL_2025.gesamt);
    expect(sum(S.STADTTEILE.map((s) => s.prev))).toBe(S.TOTAL_2024.gesamt);
    expect(sum(S.STADTTEILE.map((s) => s.change))).toBe(S.TOTAL_2025.gesamt - S.TOTAL_2024.gesamt);
  });
  it('the facts named on the page', () => {
    expect(S.LARGEST_DISTRICT.name).toBe('Grevenbroich Stadtmitte');
    expect(S.SMALLEST_DISTRICT.name).toBe('Neukircher Heide');
    expect(S.MOST_UNEVEN.name).toBe('Industriegebiet-Ost');
    expect(S.niceName('FÜRTH/FÜHRTER BERG')).toBe('Fürth/Führter Berg');
  });
  it('the yearly series agrees with the district files and grows until its first decline', () => {
    expect(S.DEVELOPMENT.find((d) => d.year === 2025)!.total).toBe(S.TOTAL_2025.gesamt);
    expect(S.DEVELOPMENT.find((d) => d.year === 2024)!.total).toBe(S.TOTAL_2024.gesamt);
    expect(S.FIRST_DECLINE?.year).toBe(2025);
    expect(S.GREW_UNTIL_THEN).toBe(true);
    expect(S.PEAK.year).toBe(2024);
    S.DEVELOPMENT.forEach((d, i) => i && expect(d.year).toBe(S.DEVELOPMENT[i - 1].year + 1));
  });
  it('map: circle areas follow the population, everything lies inside the drawing', () => {
    const [a, b] = S.STADTTEILE;
    expect((a.r / b.r) ** 2).toBeCloseTo(a.total / b.total, 6);
    for (const s of S.STADTTEILE) {
      expect(s.cx).toBeGreaterThan(0);
      expect(s.cx).toBeLessThan(S.MAP_W);
      expect(s.cy).toBeGreaterThan(0);
      expect(s.cy).toBeLessThan(S.MAP_H);
    }
    expect(S.ticks(64642, 69123)).toEqual([64000, 66000, 68000, 70000]);
  });
});

describe('Zusammenleben: households (Zensus 2022)', () => {
  it('the percentages in the portal files match our own (1 decimal, against the sum of each table)', () => {
    for (const v of Z.VIEWS) for (const g of v.groups) expect(Math.abs(g.portalPct - (100 * g.count) / v.total)).toBeLessThan(0.06);
    for (const r of Z.LEBENSFORM_ROWS) expect(Math.abs(r.portalPct - (100 * r.count) / Z.SIZE.total)).toBeLessThan(0.06);
  });
  it('the four tables describe the same households: totals within a few of each other', () => {
    expect(Z.TOTALS_SPREAD).toBeLessThanOrEqual(10);
    expect(sum(Z.LEBENSFORM_ROWS.map((r) => r.count)) - Z.SIZE.total).toBeLessThanOrEqual(10);
    // the dataset descriptions give 29.942 households
    for (const v of Z.VIEWS) expect(Math.abs(v.total - 29942)).toBeLessThanOrEqual(5);
    // one-person households are the same in all tables
    const single = Z.SIZE.groups[0].count;
    expect(Z.TYPE.groups.find((g) => g.key === 'single')!.count).toBe(single);
    expect(Z.LEBENSFORM_ROWS.find((r) => r.label.startsWith('Einpersonen'))!.count).toBe(single);
  });
  it('couples and single parents agree between the two household-type tables (up to the Zensus blur)', () => {
    const couples = Z.TYPE.groups.filter((g) => g.key === 'couple' || g.key === 'family').reduce((a, g) => a + g.count, 0);
    expect(Math.abs(Z.COUPLES_TOTAL - couples)).toBeLessThanOrEqual(5);
    expect(Math.abs(Z.LONE.mothers + Z.LONE.fathers - Z.TYPE.groups.find((g) => g.key === 'lone')!.count)).toBeLessThanOrEqual(5);
  });
  it('the 100 houses add up and stay within one house of the exact share', () => {
    for (const v of Z.VIEWS) {
      const u = Z.unitsOf(v);
      expect(sum(u)).toBe(100);
      expect(Z.houses(v)).toHaveLength(100);
      v.groups.forEach((g, i) => expect(Math.abs(u[i] - (100 * g.count) / v.total)).toBeLessThan(1));
    }
    expect(Z.unitsOf(Z.SIZE)[0]).toBe(39);
  });
  it('people in households (lower bound) stay below the registered population', () => {
    expect(Z.PERSONS_MIN).toBe(63285);
    expect(Z.PERSONS_MIN).toBeLessThan(Z.REGISTER_ZENSUS_YEAR);
    expect(Z.REGISTER_ZENSUS_YEAR).toBe(68656);
  });
  it('the household tables are published under dl-de/by-2-0 (attribution is required)', () => {
    for (const id of ['grevenbroich-haushalte-nach-haushaltsgroesse', 'grevenbroich-haushalte-nach-seniorenstatus-des-haushalts', 'grevenbroich-haushalte-nach-typ-des-privaten-haushalts-familien', 'grevenbroich-haushalte-nach-typ-des-privaten-haushalts-lebensform'] as const)
      expect(sources[id].license).toBe('Datenlizenz Deutschland Namensnennung 2.0');
  });
});

describe('Zusammenleben: marital status (Melderegister)', () => {
  it('2025: the rows plus "ohne Eintrag" give the population of the same day', () => {
    expect(sum(Z.STATUS_2025.map((s) => s.total))).toBe(Z.POPULATION_2025);
    expect(Z.MISSING_2025.total).toBe(1435);
    expect(Z.MISSING_2025.total).toBeGreaterThan(0);
    // women and men of the missing row are not negative
    expect(Z.MISSING_2025.men).toBeGreaterThanOrEqual(0);
    expect(Z.MISSING_2025.women).toBeGreaterThanOrEqual(0);
  });
  it('2024: the file already contains "Sonstige" and adds up to the population', () => {
    expect(sum(fam24.map((r) => r.personen_gesamt))).toBe(S.TOTAL_2024.gesamt);
    expect(sum(Z.STATUS_2024.map((s) => s.total))).toBe(S.TOTAL_2024.gesamt);
    for (const r of fam24) expect(r.mannlich + r.weiblich).toBe(r.personen_gesamt);
  });
  it('widowed: the numbers named on the page', () => {
    expect(Z.WIDOWED.women).toBe(3680);
    expect(Z.WIDOWED.men).toBe(926);
    expect(Z.times(Z.WIDOWED_RATIO)).toBe('knapp viermal');
    expect(Z.times(2)).toBe('doppelt');
    expect(Z.times(3.7)).toBe('fast viermal');
    expect(Z.times(4.3)).toBe('gut viermal');
    expect(Z.OLD.women).toBeGreaterThan(Z.OLD.men);
  });
  it('the main groups and the small ones cover every row', () => {
    expect(Z.MAIN.map((s) => s.key)).toEqual(['married', 'single', 'divorced', 'widowed']);
    expect(sum(Z.MAIN.map((s) => s.total)) + Z.PARTNERSHIPS + Z.MISSING_2025.total).toBe(Z.POPULATION_2025);
  });
});
