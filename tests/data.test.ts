import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import * as D from '../src/data';
import sources from '../data/sources.json';
import raw from '../data/raw/stadtteile_grevenbroich.json';

describe('the portal files agree with each other', () => {
  it('cohorts, districts and the yearly total give the same population', () => {
    expect(D.POPULATION).toBe(D.DISTRICT_TOTAL.gesamt);
    expect(D.DISTRICTS.reduce((s, d) => s + d.total, 0)).toBe(D.DISTRICT_TOTAL.gesamt);
    expect(D.DEVELOPMENT.at(-1)).toEqual({ year: D.STAND_YEAR, total: D.POPULATION });
  });
  it('the nine Stadtteile cover every statistical district', () => {
    expect(D.STADTTEILE).toHaveLength(9);
    expect(D.STADTTEILE.reduce((s, t) => s + t.total, 0)).toBe(D.POPULATION);
  });
  it('the simplified outlines stay within a few metres of the portal outlines', () => {
    for (const s of raw) {
      const t = D.STADTTEILE.find((x) => x.name === s.stadtteil)!;
      const ring = t.geometry.coordinates[0];
      // every kept point is a (rounded) point of the raw ring, and the ring keeps its extent
      const rawRing = s.geo_shape.geometry.coordinates[0] as [number, number][];
      for (const [x, y] of ring) expect(rawRing.some(([a, b]) => Math.abs(a - x) < 1e-5 && Math.abs(b - y) < 1e-5)).toBe(true);
      const ext = (r: number[][], i: number) => [Math.min(...r.map((p) => p[i])), Math.max(...r.map((p) => p[i]))];
      for (const i of [0, 1]) ext(ring, i).forEach((v, k) => expect(Math.abs(v - ext(rawRing, i)[k])).toBeLessThan(1e-4));
    }
  });
  it('cohorts run without gaps up to the snapshot year', () => {
    const years = D.COHORTS.map((c) => c.year);
    expect(years.at(-1)).toBe(D.STAND_YEAR);
    years.forEach((y, i) => i && expect(y).toBe(years[i - 1] + 1));
    expect(D.OLDER_GROUP?.to).toBe(years[0] - 1);
    // women and men never add up to more than the total (the rest is "divers" or "ohne Angabe")
    for (const c of D.COHORTS) expect(c.men + c.women).toBeLessThanOrEqual(c.total);
  });
  it('the snapshot date matches the dataset title', () => {
    expect(sources['grevenbroich-die-bevoelkerung-nach-geburtsjahrgaengen'].title).toContain(D.STAND);
    expect(sources['gv-bevoelkerungsdaten_31-12-2025'].title).toContain(D.STAND);
  });
  it('births: the year of the closure is where the registered numbers break off', () => {
    const b = Object.fromEntries(D.REGISTERED_BIRTHS.map((r) => [r.year, r.births]));
    expect(b[2020]).toBeGreaterThan(5 * b[2021]);
    for (const y of [2022, 2023, 2024, 2025]) expect(b[y]).toBeLessThan(10);
  });
  it('every map point lies in the town area', () => {
    for (const p of [...D.DEFIS, ...D.RESCUE_POINTS, ...D.BLACKOUT_POINTS]) {
      expect(p.lat).toBeGreaterThan(51.0);
      expect(p.lat).toBeLessThan(51.17);
      expect(p.lon).toBeGreaterThan(6.5);
      expect(p.lon).toBeLessThan(6.72);
    }
  });
});

/** Numbers on the page come from the data: markup text holds no amounts of its own (years are fine). */
/** removes every {…} expression, nested braces included */
const stripExpressions = (s: string) => {
  let out = '';
  let depth = 0;
  for (const ch of s) {
    if (ch === '{') depth++;
    else if (ch === '}') depth = Math.max(0, depth - 1);
    else if (depth === 0) out += ch;
  }
  return out;
};

describe('no hand-typed numbers in the markup', () => {
  const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
  for (const f of files('src').filter((f) => f.endsWith('.svelte'))) {
    it(f, () => {
      const markup = stripExpressions(readFileSync(f, 'utf8'))
        .replace(/<script[\s\S]*?<\/script>/g, '')
        .replace(/<style[\s\S]*?<\/style>/g, '')
        .replace(/<[^>]*>/g, ' ');
      const numbers = [...markup.matchAll(/(?<![A-Za-z])\d[\d.,]*/g)].map((m) => m[0]).filter((n) => !/^(19|20)\d\d$/.test(n) && n !== '112');
      expect(numbers).toEqual([]);
    });
  }
});
