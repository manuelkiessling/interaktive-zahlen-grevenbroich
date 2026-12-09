import { describe, expect, it } from 'vitest';
import tage from '../data/raw/radzaehlstelle-grevenbroich-tage.json';
import wochenstunden from '../data/raw/radzaehlstelle-grevenbroich-wochentag-stunde.json';
import unfallatlas from '../data/raw/grevenbroich-2021-unfallatlas.json';
import sources from '../data/sources.json';
import * as R from '../src/stories/Rad.data';
import * as U from '../src/stories/Unfaelle.data';
import { stadtteilAt } from '../src/lib/townmap';

describe('bike counter', () => {
  it('both summaries add up to the same total', () => {
    const days = tage.reduce((s, r) => s + r.anzahl, 0);
    const hours = wochenstunden.reduce((s, r) => s + r.anzahl, 0);
    expect(hours).toBe(days);
    expect(R.TOTAL).toBe(days);
    expect(R.HOUR_SUMS.flat().reduce((a, b) => a + b, 0)).toBe(days);
    expect(R.YEARS.reduce((s, y) => s + y.total, 0)).toBe(days);
    expect(R.DAYS).toHaveLength(sources['radzaehlstelle-grevenbroich-tage'].records);
    expect(wochenstunden).toHaveLength(7 * 24);
  });

  it('date_format "e" numbers the weekdays 1 = Monday … 7 = Sunday', () => {
    // sum the daily file by the weekday of each date, and the hour file by its "e" number: they must match one to one
    const byDate = Array(7).fill(0);
    for (const r of tage) byDate[R.weekdayOf(r.tag)] += r.anzahl;
    const byE = Array(7).fill(0);
    for (const r of wochenstunden) byE[R.E_TO_WEEKDAY(r.wochentag)] += r.anzahl;
    expect(byE).toEqual(byDate);
    // the sums differ from day to day, so the match cannot be a coincidence of a shifted mapping
    expect(new Set(byDate).size).toBe(7);
    expect(R.weekdayOf('2017-05-25')).toBe(3); // a Thursday
    expect(R.weekdayOf('2025-04-06')).toBe(6); // a Sunday
  });

  it('finds the outages: long runs of zero days, merged across short flickers', () => {
    const g = R.findGaps([
      { date: '2020-01-01', n: 5 },
      { date: '2020-01-02', n: 0 },
      { date: '2020-01-03', n: 0 },
      { date: '2020-01-04', n: 7 }, // flicker inside the outage
      { date: '2020-01-05', n: 0 },
      // 2020-01-06 is missing from the file: a gap day as well
      { date: '2020-01-07', n: 0 },
      { date: '2020-01-08', n: 9 },
      { date: '2020-01-09', n: 9 },
      { date: '2020-01-10', n: 9 },
      { date: '2020-01-11', n: 9 },
      { date: '2020-01-12', n: 0 },
    ]);
    expect(g).toEqual([
      { from: '2020-01-02', to: '2020-01-07', days: 6 },
      { from: '2020-01-12', to: '2020-01-12', days: 1 },
    ]);
  });

  it('the known outages in the portal data', () => {
    const long = R.GAPS.filter((g) => g.days > 7).map((g) => [g.from, g.to]);
    expect(long).toEqual([
      ['2020-04-20', '2020-06-09'],
      ['2023-08-09', '2024-01-31'],
      ['2025-03-14', R.LAST],
    ]);
    // gap days never enter the averages
    expect(R.COUNTED.every((d) => d.n > 0)).toBe(true);
    expect(R.DAYS.filter((d) => d.n === 0).every((d) => d.gap)).toBe(true);
    // the file has no missing dates
    expect(R.DAYS.length).toBe((Date.parse(R.LAST) - Date.parse(R.FIRST)) / 864e5 + 1);
  });

  it('only fully counted years are comparable', () => {
    const complete = R.COMPLETE_YEARS.map((y) => y.year);
    expect(complete).toEqual([2016, 2017, 2018, 2019, 2021, 2022]);
    for (const y of [2015, 2020, 2023, 2024, 2025]) expect(complete).not.toContain(y);
  });

  it('weekday averages are taken over counted days and match the hour grid', () => {
    for (let d = 0; d < 7; d++) {
      const counted = R.DAYS.filter((x) => x.weekday === d && x.n > 0);
      const mean = counted.reduce((s, x) => s + x.n, 0) / counted.length;
      expect(R.DAY_AVG[d]).toBeCloseTo(mean, 6);
    }
    // Sunday is the busiest day at this counter
    expect(R.SUNDAY_AVG).toBe(Math.max(...R.DAY_AVG));
  });

  it('the counter lies in Wevelinghoven', () => {
    expect(stadtteilAt(R.COUNTER.lon, R.COUNTER.lat)).toBe('Wevelinghoven');
  });
});

describe('accidents 2021', () => {
  it('every record is read, with a known category', () => {
    expect(U.ACCIDENTS).toHaveLength(unfallatlas.length);
    expect(U.TOTAL).toBe(sources['grevenbroich-2021-unfallatlas'].records);
    expect(U.KILLED + U.SEVERE + U.LIGHT).toBe(U.TOTAL);
    expect(U.KILLED).toBe(0);
  });
  it('party counts follow the flags of the portal file', () => {
    for (const p of U.PARTIES) expect(U.withParty(p.id).length).toBe(unfallatlas.filter((r) => r[p.field] === '1').length);
    expect(U.withParty('rad').length).toBe(59);
  });
  it('hours add up', () => {
    for (const list of [U.ACCIDENTS, U.withParty('rad'), U.withParty('fuss')]) {
      const h = U.byHour(list);
      expect(h).toHaveLength(24);
      expect(h.reduce((s, x) => s + x.n, 0)).toBe(list.length);
      for (const x of h) expect(x.severe + x.light).toBe(x.n);
    }
    const b = U.busiest(U.ACCIDENTS);
    expect(b.to - b.from).toBe(5);
    expect(b.n).toBe(U.byHour(U.ACCIDENTS).slice(b.from, b.to).reduce((s, x) => s + x.n, 0));
  });
  it('every accident gets a Stadtteil', () => {
    const names = new Set(['Grevenbroich', 'Gustorf', 'Frimmersdorf', 'Kapellen', 'Hemmerden', 'Wevelinghoven', 'Neukirchen', 'Neuenhausen', 'Elsen']);
    for (const a of U.ACCIDENTS) expect(names.has(a.stadtteil)).toBe(true);
  });
});
