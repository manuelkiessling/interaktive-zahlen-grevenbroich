import { describe, expect, it } from 'vitest';
import * as M from '../src/stories/Hochzeiten.data';
import * as F from '../src/stories/Feste.data';
import * as K from '../src/stories/KurzNotiert.data';
import ehe from '../data/raw/grevenbroich-eheschliessungen.json';
import feste from '../data/raw/grevenbroich-volks-und-heimatfeste-2027.json';
import martin from '../data/raw/grevenbroich-sankt-martinsumzuege-2026.json';
import orden from '../data/raw/grevenbroich-stadtschuetzenorden.json';
import lade from '../data/raw/grevenbroich-e-ladesaeulen.json';

describe('Hochzeiten', () => {
  it('one entry per year, without gaps, as in the portal file', () => {
    expect(M.MARRIAGES).toHaveLength(ehe.length);
    M.MARRIAGES.forEach((r, i) => i && expect(r.year).toBe(M.MARRIAGES[i - 1].year + 1));
    expect(M.MARRIAGES.find((r) => r.year === 2019)?.n).toBe(444);
    expect(M.MARRIAGES.find((r) => r.year === 2021)?.n).toBe(259);
  });
  it('most, fewest, latest', () => {
    expect(M.MOST).toEqual({ year: 2017, n: 493 });
    expect(M.FEWEST).toEqual({ year: 2021, n: 259 });
    expect(M.LATEST.year).toBe(2025);
  });
  it('weekly average uses the length of the year', () => {
    expect(M.perWeek({ year: 2025, n: 365 })).toBeCloseTo(7, 6);
    expect(M.dec1(M.perWeek(M.LATEST))).toBe('6,8');
  });
  it('before and after the Corona years: periods and level', () => {
    expect(M.BEFORE.map((r) => r.year)).toEqual([2015, 2016, 2017, 2018, 2019]);
    expect(M.AFTER.map((r) => r.year)).toEqual([2022, 2023, 2024, 2025]);
    expect(M.AFTER_RANGE).toEqual({ min: 332, max: 352 });
    // the later level is clearly lower, by about a quarter
    const drop = (M.BEFORE_MEAN - M.AFTER_MEAN) / M.BEFORE_MEAN;
    expect(drop).toBeGreaterThan(0.2);
    expect(drop).toBeLessThan(0.3);
  });
});

describe('Feste', () => {
  it('every festival date parses and lies in 2027, start before end, a few days long', () => {
    expect(F.FESTE).toHaveLength(feste.length);
    for (const f of F.FESTE) {
      expect(f.start.slice(0, 4)).toBe('2027');
      expect(f.end.slice(0, 4)).toBe('2027');
      const len = F.daysBetween(f.start, f.end);
      expect(len).toBeGreaterThanOrEqual(1);
      expect(len).toBeLessThanOrEqual(5);
      // the month column agrees with the start or the end (Langwaden: monat 2027-08, Termin 30.07.–02.08.)
      expect([f.start.slice(0, 7), f.end.slice(0, 7)]).toContain(f.month);
    }
  });
  it('festivals are sorted by date and start on a weekend or just before', () => {
    F.FESTE.forEach((f, i) => i && expect(f.start >= F.FESTE[i - 1].start).toBe(true));
    for (const f of F.FESTE) expect(['Do', 'Fr', 'Sa']).toContain(F.dayShort(f.start).slice(0, 2));
  });
  it('date formatting', () => {
    expect(F.parseRange('30.07. - 02.08.2027')).toEqual({ start: '2027-07-30', end: '2027-08-02' });
    expect(F.parseRange('30.12. - 02.01.2027')).toEqual({ start: '2026-12-30', end: '2027-01-02' });
    expect(F.rangeLong('2027-04-23', '2027-04-26')).toBe('Fr 23. bis Mo 26. April');
    expect(F.rangeLong('2027-07-30', '2027-08-02')).toBe('Fr 30. Juli bis Mo 2. August');
    expect(F.rangeShort('2027-07-30', '2027-08-02')).toBe('30.7.–2.8.');
    expect(F.dayShort('2026-11-11')).toBe('Mi 11.11.');
    expect(F.isoToday(new Date(2026, 11, 9, 23, 30))).toBe('2026-12-09');
  });
  it('the season covers whole months from the first to the last festival', () => {
    expect(F.SEASON.from).toBe('2027-04-01');
    expect(F.SEASON.to).toBe('2027-10-31');
    expect(F.SEASON.months.map((m) => m.m)).toEqual([3, 4, 5, 6, 7, 8, 9]);
    for (const f of F.FESTE) expect(f.start >= F.SEASON.from && f.end <= F.SEASON.to).toBe(true);
  });
  it('Sankt Martin 2026: all dated processions lie in November 2026, the undated ones are kept apart', () => {
    expect(F.MARTIN).toHaveLength(martin.length);
    expect(F.MARTIN_DATED.length + F.MARTIN_UNDATED.length).toBe(martin.length);
    for (const m of F.MARTIN_DATED) expect(m.date.slice(0, 7)).toBe('2026-11');
    expect(F.MARTIN_DAYS.reduce((s, d) => s + d.list.length, 0)).toBe(F.MARTIN_DATED.length);
    // seen from 09.12.2026 everything is over: the page marks it as past by the reader's clock
    expect(F.MARTIN_DAYS[F.MARTIN_DAYS.length - 1].iso < '2026-12-09').toBe(true);
  });
  it('carnival: only parades in Grevenbroich, Innenstadt counted as Stadtmitte', () => {
    expect(F.KARNEVAL.length).toBeGreaterThan(0);
    expect(F.KARNEVAL.map((k) => k.ort)).not.toContain('Innenstadt');
  });
  it('every place of a festival can be chosen; Stadtschützenorden only by year and place, without names', () => {
    for (const f of F.FESTE) expect(F.ORTE).toContain(f.ort);
    const total = [...F.ORDEN.values()].reduce((s, m) => s + [...m.values()].reduce((a, b) => a + b, 0), 0);
    expect(total).toBe(orden.length);
    for (const o of F.ordenFor('Langwaden')) expect(Object.keys(o)).toEqual(['year', 'n']);
  });
});

describe('Kurz notiert', () => {
  it('library: latest year and ratios', () => {
    expect(K.LIB).toEqual({ year: 2025, visits: 40659, loans: 79091, stock: 28756 });
    expect(K.LIB_PREV?.year).toBe(2024);
  });
  it('charging points add up', () => {
    expect(K.CHARGE.stations).toBe(lade.length);
    expect(K.CHARGE.points).toBe(lade.reduce((s, l) => s + l.anzahl_ladepunkte, 0));
    expect(K.CHARGE.fastPoints).toBeLessThan(K.CHARGE.points);
  });
  it('glass containers, cemeteries, lodging, seniors, sport', () => {
    expect(K.GLASS.sites).toBe(81);
    expect(K.GLASS.fair + K.GLASS.cemetery).toBeLessThan(K.GLASS.sites);
    expect(K.CEMETERIES.inUse + K.CEMETERIES.closed).toBe(K.CEMETERIES.all);
    expect(K.CEMETERIES.jewish).toHaveLength(4);
    expect(K.LODGING.inTown).toBeLessThan(K.LODGING.all);
    expect(K.SENIORS.withoutPlaces).toBe(0);
    expect(K.SPORT.publicPools).toHaveLength(1);
  });
  it('partner towns: plausible distances, nearest first', () => {
    expect(K.PARTNERS).toHaveLength(4);
    expect(K.PARTNERS[0].country).toBe('Niederlande');
    expect(K.PARTNERS[0].km).toBeGreaterThan(40);
    expect(K.PARTNERS[0].km).toBeLessThan(80);
    expect(K.PARTNERS[K.PARTNERS.length - 1].town).toBe('Celje');
    // the reference point lies in the town
    expect(K.CENTRE.lat).toBeGreaterThan(51.05);
    expect(K.CENTRE.lat).toBeLessThan(51.12);
  });
});
