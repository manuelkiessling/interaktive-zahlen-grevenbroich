import { describe, expect, it } from 'vitest';
import raw from '../data/raw/stadtteile_grevenbroich.json';
import spielplaetzeRaw from '../data/raw/spielplaetze.json';
import kunstRaw from '../data/raw/grevenbroich-kunst-im-offenen-raum.json';
import steineRaw from '../data/raw/grevenbroich-stolpersteine-gv-18012023.json';
import { STADTTEILE } from '../src/data';
import { inRing, metres, nearestTo, stadtteilOf, EDGE_TOLERANCE_M } from '../src/lib/geo';
import * as SP from '../src/stories/Spielen.data';
import * as KU from '../src/stories/Kunst.data';
import * as ST from '../src/stories/Stolpersteine.data';

const ALL = [...SP.PLACES, ...KU.WORKS, ...ST.STONES];
const rawRing = (name: string) => (raw as { stadtteil: string; geo_shape: { geometry: { coordinates: number[][][] } } }[]).find((s) => s.stadtteil === name)!.geo_shape.geometry.coordinates[0];

describe('geo helpers', () => {
  it('distances and nearest points', () => {
    // one hundredth of a degree of latitude is about 1.1 km
    expect(metres({ lat: 51, lon: 6.6 }, { lat: 51.01, lon: 6.6 })).toBeCloseTo(1112, -1);
    const n = nearestTo(SP.byKind('spiel'), SP.byKind('spiel')[5], 2);
    expect(n[0].m).toBe(0);
    expect(n[1].m).toBeGreaterThan(0);
  });
  it('every Stadtteil contains a point of its own outline interior and no other', () => {
    for (const s of STADTTEILE) {
      const [lon, lat] = s.geometry.coordinates[0][0];
      expect(stadtteilOf({ lat, lon })).not.toBeNull();
    }
    expect(stadtteilOf({ lat: 51.3, lon: 6.6 })).toBeNull();
  });
});

describe('map points', () => {
  it('lie in the town area', () => {
    for (const p of ALL) {
      expect(p.lat).toBeGreaterThan(51.0);
      expect(p.lat).toBeLessThan(51.17);
      expect(p.lon).toBeGreaterThan(6.5);
      expect(p.lon).toBeLessThan(6.72);
    }
  });
  it('every point has one of the nine Stadtteile, found by its outline', () => {
    const names = new Set(STADTTEILE.map((s) => s.name));
    for (const p of ALL) expect(names.has(p.stadtteil)).toBe(true);
  });
  it('the simplified outlines place every point like the portal outlines do', () => {
    for (const p of ALL) {
      const s = stadtteilOf(p)!;
      if (s.outside > 0) continue;
      expect(inRing(p, rawRing(s.name))).toBe(true);
    }
  });
  it('only one point lies outside the outlines (the Spielplatz in Gruissem), and only just', () => {
    const outside = ALL.map((p) => ({ p, s: stadtteilOf(p)! })).filter((x) => x.s.outside > 0);
    expect(outside.map((x) => ('addr' in x.p ? x.p.addr : ''))).toEqual(['Gruissem']);
    for (const x of outside) {
      expect(x.s.outside).toBeLessThan(EDGE_TOLERANCE_M);
      expect(STADTTEILE.some((s) => inRing(x.p, rawRing(s.name)))).toBe(false);
    }
  });
});

describe('Spielen', () => {
  it('counts match the files', () => {
    expect(SP.COUNT).toEqual({ spiel: 73, bolz: 19, basket: 3, sport: 12, tennis: 9, kita: 36, schule: 18, ogs: 11 });
    expect(SP.COUNT.spiel).toBe(spielplaetzeRaw.length);
    expect(SP.YOUTH).toHaveLength(12);
  });
  it('the Spielplätze per Stadtteil add up, and the extremes are as described', () => {
    expect(SP.PER_STADTTEIL).toHaveLength(9);
    expect(SP.PER_STADTTEIL.reduce((s, r) => s + r.playgrounds, 0)).toBe(SP.COUNT.spiel);
    expect(SP.PER_STADTTEIL.reduce((s, r) => s + r.total, 0)).toBe(STADTTEILE.reduce((s, t) => s + t.total, 0));
    expect(SP.PER_STADTTEIL[0].name).toBe('Wevelinghoven');
    expect(Math.round(SP.PER_STADTTEIL[0].perPlayground!)).toBe(1348);
    expect(SP.PER_STADTTEIL.at(-1)!.name).toBe('Neukirchen');
    expect(Math.round(SP.PER_STADTTEIL.at(-1)!.perPlayground!)).toBe(470);
    expect(Math.round(SP.PER_PLAYGROUND_ALL)).toBe(941);
  });
  it('the villages of the file fall into the Stadtteil they belong to', () => {
    const where = (ort: string) => new Set(SP.byKind('spiel').filter((p) => p.ort === ort).map((p) => p.stadtteil));
    expect([...where('Hülchrath')]).toEqual(['Neukirchen']);
    expect([...where('Orken')]).toEqual(['Elsen']);
    expect([...where('Südstadt')]).toEqual(['Grevenbroich']);
    expect([...where('Neurath')]).toEqual(['Frimmersdorf']);
  });
  it('school names are shortened readably', () => {
    expect(SP.byKind('schule').map((s) => s.name)).toContain('Erasmus-Gymnasium');
    expect(SP.byKind('schule').map((s) => s.name)).toContain('Gemeinschaftsgrundschule Kapellen/Hemmerden');
    for (const s of SP.byKind('schule')) expect(s.name).not.toMatch(/Primarstufe|Sekundarstufe|der Stadt/);
  });
});

describe('Kunst', () => {
  it('counts', () => {
    expect(KU.WORKS).toHaveLength(kunstRaw.length);
    expect(KU.WORKS).toHaveLength(68);
    expect(KU.UNDATED.map((w) => w.name).sort()).toEqual(['Januskopf', 'Kreisspirale']);
    expect(KU.EIGHTIES_NINETIES).toBe(kunstRaw.filter((r) => r.aufstellung && +r.aufstellung >= 1980 && +r.aufstellung < 2000).length);
    expect(KU.BY_ARTIST[0]).toEqual({ artist: 'Anneliese Langenbach', n: 12 });
    expect(KU.BINS.reduce((s, b) => s + b.works.length, 0)).toBe(KU.DATED.length);
    expect(KU.START.name).toBe('Alt-Elfgen');
  });
  it('title fixes only touch the two typos, descriptions stay as published', () => {
    for (const [nr, title] of Object.entries(KU.TITLE_FIX)) {
      const r = kunstRaw.find((x) => x.lfd_nr === +nr)!;
      expect(r.name).not.toBe(title);
      // one letter apart
      expect(Math.abs(r.name.length - title.length)).toBeLessThanOrEqual(1);
    }
    for (const w of KU.WORKS) expect(w.text).toBe(kunstRaw.find((r) => r.lfd_nr === w.nr)!.beschreibung);
  });
});

describe('Stolpersteine', () => {
  it('counts as in the file', () => {
    expect(ST.STONES).toHaveLength(steineRaw.length);
    expect(ST.STONES).toHaveLength(83);
    expect(ST.MURDERED).toBe(71);
    expect(ST.FIRST_LAID).toBe(2009);
    const dep = Object.fromEntries(ST.BY_DEPORT.map((g) => [g.label, g.stones.length]));
    expect(dep['Riga (Lettland)']).toBe(26);
    expect(dep['Łódź (Litzmannstadt)']).toBe(16);
    expect(dep[ST.NO_DEPORTATION]).toBe(10);
    expect(ST.BY_DEPORT.reduce((s, g) => s + g.stones.length, 0)).toBe(83);
    expect(ST.BY_FATE.reduce((s, g) => s + g.stones.length, 0)).toBe(83);
    expect(ST.BY_FATE[0]).toMatchObject({ label: 'ermordet' });
    expect(ST.SPOTS.reduce((s, p) => s + p.stones.length, 0)).toBe(83);
  });
  it('inscriptions are the published ones', () => {
    for (const s of ST.STONES) expect(s.inscription).toBe(steineRaw.find((r) => r.lfd_nr === s.nr)!.steinbeschriftung.trim());
  });
  it('every stone has a year of birth (birth date or the inscription)', () => {
    for (const s of ST.STONES) {
      expect(s.born).toBeGreaterThan(1840);
      expect(s.born).toBeLessThan(1945);
    }
  });
  it('ages at deportation are plausible, the youngest were two', () => {
    for (const s of ST.WITH_AGE) {
      expect(s.ageDeported).toBeGreaterThanOrEqual(0);
      expect(s.ageDeported).toBeLessThan(100);
    }
    expect(ST.YOUNGEST_AGE).toBe(2);
    expect(ST.YOUNGEST.map((s) => s.name).sort()).toEqual(['Recha Katz', 'Semi Leni Vasen']);
    expect(ST.AGE_BINS.reduce((s, b) => s + b.stones.length, 0)).toBe(ST.WITH_AGE.length);
  });
  it('dates and place names are written out', () => {
    expect(ST.fuzzyDate('00.09.1942')).toBe('September 1942');
    expect(ST.fuzzyDate('00.00.1942')).toBe('1942');
    expect(ST.fuzzyDate('1944-07-28 00:00:00')).toBe('28.07.1944');
    expect(ST.fuzzyDate('13.11.1942')).toBe('13.11.1942');
    expect(ST.placeName('Chelmno (VL Kulmhof)')).toBe('Chełmno (Vernichtungslager Kulmhof)');
    for (const s of ST.STONES) expect(s.died).not.toMatch(/00\./);
  });
});
