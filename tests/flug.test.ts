/**
 * "Grevenbroich von oben": the city model, the budget snapshot, the numbers on the signs (checked against the files
 * they come from, computed here a second time and independently) and the flight model.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { decodeCity, encodeCity, fromBase64, QUANTUM, S } from '../src/flug/city-format';
import { inRingXZ, project, ringArea, simplify, simplifyRing, unproject, type XZ } from '../src/flug/geo';
import { LANDMARKS, BIRTHS_RANGE, BIKE_YEARS, eur, EUR_SCALE, STADTTEIL_MARKS, STOLPERSTEINE, NO_PLACE, WARD_CLOSED } from '../src/flug/landmarks';
import { CEILING, MIN_AGL, SPEEDS, jumpTo, newFlight, setGear, setWheels, startLanding, startTakeoff, step } from '../src/flug/flight';
import { APPROACH, ON_GROUND, RUNWAYS, corridorFloor, designator, relative, runwayEnds, zoneAt } from '../src/flug/airfield';
import { CELL, checkRunway, rasterize } from '../src/flug/airfield-check';
import { WALK_SPEEDS, buildingTest, jumpTo as jumpWalker, newWalker, stepOut, walkStep } from '../src/flug/walk';
import city64 from '../src/flug/generated/city';
import stats from '../src/flug/generated/city-stats.json';
import places from '../src/flug/generated/places.json';
import haushalt from '../data/flug/haushalt-massnahmen.json';
import geburten from '../data/raw/grevenbroich-geburten.json';
import bezirke from '../data/raw/gv-bevoelkerungsdaten_31-12-2025.json';
import rad from '../data/raw/radzaehlstelle-grevenbroich-tage.json';
import steine from '../data/raw/grevenbroich-stolpersteine-gv-18012023.json';
import schulen from '../data/raw/grevenbroich-schulen.json';
import stadtteile from '../src/generated/stadtteile.json';

const SISTER = '../haushalt-grevenbroich';
const town: XZ[][] = stadtteile.map((s) => (s.geometry.coordinates[0] as number[][]).map(([lon, lat]) => project(lat, lon)));
const inTown = (x: number, z: number) => town.some((r) => inRingXZ(x, z, r));
const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);

describe('geometry helpers', () => {
  it('projects and back to the same point', () => {
    const p = { lat: 51.1, lon: 6.62 };
    const [x, z] = project(p.lat, p.lon);
    const q = unproject(x, z);
    expect(q.lat).toBeCloseTo(p.lat, 9);
    expect(q.lon).toBeCloseTo(p.lon, 9);
    // north is -z, east is +x
    expect(z).toBeLessThan(0);
    expect(x).toBeGreaterThan(0);
  });
  it('simplifies without losing the ends and keeps the shape of a ring', () => {
    const line: XZ[] = [[0, 0], [1, 0.01], [2, 0], [3, 5], [4, 0]];
    const s = simplify(line, 0.1);
    expect(s[0]).toEqual([0, 0]);
    expect(s[s.length - 1]).toEqual([4, 0]);
    expect(s).not.toContainEqual([1, 0.01]);
    const sq: XZ[] = [[0, 0], [5, 0], [10, 0], [10, -10], [0, -10]];
    expect(Math.abs(ringArea(simplifyRing(sq, 0.5)))).toBeCloseTo(100, 6);
  });
});

describe('city model', () => {
  it('round-trips through the binary format', () => {
    const c = {
      buildings: [{ pts: [[0, 0], [10, 0], [10, -8]] as XZ[], height: 7.5, kind: 1, estimated: true }],
      lines: [{ pts: [[-100, 50], [300.5, -20]] as XZ[], kind: 3, width: 6.5 }],
      areas: [{ rings: [[[0, 0], [100, 0], [100, -100], [0, -100]], [[10, -10], [10, -20], [20, -20]]] as XZ[][], kind: 8 }],
      structures: [{ kind: S.cooling, x: 1234.5, z: -987.6, height: 172, radius: 40 }],
    };
    expect(decodeCity(encodeCity(c))).toEqual(c);
  });
  const city = decodeCity(fromBase64(city64));
  it('matches its statistics file', () => {
    expect(city.buildings.length).toBe(stats.buildings);
    expect(city.buildings.filter((b) => b.estimated).length).toBe(stats.buildingsEstimatedHeight);
    expect(city.lines.length).toBe(stats.lines);
    expect(city.areas.length).toBe(stats.areas);
    expect(city.structures.filter((s) => s.kind === S.cooling).length).toBe(stats.structures.cooling);
  });
  it('stays around the town, with sane heights and counter-clockwise footprints', () => {
    for (const b of city.buildings) {
      expect(b.height).toBeGreaterThan(1);
      expect(b.height).toBeLessThan(250);
      expect(ringArea(b.pts)).toBeGreaterThan(0);
      for (const [x, z] of b.pts) {
        expect(Math.abs(x)).toBeLessThan(15000);
        expect(Math.abs(z)).toBeLessThan(15000);
        expect(Math.abs(x / QUANTUM - Math.round(x / QUANTUM))).toBeLessThan(1e-9);
      }
    }
  });
  it('has most of the buildings inside the Stadtteile', () => {
    const inside = city.buildings.filter((b) => inTown(b.pts[0][0], b.pts[0][1])).length;
    expect(inside / city.buildings.length).toBeGreaterThan(0.97);
  });
  it('has the tall structures of the power stations', () => {
    expect(city.structures.some((s) => s.kind === S.chimney && s.height >= 190)).toBe(true);
    expect(city.structures.some((s) => s.kind === S.cooling && s.height >= 170)).toBe(true);
  });
});

describe('budget snapshot (data/flug/haushalt-massnahmen.json)', () => {
  it('is a draft and keeps amounts in cents', () => {
    expect(haushalt.draft).toBe(true);
    expect(haushalt.budgetYear).toBe(2027);
    for (const m of haushalt.measures) for (const v of [...Object.values(m.out), ...Object.values(m.in)]) expect(Number.isInteger(v)).toBe(true);
  });
  it.runIf(existsSync(`${SISTER}/src/generated/site.json`))('matches site.json of haushalt-grevenbroich', () => {
    const site = JSON.parse(readFileSync(`${SISTER}/src/generated/site.json`, 'utf8')) as { measures: { name: string; out: object; in: object; ref: object }[] };
    for (const m of haushalt.measures) {
      const s = site.measures.filter((x) => x.name === m.name);
      expect(s).toHaveLength(1);
      expect(s[0].out).toEqual(m.out);
      expect(s[0].in).toEqual(m.in);
      expect(s[0].ref).toEqual(m.ref);
    }
  });
  it.runIf(existsSync(`${SISTER}/data/raw/2027/Entwurf_Haushalt_2027.pages.txt`))('quotes the places word for word, on the page given', () => {
    const pages = readFileSync(`${SISTER}/data/raw/2027/Entwurf_Haushalt_2027.pages.txt`, 'utf8').split('\f');
    const norm = (s: string) => s.replace(/-\n(?=[a-zäöüß])/g, '').replace(/-\n(?=[A-ZÄÖÜ])/g, '-').replace(/\s+/g, ' ');
    for (const l of haushalt.locations) expect(norm(pages[l.ref.page - 1])).toContain(norm(l.quote));
  });
});

describe('signs', () => {
  const byId = Object.fromEntries(LANDMARKS.map((l) => [l.id, l]));
  const M = Object.fromEntries(haushalt.measures.map((m) => [m.key, m]));

  it('every place lies in the town and names its sources', () => {
    for (const l of LANDMARKS) {
      expect(inTown(l.x, l.z), l.id).toBe(true);
      expect(l.sources.length, l.id).toBeGreaterThan(0);
      for (const s of l.sources) expect(s.url, l.id).toMatch(/^https:\/\//);
      expect(l.place.length, l.id).toBeGreaterThan(10);
    }
  });
  it('marks every budget sign as a draft and links the page of the draft', () => {
    for (const l of LANDMARKS.filter((l) => l.category === 'haushalt')) {
      expect(l.draft).toBe(true);
      expect(l.sources.some((s) => /Entwurf_Haushalt_2027\.pdf#page=\d+$/.test(s.url))).toBe(true);
    }
  });
  it('formats euros rounded to 0.1 million', () => {
    expect(eur(1420000000)).toBe('14,2 Mio. €');
    expect(eur(107000000)).toBe('1,1 Mio. €');
    expect(eur(5000000)).toBe('50.000 €');
  });
  it('shows the budget amounts of the snapshot', () => {
    expect(byId.gesamtschule3.lines[0]).toContain(eur(sum(M.gesamtschule3.out)));
    expect(byId.gesamtschule3.lines[1]).toContain(eur(sum(M.lehrschwimmbecken.out)));
    expect(byId.gesamtschule3.chart!.bars.map((b) => b.value)).toEqual(Object.values(M.gesamtschule3.out).filter((v) => v > 0));
    expect(byId.rechenzentrum.chart!.bars.map((b) => b.value)).toEqual([sum(M.rzAnkauf.out), sum(M.rzVerkauf.in)]);
    expect(byId.alteFeuerwache.lines.join(' ')).toContain(eur(sum(M.alteFeuerwache.in)));
    for (const k of NO_PLACE) expect(byId.ohneOrt.lines.join(' ')).toContain(eur(sum(M[k].out)));
    // 10 m per million euros
    expect(EUR_SCALE * 1e8).toBe(10);
  });
  it('anchors schools at the address of the town’s school list', () => {
    const geo = (re: RegExp) => schulen.find((s) => re.test(s.schulbezeichnung_1))!.geo;
    expect(byId.gesamtschule3).toMatchObject({ lat: geo(/Diedrich-Uhlhorn/).lat, lon: geo(/Diedrich-Uhlhorn/).lon });
    expect(byId.kkg).toMatchObject({ lat: geo(/Käthe-Kollwitz/).lat });
    expect(byId.erasmus).toMatchObject({ lat: geo(/Erasmus/).lat });
  });
  it('anchors other places at named OSM objects', () => {
    expect(byId.alteFeuerwache).toMatchObject({ lat: places.alteFeuerwache.lat, lon: places.alteFeuerwache.lon });
    expect(byId.rechenzentrum).toMatchObject({ lat: places.gasthausbusch.lat });
    expect(byId.geburten).toMatchObject({ lat: places.krankenhaus.lat });
    expect(places.gasthausbusch.label).toContain('Am Gasthausbusch');
  });
  it('shows the births of the Standesamt', () => {
    const rows = geburten.map((g) => ({ y: Number(g.jahr), n: g.anzahl_geburten }));
    const before = rows.filter((r) => r.y < WARD_CLOSED).map((r) => r.n);
    expect(BIRTHS_RANGE.min).toBe(Math.min(...before));
    expect(BIRTHS_RANGE.max).toBe(Math.max(...before));
    expect(byId.geburten.chart!.bars).toHaveLength(geburten.length);
    expect(byId.geburten.chart!.bars.reduce((a, b) => a + b.value, 0)).toBe(rows.reduce((a, r) => a + r.n, 0));
  });
  it('shows the population of the nine Stadtteile, adding up to the town', () => {
    expect(STADTTEIL_MARKS).toHaveLength(9);
    const total = bezirke.find((b) => b.kennnummer == null)!.gesamt;
    expect(STADTTEIL_MARKS.reduce((a, l) => a + l.chart!.bars[0].value, 0)).toBe(total);
  });
  it('averages the bike counter over days with counts, complete years only', () => {
    for (const b of BIKE_YEARS) {
      const days = rad.filter((r) => r.tag.startsWith(String(b.year)) && r.anzahl > 0);
      expect(days.length).toBeGreaterThanOrEqual(300);
      expect(b.perDay).toBe(Math.round(days.reduce((a, r) => a + r.anzahl, 0) / days.length));
    }
  });
  it('has one quiet light per address of Stolpersteine, with every inscription', () => {
    expect(STOLPERSTEINE.reduce((a, l) => a + l.detail!.length, 0)).toBe(steine.length);
    for (const l of STOLPERSTEINE) {
      expect(l.quiet).toBe(true);
      expect(l.chart).toBeUndefined();
    }
  });
});

describe('flight model', () => {
  const ground = (x: number, z: number) => (Math.hypot(x - 500, z) < 300 ? 190 : 0); // one tall block
  const bounds = { cx: 0, cz: 0, radius: 8000 };
  it('never hits the ground or a tall block, never leaves the map for long', () => {
    const f = newFlight();
    setGear(f, SPEEDS.length - 1);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    let input = { x: 0, y: -1 };
    for (let t = 0; t < 20 * 60 * 30; t++) {
      if (t % 90 === 0) input = { x: rnd(), y: rnd() < 0 ? -1 : rnd() };
      step(f, input, 1 / 30, ground, bounds);
      expect(f.y).toBeGreaterThan(MIN_AGL * 0.6);
      if (ground(f.x, f.z) > 0) expect(f.y).toBeGreaterThan(190);
      expect(f.y).toBeLessThanOrEqual(CEILING);
      expect(Math.hypot(f.x, f.z)).toBeLessThan(bounds.radius + 3000);
    }
  });
  it('flies a set course to a place and gives control back on steering', () => {
    const f = newFlight(0, 0, Math.PI);
    f.target = { x: 4000, z: -3000 };
    f.assist = 'course';
    let reached = false;
    for (let t = 0; t < 3 * 60 * 30 && !reached; t++) {
      step(f, { x: 0, y: 0 }, 1 / 30, () => 0, bounds);
      reached = f.assist === null;
    }
    expect(reached).toBe(true);
    expect(Math.hypot(f.x - 4000, f.z + 3000)).toBeLessThan(600);
    f.target = { x: 0, z: 0 };
    f.assist = 'course';
    step(f, { x: 1, y: 0 }, 1 / 30, () => 0, bounds);
    expect(f.assist).toBeNull();
  });
  it('jumps in front of a place, facing it', () => {
    const f = newFlight(-3000, 2000);
    jumpTo(f, 1000, 1000, 750);
    expect(Math.hypot(f.x - 1000, f.z - 1000)).toBeCloseTo(750, 6);
    const ahead = { x: f.x + Math.sin(f.heading) * 750, z: f.z - Math.cos(f.heading) * 750 };
    expect(ahead.x).toBeCloseTo(1000, 6);
    expect(ahead.z).toBeCloseTo(1000, 6);
  });
});

describe('landing strip, approach and walking about', () => {
  const city = decodeCity(fromBase64(city64));
  const bounds = { cx: 0, cz: 0, radius: 9000 };
  const rw = RUNWAYS[0];
  const reach = rw.length / 2 + APPROACH.length + 300;
  const raster = rasterize(city, { x0: rw.x - reach, z0: rw.z - reach, x1: rw.x + reach, z1: rw.z + reach });
  /** the highest obstacle in the city model at a point (the raster of airfield-check.ts) */
  const top = (x: number, z: number) => {
    const i = Math.floor((x - raster.x0) / CELL);
    const j = Math.floor((z - raster.z0) / CELL);
    return i < 0 || j < 0 || i >= raster.nx || j >= raster.nz ? NaN : raster.top[j * raster.nx + i];
  };
  /** the soft floor sees the highest structure around a point (like world.heightAt, but from the raster) */
  const ground = (x: number, z: number) => {
    let h = 0;
    for (let dx = -100; dx <= 100; dx += 20) for (let dz = -100; dz <= 100; dz += 20) h = Math.max(h, top(x + dx, z + dz) || 0);
    return h;
  };

  it('has a strip on open fields whose approaches at both ends are clear of everything in the city model', () => {
    expect(RUNWAYS.length).toBeGreaterThan(0);
    for (const r of RUNWAYS) expect(checkRunway(raster, r)).toEqual([]);
    // and still clear a little to either side, so a small change of the model does not close it at once
    for (const dz of [-30, 30]) expect(checkRunway(raster, { ...rw, z: rw.z + dz })).toEqual([]);
    // the check does find obstacles: the same strip in the town centre is refused
    expect(checkRunway(rasterize(city, { x0: -2500, z0: -2500, x1: 2500, z1: 2500 }), { ...rw, x: 0, z: 0 }).length).toBeGreaterThan(0);
  });

  it('lowers the floor only with the gear down and only inside the corridor', () => {
    const [a] = runwayEnds(rw);
    const at = (d: number, s = 0) => [a.x - a.dx * d - a.dz * -s, a.z - a.dz * d + a.dx * -s] as const;
    expect(corridorFloor(RUNWAYS, rw.x, rw.z)).toBe(ON_GROUND);
    expect(corridorFloor(RUNWAYS, ...at(1000))).toBeCloseTo(APPROACH.glide(1000) - APPROACH.below, 6);
    expect(corridorFloor(RUNWAYS, ...at(1000, APPROACH.halfWidth(1000) + 5))).toBeNull();
    expect(corridorFloor(RUNWAYS, ...at(APPROACH.length + 50))).toBeNull();
    expect(zoneAt(RUNWAYS, rw.x, rw.z)?.kind).toBe('strip');
    expect(designator(Math.PI / 2)).toBe('09');
    expect(designator((3 * Math.PI) / 2)).toBe('27');

    // gear up: pushing down over the strip keeps the plane at the usual height
    const f = newFlight(...at(1200), a.heading);
    f.y = 120;
    for (let t = 0; t < 40 * 30; t++) step(f, { x: 0, y: -1 }, 1 / 30, ground, bounds);
    expect(f.mode).toBe('air');
    expect(f.y).toBeGreaterThan(MIN_AGL * 0.8);
  });

  it('flies the guided approach from all sides, touches down on the strip, stays clear of everything on the way, and stops', () => {
    for (const [x, z, h] of [[-3000, 800, 0], [7000, -3500, 3], [2600, 3500, 0], [0, -6000, 1.5], [rw.x, rw.z, 1]] as const) {
      const f = newFlight(x, z, h);
      startLanding(f);
      let t = 0;
      for (; f.mode === 'air' && t < 300 * 30; t++) {
        step(f, { x: 0, y: 0 }, 1 / 30, ground, bounds);
        const below = top(f.x, f.z);
        // never closer than 4 m to anything standing below (where the raster reaches)
        if (!Number.isNaN(below) && below > 0) expect(f.y - below, `over an obstacle at ${f.x.toFixed(0)},${f.z.toFixed(0)}`).toBeGreaterThan(4);
      }
      expect(f.mode, `from ${x},${z}: ${f.x.toFixed(0)},${f.y.toFixed(0)},${f.z.toFixed(0)} ${f.assist} ${JSON.stringify(f.land?.joined)}`).toBe('ground');
      expect(zoneAt(RUNWAYS, f.x, f.z)?.kind).toBe('strip');
      for (let i = 0; i < 30 * 30; i++) step(f, { x: 0, y: 0 }, 1 / 30, ground, bounds);
      expect(f.speed).toBe(0);
      expect(f.y).toBe(ON_GROUND);
      const zn = zoneAt(RUNWAYS, f.x, f.z)!;
      expect(zn.kind).toBe('strip');
      expect(Math.abs(zn.s)).toBeLessThan(rw.width / 2);
    }
  });

  it('lands by hand through the corridor, and takes off again with the gear coming up', () => {
    const [a] = runwayEnds(rw);
    const f = newFlight(a.x - a.dx * 1500, a.z - a.dz * 1500, a.heading);
    f.y = APPROACH.glide(1500);
    setWheels(f, true);
    expect(f.gear).toBe(0);
    // the stick held a little forward: down the glide path
    for (let t = 0; t < 120 * 30 && f.mode === 'air'; t++) {
      const { d } = relative(a, f.x, f.z);
      step(f, { x: 0, y: f.y > (d > 0 ? APPROACH.glide(d) : 0) ? -0.5 : 0 }, 1 / 30, ground, bounds);
    }
    expect(f.mode).toBe('ground');
    for (let i = 0; i < 30 * 30; i++) step(f, { x: 0, y: 0 }, 1 / 30, ground, bounds);
    startTakeoff(f);
    expect(f.mode).toBe('takeoff');
    for (let i = 0; i < 70 * 30; i++) {
      step(f, { x: 0, y: 0 }, 1 / 30, ground, bounds);
      const below = top(f.x, f.z);
      if (f.mode === 'air' && !Number.isNaN(below) && below > 0) expect(f.y - below).toBeGreaterThan(4);
    }
    expect(f.mode).toBe('air');
    expect(f.wheels).toBe(false);
    expect(f.y).toBeGreaterThan(150);
    // a jump to a place ends a landing
    startLanding(f);
    jumpTo(f, 0, 0);
    expect([f.mode, f.wheels, f.assist, f.land]).toEqual(['air', false, null, null]);
  });

  it('walks about without walking through buildings, and steps out next to the plane', () => {
    const blocked = buildingTest(city.buildings);
    const b = city.buildings.find((x) => x.pts.length === 4 && x.height > 6)!;
    const cx = b.pts.reduce((s, p) => s + p[0], 0) / 4;
    const cz = b.pts.reduce((s, p) => s + p[1], 0) / 4;
    expect(blocked(cx, cz)).toBe(true);
    expect(blocked(rw.x, rw.z)).toBe(false);
    // straight at the building from 40 m away: it stops at the wall
    const w = newWalker(cx - 40, cz, Math.PI / 2);
    w.pace = WALK_SPEEDS.length - 1;
    // stick pushed up: forward
    for (let t = 0; t < 30 * 30; t++) walkStep(w, { x: 0, y: -1 }, 1 / 30, blocked, bounds);
    expect(blocked(w.x, w.z)).toBe(false);
    expect(w.x).toBeLessThan(cx);
    expect(w.x).toBeGreaterThan(cx - 40);
    // a jump into the building lands next to it, facing the way
    const j = newWalker(cx - 200, cz, 0);
    expect(jumpWalker(j, cx, cz, blocked)).toBe(true);
    expect(blocked(j.x, j.z)).toBe(false);
    expect(Math.hypot(j.x - cx, j.z - cz)).toBeLessThan(62);
    expect(j.heading).toBeGreaterThan(0.5);
    const p = newFlight(rw.x, rw.z, Math.PI / 2);
    const out = stepOut(p);
    // heading east, the left side is north (−z)
    expect(out.z).toBeLessThan(rw.z - 3);
    expect(out.heading).toBe(p.heading);
  });
});

describe('flug: marks and docked card', async () => {
  const { pickFocus, CARD_RANGE, CARD_KEEP } = await import('../src/flug/focus');
  const { markAlpha, MARK } = await import('../src/flug/marks');
  const { labelled } = await import('../src/flug/chart2d');
  const { LANDMARKS } = await import('../src/flug/landmarks');
  const at = (id: string) => LANDMARKS.find((l) => l.id === id)!;
  const north = (l: { x: number; z: number }, d: number) => ({ x: l.x, z: l.z + d, heading: 0 });

  it('marks fade with distance and are gone far away', () => {
    expect(markAlpha(100)).toBeGreaterThan(markAlpha(MARK.full + 500));
    expect(markAlpha(MARK.full + 500)).toBeGreaterThan(markAlpha(MARK.fade));
    expect(markAlpha(MARK.gone + 1)).toBe(0);
    for (let d = 0; d < 4000; d += 50) expect(markAlpha(d + 50)).toBeLessThanOrEqual(markAlpha(d));
  });

  it('the card shows the place ahead and keeps it against flicker', () => {
    const gs = at('gesamtschule3');
    // 800 m south of it, heading north: the place is ahead
    expect(pickFocus(LANDMARKS, north(gs, 800), null, null)?.id).toBe('gesamtschule3');
    // far from everything: no card
    expect(pickFocus(LANDMARKS, { x: 50000, z: 50000, heading: 0 }, null, null)).toBeNull();
    // a place already in the card stays beyond the range where it would enter
    const p = north(gs, (CARD_RANGE + CARD_KEEP) / 2);
    expect(pickFocus([gs], p, null, null)).toBeNull();
    expect(pickFocus([gs], p, gs, null)).toBe(gs);
    // the course wins
    const rz = at('rechenzentrum');
    expect(pickFocus(LANDMARKS, north(gs, 100), null, rz)).toBe(rz);
  });

  it('charts label the extremes and the latest value', () => {
    expect(labelled([5, 9, 1, 4, 6])).toEqual([false, true, true, false, true]);
    expect(labelled([1, 2, 3])).toEqual([true, true, true]);
  });

  it('every place has a figure for its mark, budget places with an amount', () => {
    for (const l of LANDMARKS) if (!l.quiet) expect(l.figure).not.toBe('');
    for (const l of LANDMARKS.filter((l) => l.category === 'haushalt' && l.id !== 'ohneOrt')) expect(l.figure).toMatch(/€/);
  });
});

describe('flug: aerial photograph tiles', async () => {
  const { LUFTBILD, tileRange, tileRect, tileLat, tileLon, tileV, mercX, mercY, inRange } = await import('../src/flug/luftbild');
  const { project } = await import('../src/flug/geo');
  const { CSP } = await import('../vite.config');

  it('tile maths match the Web Mercator scheme of the tiles (z/x/y, y from the north)', () => {
    // the old town hall lies in tile 17/67935/43828 (checked against the live server)
    expect([Math.floor(mercX(17, 6.5899)), Math.floor(mercY(17, 51.0892))]).toEqual([67935, 43828]);
    expect(tileLon(11, 1061)).toBeLessThan(6.5899);
    expect(tileLon(11, 1062)).toBeGreaterThan(6.5899);
    expect(tileLat(11, 684)).toBeGreaterThan(51.0892);
    expect(tileLat(11, 685)).toBeLessThan(51.0892);
    // top edge of a tile is v = 1, bottom edge v = 0 (images are flipped on upload)
    expect(tileV(14, 5478, tileLat(14, 5478))).toBeCloseTo(1, 9);
    expect(tileV(14, 5478, tileLat(14, 5479))).toBeCloseTo(0, 9);
  });

  it('asks only for tiles inside the photographed area, at every zoom level', () => {
    const [w, s, e, n] = LUFTBILD.bounds;
    for (let z = LUFTBILD.minZoom; z <= LUFTBILD.maxZoom; z++) {
      const r = tileRange(z);
      expect(r.x0).toBeLessThanOrEqual(r.x1);
      // the range covers the area up to a few metres at the edge (kept clear of tiles that might be missing)
      const m = 0.0001;
      expect(tileLon(z, r.x0)).toBeLessThanOrEqual(w + m);
      expect(tileLon(z, r.x1 + 1)).toBeGreaterThanOrEqual(e - m);
      expect(tileLat(z, r.y0)).toBeGreaterThanOrEqual(n - m);
      expect(tileLat(z, r.y1 + 1)).toBeLessThanOrEqual(s + m);
      expect(inRange(z, r.x0 - 1, r.y0)).toBe(false);
      expect(inRange(z, r.x1, r.y1 + 1)).toBe(false);
    }
    // z11 covers the area with a handful of tiles
    const r = tileRange(11);
    expect((r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1)).toBeLessThanOrEqual(9);
  });

  it('places a tile on the same flat world as the town model, cut to the area', () => {
    const r = tileRect(17, 67935, 43828);
    const [x0, z0] = project(tileLat(17, 43828), tileLon(17, 67935));
    expect(r.x0).toBeCloseTo(x0, 6);
    expect(r.z0).toBeCloseTo(z0, 6);
    expect(r.x0).toBeLessThan(0);
    expect(r.x1).toBeGreaterThan(0);
    expect(r.width).toBeGreaterThan(185);
    expect(r.width).toBeLessThan(200);
    // a coarse tile at the edge is cut: the grey filler outside the area is never shown
    const t = tileRange(11);
    const edge = tileRect(11, t.x0, t.y0);
    expect(edge.u0).toBeGreaterThan(0);
    expect(edge.x0).toBeCloseTo(project(LUFTBILD.bounds[3], LUFTBILD.bounds[0])[0], 6);
  });

  it('the address of the tiles is allowed for images, and only for images', () => {
    expect(LUFTBILD.url(17, 1, 2)).toBe('https://manuel.kiessling.net/grevenbroich-interaktiv/luftbild/17/1/2.jpg');
    const dirs = CSP.split('; ');
    expect(dirs.find((d) => d.startsWith('img-src'))).toContain('https://manuel.kiessling.net');
    // the only connection allowed: the server for flying together (opt-in), nothing else
    expect(dirs.filter((d) => d.startsWith('connect-src'))).toEqual(['connect-src wss://grevenbroich-flug.manuel.kiessling.net']);
    expect(dirs.filter((d) => d.includes('https://manuel.kiessling.net'))).toHaveLength(1);
  });
});

describe('flug: controls', async () => {
  const { createControls, blockDoubleTapZoom, DOUBLE_TAP } = await import('../src/flug/controls');
  it('kein Zoom per Doppel-Tap: der zweite schnelle Tap wird abgefangen, ein Knopf trotzdem ausgelöst', () => {
    let t = 0;
    const root = document.createElement('div');
    const stick = document.createElement('div');
    const plus = document.createElement('button');
    const field = document.createElement('input');
    root.append(stick, plus, field);
    let clicks = 0;
    plus.addEventListener('click', () => clicks++);
    const off = blockDoubleTapZoom(root, () => t);
    const tap = (el: Element, at: number) => {
      t = at;
      const e = new Event('touchend', { bubbles: true, cancelable: true });
      el.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(tap(stick, 1000)).toBe(false);
    expect(tap(stick, 1000 + DOUBLE_TAP - 50)).toBe(true);
    expect(tap(stick, 3000)).toBe(false);
    expect(tap(plus, 5000)).toBe(false);
    expect(tap(plus, 5200)).toBe(true);
    expect(clicks).toBe(1);
    expect(tap(field, 5300)).toBe(false);
    off();
    expect(tap(stick, 5400)).toBe(false);
  });

  it('up arrow and W push the nose down, down arrow and S pull it up (like the stick in a plane)', () => {
    const stick = document.createElement('div');
    const c = createControls(stick, document.createElement('div'), document.createElement('canvas'));
    const press = (key: string, type: 'keydown' | 'keyup') => window.dispatchEvent(new KeyboardEvent(type, { key }));
    for (const [key, y] of [['ArrowUp', -1], ['w', -1], ['ArrowDown', 1], ['s', 1]] as const) {
      press(key, 'keydown');
      expect(c.input().y).toBe(y);
      press(key, 'keyup');
      expect(c.input().y).toBe(0);
    }
    press('ArrowLeft', 'keydown');
    expect(c.input().x).toBe(-1);
    press('ArrowLeft', 'keyup');
    c.dispose();
  });
});

describe('flug: flat map under a see-through photograph', async () => {
  const { flatShare } = await import('../src/flug/world');
  it('lines and trees come back only towards the end of the slider', () => {
    expect(flatShare(0)).toBe(1);
    expect(flatShare(0.3)).toBe(0);
    expect(flatShare(1)).toBe(0);
    expect(flatShare(0.2)).toBeLessThan(0.1);
    expect(flatShare(0.1)).toBeGreaterThan(0.3);
    for (let o = 0; o < 1; o += 0.05) expect(flatShare(o + 0.05)).toBeLessThanOrEqual(flatShare(o));
  });
});

describe('Haushalt im Überblick (Installation)', async () => {
  const { INSTALLATION, OVERVIEW_AT } = await import('../src/flug/landmarks');
  const { layout, splitTwo } = await import('../src/flug/installation');
  const { A, L } = await import('../src/flug/city-format');
  const ov = haushalt.overview;

  it('Schnappschuss: Ergebnis = Einnahmen − Ausgaben, nach Abzug = Ergebnis + Minderaufwand', () => {
    expect(ov.results.map((r) => r.year)).toEqual([2027, 2028, 2029, 2030]);
    for (const r of ov.results) {
      expect(r.result).toBe(r.income - r.expenses);
      expect(r.resultAfter).toBe(r.result + r.minderaufwand);
      expect(r.ref.page).toBeGreaterThan(0);
    }
    expect(ov.results[0].status).toBe('entwurf');
    const top = ov.investments.top.map((m) => m.out);
    expect([...top].sort((a, b) => b - a)).toEqual(top);
    expect(top.reduce((a, b) => a + b, 0)).toBeLessThan(ov.investments.total);
  });

  it('die Installation zeigt genau die Zahlen des Schnappschusses', () => {
    const [g1, g2, g3] = INSTALLATION.groups;
    const r = ov.results[0];
    expect(g1.slots.flat().map((c) => [c.look, c.value])).toEqual([
      ['in', r.income],
      ['minus', -r.result],
      ['out', r.expenses],
    ]);
    // the glass sits on the income and ends where the expenses end
    const minus = g1.slots[0][1];
    expect((minus.base ?? 0) + minus.value).toBe(r.expenses);
    expect(g2.slots.flat().map((c) => c.value)).toEqual(ov.results.map((x) => -x.result));
    expect(g3.slots.flat().map((c) => c.value)).toEqual(ov.investments.top.slice(0, g3.slots.length).map((m) => m.out));
    // one scale per group, written on its sign
    expect(g1.scale).toMatch(/^1 m Höhe = 2 Mio\. €/);
    expect(g1.perMetre).toBe(2e8);
    for (const g of [g2, g3]) {
      expect(g.scale).toMatch(/^1 m Höhe = 200\.000 €/);
      expect(g.perMetre).toBe(2e7);
    }
    expect(INSTALLATION.note).toMatch(/Entwurf.*nicht beschlossen/);
    const card = LANDMARKS.find((l) => l.id === 'ueberblick')!;
    expect(card.category).toBe('haushalt');
    expect(card.more).toHaveLength(2);
    expect(card.sources.map((s) => s.label).join(' ')).toMatch(/S\. 147/);
  });

  it('Säulen stehen getrennt, die Gruppen überlappen sich nicht', () => {
    const lay = layout(INSTALLATION.groups);
    for (let i = 1; i < lay.groups.length; i++) expect(lay.groups[i].x0).toBeGreaterThan(lay.groups[i - 1].x1);
    for (const g of lay.groups) {
      const solo = g.cols.filter((c) => c.look !== 'minus' || g.cols.length > 3);
      for (let i = 1; i < solo.length; i++) expect(solo[i].x - solo[i - 1].x).toBeGreaterThanOrEqual(solo[i].w);
      for (const c of g.cols) expect(c.x - c.w / 2).toBeGreaterThan(g.x0);
    }
    expect(lay.groups[0].x0).toBeGreaterThan(lay.board.x);
  });

  it('der Platz: auf einem Acker, ohne Gebäude, Wege oder Straßen, 1,5 bis 3 km vom Start', () => {
    const city = decodeCity(fromBase64(city64));
    const [cx, cz] = project(OVERVIEW_AT.lat, OVERVIEW_AT.lon);
    const start = LANDMARKS.find((l) => l.id === 'ohneOrt')!;
    const d = Math.hypot(cx - start.x, cz - start.z);
    expect(d).toBeGreaterThan(1500);
    expect(d).toBeLessThan(3000);
    // the same frame as installation.ts: +z towards the start
    const th = Math.atan2(start.x - cx, start.z - cz);
    const { x0, x1, z0, z1 } = layout(INSTALLATION.groups).bounds;
    const world = (u: number, v: number): XZ => [cx + Math.cos(th) * u + Math.sin(th) * v, cz - Math.sin(th) * u + Math.cos(th) * v];
    const local = ([x, z]: readonly number[]) => [(x - cx) * Math.cos(th) - (z - cz) * Math.sin(th), (x - cx) * Math.sin(th) + (z - cz) * Math.cos(th)];
    const field = city.areas.find((a) => a.kind === A.farmland && inRingXZ(...world(x0, z0), a.rings[0]))!;
    expect(field).toBeTruthy();
    for (let u = x0; u <= x1; u += 10) for (let v = z0; v <= z1; v += 10) expect(inRingXZ(...world(u, v), field.rings[0])).toBe(true);
    const near = (p: readonly number[]) => {
      const [u, v] = local(p);
      return u > x0 - 15 && u < x1 + 15 && v > z0 - 15 && v < z1 + 15;
    };
    expect(city.buildings.filter((b) => b.pts.some(near))).toHaveLength(0);
    expect(city.lines.filter((l) => l.kind !== L.power && l.pts.some(near))).toHaveLength(0);
  });

  it('zweizeilige Schilder brechen an einem Leerzeichen um', () => {
    expect(splitTwo('Haushalt 2027 im Überblick')).toEqual(['Haushalt 2027', 'im Überblick']);
    expect(splitTwo('Entwurf').length).toBe(1);
    expect(splitTwo(INSTALLATION.note).join(' ')).toBe(INSTALLATION.note);
  });
});

describe('flug: mit anderen fliegen (nur nach Wahl)', async () => {
  const { Scene } = await import('three');
  const { createMultiplayer, poseAt, Track, DELAY, PLAYER_COLORS, drawScale } = await import('../src/flug/multiplayer');
  const { AREA, LIMITS, SERVER_URL, parsePose } = await import('../server/src/protocol.ts');
  const { composeName } = await import('../server/src/names.ts');
  const { CATEGORIES, MONEY } = await import('../src/flug/landmarks');

  /** a stand-in for the browser's WebSocket that records what would be sent */
  class FakeSocket extends EventTarget {
    static made: FakeSocket[] = [];
    sent: string[] = [];
    readyState = 0;
    constructor(public url: string) {
      super();
      FakeSocket.made.push(this);
    }
    send(d: string) {
      this.sent.push(d);
    }
    close() {
      this.readyState = 3;
    }
    open() {
      this.readyState = 1;
      this.dispatchEvent(new Event('open'));
    }
    receive(m: unknown) {
      const e = new Event('message') as Event & { data: string };
      e.data = JSON.stringify(m);
      this.dispatchEvent(e);
    }
  }
  const make = () => {
    FakeSocket.made = [];
    const status: unknown[] = [];
    const layer = document.createElement('div');
    const mp = createMultiplayer({ scene: new Scene(), layer, url: SERVER_URL, onStatus: (s) => status.push(s), socket: (u) => new FakeSocket(u) as unknown as WebSocket });
    return { mp, layer, status };
  };

  it('ohne Wahl keine Verbindung; nach der Wahl genau eine, zum eigenen Server, mit nur drei Listennummern', () => {
    const { mp } = make();
    expect(FakeSocket.made).toHaveLength(0);
    mp.update({ position: { distanceTo: () => 0 } } as never, { x: 0, y: 190, z: 0, heading: 0, pitch: 0, bank: 0, speed: 35 }, 800, 600);
    expect(FakeSocket.made).toHaveLength(0);
    mp.enable([3, 0, 18]);
    expect(FakeSocket.made).toHaveLength(1);
    const s = FakeSocket.made[0];
    expect(s.url).toBe('wss://grevenbroich-flug.manuel.kiessling.net');
    s.open();
    expect(s.sent).toEqual(['{"t":"h","n":[3,0,18]}']);
    mp.disable();
    expect(s.readyState).toBe(3);
    expect(mp.active()).toBe(false);
    // a name that is not on the lists is not even tried
    mp.enable([99, 0, 0] as never);
    expect(FakeSocket.made).toHaveLength(1);
  });

  it('die anderen: Namensschild aus der Begrüßung, Bewegung zwischen den Momentaufnahmen', () => {
    const { mp, layer, status } = make();
    mp.enable([0, -1, 0]);
    const s = FakeSocket.made[0];
    s.open();
    s.receive({ t: 'w', id: 5, name: composeName([0, -1, 0]), players: [[2, 'Ruhige Möwe']] });
    s.receive({ t: 'j', id: 9, name: 'Flinker Kranich' });
    expect([...layer.querySelectorAll('.mp-tag')].map((t) => t.textContent)).toEqual(['Ruhige Möwe', 'Flinker Kranich']);
    expect(status.at(-1)).toMatchObject({ state: 'on', others: 2 });
    s.receive({ t: 'l', id: 9 });
    expect(layer.querySelectorAll('.mp-tag')).toHaveLength(1);
    // half way, and the heading the short way round (from 6.2 over 2π to 0.1)
    const mid = poseAt([{ t: 0, pose: [0, 100, 0, 6.2, 0, 0, 30] }, { t: 100, pose: [10, 120, -20, 0.1, 0.2, 0, 40] }], 50)!;
    expect(mid).toEqual([5, 110, -10, expect.any(Number), 0.1, 0, 35]);
    expect(mid[3]).toBeCloseTo(6.2 + (0.1 + Math.PI * 2 - 6.2) / 2, 6);
    // after the last position straight on for half a second (heading 0 is north, −z), then it stays
    expect(poseAt([{ t: 0, pose: [0, 100, 0, 0, 0, 0, 30] }], 200)).toEqual([0, 100, -6, 0, 0, 0, 30]);
    expect(poseAt([{ t: 0, pose: [0, 100, 0, 0, 0, 0, 30] }], 5000)).toEqual([0, 100, -15, 0, 0, 0, 30]);
    mp.disable();
    expect(layer.querySelectorAll('.mp-tag')).toHaveLength(0);
  });

  /**
   * The whole way of a position, as on the internet: one plane flies a wide curve at 130 km/h with 60 frames a
   * second, sends its position 8 times a second (the browser's timer a bit irregular), the network takes 20 to
   * 70 ms each way, the server passes on what is new 10 times a second. The other page draws 60 frames a second;
   * measured is the speed of the plane from frame to frame. Before, positions carried the server's time: the plane
   * stood still for a tenth of a second now and then and caught up twice as fast (the jolt reported).
   */
  function simulate(draw: (arrivals: { t: number; at: number; server: number; pose: number[] }[], now: number) => number[] | null) {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const speed = 36;
    const radius = 600;
    const truth = (ms: number) => {
      const a = ((ms / 1000) * speed) / radius;
      // heading: 0 north (−z), clockwise; on a circle round the origin, flying clockwise
      return [Math.sin(a) * radius, 200, -Math.cos(a) * radius, (a + Math.PI / 2) % (Math.PI * 2), 0, 0.3, speed];
    };
    const r1 = (v: number) => Math.round(v * 10) / 10;
    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    // sending: the position of the last frame, with the time of that frame
    const atServer: { t: number; pose: number[]; at: number }[] = [];
    for (let send = 0; send < 12000; send += 125 + (rnd() - 0.5) * 16) {
      const frame = Math.floor(send / (1000 / 60)) * (1000 / 60);
      const p = truth(frame);
      atServer.push({ t: Math.round(frame), pose: [r1(p[0]), r1(p[1]), r1(p[2]), r3(p[3]), r3(p[4]), r3(p[5]), r1(p[6])], at: send + 20 + rnd() * 50 });
    }
    // the server, 10 times a second: what came in since the last tick, then the way to the other page
    const arrivals: { t: number; at: number; server: number; pose: number[] }[] = [];
    let sent = -1;
    for (let tick = 0; tick < 12500; tick += 100) {
      const fresh = atServer.filter((m) => m.at <= tick && m.t > sent).sort((a, b) => a.t - b.t).at(-1);
      if (!fresh) continue;
      sent = fresh.t;
      arrivals.push({ t: fresh.t, at: tick + 20 + rnd() * 50, server: tick, pose: fresh.pose });
    }
    arrivals.sort((a, b) => a.at - b.at);
    const speeds: number[] = [];
    let last: number[] | null = null;
    for (let now = 2000; now < 12000; now += 1000 / 60) {
      const p = draw(arrivals.filter((a) => a.at <= now), now);
      if (p && last) speeds.push(Math.hypot(p[0] - last[0], p[2] - last[2]) / (1000 / 60 / 1000));
      last = p;
    }
    return { speeds, speed };
  }

  it('andere Flugzeuge in echter Größe, nur ganz weit weg nicht kleiner als ein paar Pixel', async () => {
    const { SPAN, MIN_PX } = await import('../src/flug/multiplayer');
    for (const h of [640, 800, 1080]) {
      const focal = h / 2 / Math.tan(Math.PI / 6);
      const px = (d: number) => (SPAN * drawScale(d, h, 60) * focal) / d;
      // life size as long as it spans at least MIN_PX (a few hundred metres), never smaller on screen until far beyond the town
      const lifeSizeUpTo = (SPAN * focal) / MIN_PX;
      expect(lifeSizeUpTo).toBeGreaterThan(450);
      for (let d = 10; d < lifeSizeUpTo; d += 10) expect(drawScale(d, h, 60)).toBe(1);
      for (let d = 10; d <= lifeSizeUpTo * 8; d += 10) expect(px(d)).toBeGreaterThanOrEqual(MIN_PX - 1e-9);
    }
  });

  it('die anderen fliegen gleichmäßig, auch bei schwankendem Netz (kein Ruckeln vor und zurück)', () => {
    // now: positions on the sender's clock, a curve between them, a slow clock
    const track = new Track();
    let given = 0;
    const smooth = simulate((arrived, now) => {
      for (; given < arrived.length; given++) track.add(arrived[given].t, arrived[given].pose as never, arrived[given].at);
      return track.at(now);
    });
    const worst = Math.max(...smooth.speeds.slice(30).map((v) => Math.abs(v / smooth.speed - 1)));
    expect(worst).toBeLessThan(0.08);

    // before: positions on the server's clock, straight lines between them
    let skew: number | null = null;
    const samples: { t: number; pose: never }[] = [];
    let seen = 0;
    const before = simulate((arrived, now) => {
      for (; seen < arrived.length; seen++) {
        const a = arrived[seen];
        skew = skew === null ? a.at - a.server : skew + (a.at - a.server - skew) * 0.1;
        samples.push({ t: a.server, pose: a.pose as never });
      }
      if (skew === null) return null;
      const t = now - skew - 150;
      if (t > samples[samples.length - 1].t) return samples[samples.length - 1].pose;
      for (let i = 1; i < samples.length; i++)
        if (t <= samples[i].t) {
          const a = samples[i - 1], b = samples[i], k = (t - a.t) / (b.t - a.t);
          return [0, 1, 2].map((j) => (a.pose as number[])[j] + ((b.pose as number[])[j] - (a.pose as number[])[j]) * k);
        }
      return samples[0].pose;
    });
    const jolt = Math.max(...before.speeds.slice(30).map((v) => Math.abs(v / before.speed - 1)));
    expect(jolt).toBeGreaterThan(0.5);
    expect(DELAY).toBeLessThanOrEqual(300);
  });

  it('kommt eine Position zu spät, fliegt das Flugzeug kurz weiter und gleitet dann ohne Sprung zurück', () => {
    const track = new Track();
    const pose = (z: number): never => [0, 200, z, 0, 0, 0, 36] as never;
    // 125 ms apart, arriving 40 ms later; then a gap of 600 ms, then one far off the straight line
    for (let i = 0; i <= 8; i++) track.add(i * 125, pose(-4.5 * i), i * 125 + 40);
    const steps: number[] = [];
    let last = track.at(1000)!;
    for (let now = 1000; now < 2600; now += 1000 / 60) {
      if (Math.abs(now - 1700) < 9) track.add(1500, [8, 200, -54, 0, 0, 0, 36] as never, 1700);
      const p = track.at(now)!;
      steps.push(Math.hypot(p[0] - last[0], p[2] - last[2]));
      last = p;
    }
    // never more than a usual frame's way plus a little, even when the late position pulls it 8 m sideways
    expect(Math.max(...steps)).toBeLessThan(36 / 60 + 0.5);
  });

  it('das ganze Fluggebiet liegt innerhalb der Grenzen, die der Server prüft', () => {
    const city = decodeCity(fromBase64(city64));
    let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const b of city.buildings) for (const [x, z] of b.pts) [x0, x1, z0, z1] = [Math.min(x0, x), Math.max(x1, x), Math.min(z0, z), Math.max(z1, z)];
    // as in main.ts: the plane turns back beyond this circle; 3 km more for the turn
    const r = Math.max(x1 - x0, z1 - z0) / 2 + 1500 + 3000;
    const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
    expect(cx - r).toBeGreaterThan(AREA.minX);
    expect(cx + r).toBeLessThan(AREA.maxX);
    expect(cz - r).toBeGreaterThan(AREA.minZ);
    expect(cz + r).toBeLessThan(AREA.maxZ);
    expect(parsePose([cx, 1100, cz, 1, 0.5, 0.6, 160])).not.toBeNull();
    expect(1000 / LIMITS.sendHz).toBeGreaterThan(1000 / LIMITS.rate);
  });

  it('eigene Farben der Flugzeuge, keine Farbe der Daten', () => {
    const data = [...Object.values(CATEGORIES).map((c) => c.color), ...Object.values(MONEY)].map((c) => c.toLowerCase());
    for (const c of PLAYER_COLORS) expect(data).not.toContain(c);
    expect(new Set(PLAYER_COLORS).size).toBe(PLAYER_COLORS.length);
  });
});

describe('echter Flugverkehr (traffic.ts)', async () => {
  const { predict, applyList, shownAt } = await import('../src/flug/traffic');
  type Real = import('../src/flug/traffic').Real;
  const { drawScale } = await import('../src/flug/multiplayer');
  const base = { x: 0, y: 1000, z: 0, track: 0, speed: 100, climb: 5, turn: 0 };

  it('fliegt geradeaus nach Kurs und Tempo weiter, steigt mit der Steigrate, höchstens zweieinhalb Minuten lang', () => {
    const [x, y, z] = predict(base, 10);
    expect(x).toBeCloseTo(0, 6);
    expect(z).toBeCloseTo(-1000, 6);
    expect(y).toBeCloseTo(1050, 6);
    expect(predict({ ...base, track: Math.PI / 2 }, 10)[0]).toBeCloseTo(1000, 6);
    expect(predict(base, 600)[2]).toBeCloseTo(-15000, 6);
    expect(predict({ ...base, climb: -50 }, 150)[1]).toBe(20);
  });

  it('folgt in der Kurve dem Kreis: nach einer halben Runde gegenüber, im Abstand des Durchmessers', () => {
    const turn = 0.1;
    const r = base.speed / turn;
    // eine halbe Runde dauert π / 0,1 s ≈ 31 s: hier nur eine Viertelrunde (innerhalb der 30 s auf dem Bogen)
    const [x, , z, h] = predict({ ...base, turn }, Math.PI / 2 / turn);
    expect(x).toBeCloseTo(r, 3);
    expect(z).toBeCloseTo(-r, 3);
    expect(h).toBeCloseTo(Math.PI / 2, 6);
    // jeder Punkt liegt auf dem Kreis um (r, 0)
    for (const t of [3, 7, 12]) {
      const p = predict({ ...base, turn }, t);
      expect(Math.hypot(p[0] - r, p[2])).toBeCloseTo(r, 3);
    }
  });

  it('eine neue Liste verschiebt das Flugzeug nicht sprunghaft, sondern lässt den Unterschied ausklingen', () => {
    const known = new Map<number, Real>();
    const [lat, lon] = [51.0892, 6.5899];
    applyList(known, [[1, lat, lon, 1000, 0, 100, 0, 0, 1, 'EWG1AB']], 0, 0);
    const before = shownAt(known.get(1)!, 15_000);
    // die nächste Liste: 300 m weiter östlich als vorhergesagt
    const east = 300 / (111_320 * Math.cos((lat * Math.PI) / 180));
    const north = 1500 / 110_574;
    applyList(known, [[1, lat + north, lon + east, 1000, 0, 100, 0, 0, 1, 'EWG1AB']], 0, 15_000);
    const r = known.get(1)!;
    const now = shownAt(r, 15_000);
    expect(Math.hypot(now[0] - before[0], now[2] - before[2])).toBeLessThan(0.5);
    // nach einigen Sekunden ist es auf der neuen Bahn
    const later = shownAt(r, 15_000 + 20_000);
    expect(later[0]).toBeCloseTo(300, -1);
    // wer nicht mehr in der Liste steht, verschwindet; neue kommen dazu
    const { added, removed } = applyList(known, [[2, lat, lon, 500, 0, 50, 0, 0, 0, '']], 0, 30_000);
    expect(removed.map((x) => x.id)).toEqual([1]);
    expect(added.map((x) => x.id)).toEqual([2]);
  });

  it('weit entfernte große Flugzeuge bleiben einige Pixel groß, nahe in echter Größe', () => {
    expect(drawScale(500, 900, 60, 34, 12, 60)).toBe(1);
    const far = drawScale(20_000, 900, 60, 34, 12, 60);
    const focal = 450 / Math.tan(Math.PI / 6);
    expect((34 * far * focal) / 20_000).toBeCloseTo(12, 6);
  });
});

describe('echter Flugverkehr: Zeichnen', async () => {
  const { Scene, PerspectiveCamera, Matrix4, Vector3, Quaternion } = await import('three');
  const { createTrafficView } = await import('../src/flug/traffic');
  const { unproject } = await import('../src/flug/geo');

  it('zeichnet Flugzeuge jenseits der Kamera-Reichweite in ihrer Richtung, 28 km weit, nie an der Kamera', () => {
    const view = createTrafficView({ scene: new Scene(), layer: document.createElement('div') });
    const camera = new PerspectiveCamera(60, 0.5, 2, 30000);
    camera.position.set(0, 200, 0);
    camera.lookAt(0, 200, -1);
    camera.updateMatrixWorld();
    const far = unproject(0, -40_000);
    const near = unproject(3000, -2000);
    view.set([[1, far.lat, far.lon, 3000, 0, 200, 0, 0, 1, 'EWG1AB'], [2, near.lat, near.lon, 800, 0, 200, 0, 0, 1, 'EWG2CD']], 0, 0, 1000);
    view.update(camera, 400, 800, 1000);
    const at = (i: number) => {
      const m = new Matrix4();
      view.meshes[1].getMatrixAt(i, m);
      const p = new Vector3();
      const s = new Vector3();
      m.decompose(p, new Quaternion(), s);
      return { p, s: s.x };
    };
    expect(view.meshes[1].count).toBe(2);
    const a = at(0);
    // 40 km off: drawn 28 km off in the same direction, not inside the camera
    expect(a.p.distanceTo(camera.position)).toBeCloseTo(28_000, -1);
    const dir = a.p.clone().sub(camera.position).normalize();
    const want = new Vector3(0, 2800, -40_000).normalize();
    expect(dir.angleTo(want)).toBeLessThan(1e-3);
    // a near one where it is, life size or a little larger
    const b = at(1);
    expect(b.p.x).toBeCloseTo(3000, -1);
    expect(b.p.z).toBeCloseTo(-2000, -1);
    expect(b.s).toBeGreaterThanOrEqual(1);
    expect(b.s).toBeLessThan(3);
  });
});

describe('echter Flugverkehr: Rufzeichen und Einzelheiten', async () => {
  const { Scene, PerspectiveCamera } = await import('three');
  const { createTrafficView } = await import('../src/flug/traffic');
  const { unproject } = await import('../src/flug/geo');

  it('Linienflüge tragen ihr Rufzeichen auch weit weg; ein Tipp darauf öffnet die Einzelheiten, andere Schilder nicht', () => {
    const layer = document.createElement('div');
    const picked: number[] = [];
    const view = createTrafficView({ scene: new Scene(), layer, onPick: (id) => picked.push(id) });
    const camera = new PerspectiveCamera(60, 0.5, 2, 30000);
    camera.position.set(0, 200, 0);
    camera.lookAt(0, 2000, -20000);
    camera.updateMatrixWorld();
    const far = unproject(0, -25_000);
    const near = unproject(300, -2000);
    const info = ['Eurowings', 'Airbus A320neo', ['Palma', 'PMI', 'Düsseldorf', 'DUS', 0.97]] as const;
    view.set(
      [
        [1, far.lat, far.lon, 9000, 0, 200, 0, 0, 1, 'EWG9AB', info as never],
        [2, near.lat, near.lon, 400, 0, 50, 0, 0, 0, '', null],
      ],
      0,
      0,
      1000,
    );
    view.update(camera, 400, 800, 1000);
    const tags = [...layer.querySelectorAll<HTMLButtonElement>('.mp-tag.real')];
    const airliner = tags.find((t) => t.textContent!.startsWith('EWG9AB'))!;
    const small = tags.find((t) => t.textContent!.startsWith('Kleinflugzeug'))!;
    // 25 km off: still named, without the height
    expect(airliner.hidden).toBe(false);
    expect(airliner.textContent).toBe('EWG9AB');
    expect(airliner.classList.contains('pick')).toBe(true);
    expect(small.textContent).toBe('Kleinflugzeug · 400 m');
    expect(small.classList.contains('pick')).toBe(false);
    airliner.click();
    small.click();
    expect(picked).toEqual([1]);
    expect(view.get(1)).toMatchObject({ label: 'EWG9AB', info });
    view.pick(1);
    view.update(camera, 400, 800, 1100);
    expect(airliner.classList.contains('on')).toBe(true);
    // gone from the list: no details any more
    view.set([], 0, 0, 2000);
    expect(view.get(1)).toBeNull();
  });
});
