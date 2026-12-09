import { describe, expect, it } from 'vitest';
import { airlineOf, createRoutes, infoOf, legOf, modelOf, parseRoute } from '../src/flights.ts';

const R = Math.PI / 180;
const airport = (location: string, iata: string, lat: number, lon: number) => ({ name: `${location} Airport`, icao: 'XXXX', iata, location, lat, lon });
const SOF = airport('Sofia', 'SOF', 42.6967, 23.4114);
const LHR = airport('London', 'LHR', 51.4706, -0.4619);
const PRG = airport('Prague', 'PRG', 50.1008, 14.26);
const MAN = airport('Manchester', 'MAN', 53.3537, -2.275);
const BLR = airport('Bangalore', 'BLR', 13.1979, 77.7063);
const CGN = airport('Cologne', 'CGN', 50.8659, 7.1427);
const MEM = airport('Memphis', 'MEM', 35.0424, -89.9767);
const PMI = airport('Palma De Mallorca', 'PMI', 39.5517, 2.7388);
const DUS = airport('Düsseldorf', 'DUS', 51.2895, 6.7668);
const route = (...a: ReturnType<typeof airport>[]) => parseRoute({ _airports: a })!;
/** over Grevenbroich */
const [LAT, LON] = [51.09, 6.59];

describe('Strecken der Linienflüge', () => {
  it('Namen der Orte auf Deutsch, Kürzel nach IATA', () => {
    expect(route(PRG, MAN)).toEqual([
      { place: 'Prag', code: 'PRG', lat: PRG.lat, lon: PRG.lon },
      { place: 'Manchester', code: 'MAN', lat: MAN.lat, lon: MAN.lon },
    ]);
    expect(route(PMI, DUS)[0].place).toBe('Palma');
    expect(parseRoute({ _airports: [SOF] })).toBeNull();
    expect(parseRoute({ nothing: 1 })).toBeNull();
  });

  it('eine Strecke gilt nur, wenn das Flugzeug auf ihr unterwegs ist und auf das Ziel zufliegt', () => {
    // Prague to Manchester passes the Rhineland, flying west-northwest
    const leg = legOf(route(PRG, MAN), LAT, LON, 290 * R)!;
    expect([leg.from.code, leg.to.code]).toEqual(['PRG', 'MAN']);
    expect(leg.done).toBeGreaterThan(0.4);
    expect(leg.done).toBeLessThan(0.75);
    // the same flight number, but flying east: not this route
    expect(legOf(route(PRG, MAN), LAT, LON, 100 * R)).toBeNull();
    // Sofia to Palma is far off: no route
    expect(legOf(route(SOF, PMI), LAT, LON, 240 * R)).toBeNull();
  });

  it('von mehreren Abschnitten der, auf dem das Flugzeug ist; nah am Flughafen zählt auch', () => {
    const r = route(BLR, CGN, MEM);
    const leg = legOf(r, LAT, LON, 280 * R)!;
    expect([leg.from.code, leg.to.code]).toEqual(['CGN', 'MEM']);
    expect(leg.done).toBeLessThan(0.02);
    // landing at Düsseldorf, 25 km before it
    const home = legOf(route(PMI, DUS), LAT, LON, 20 * R)!;
    expect([home.from.place, home.to.place, home.done > 0.95]).toEqual(['Palma', 'Düsseldorf', true]);
  });

  it('Fluggesellschaft und Flugzeugtyp in Worten', () => {
    expect(airlineOf('EWG9AB')).toBe('Eurowings');
    expect(airlineOf('DLH4AB')).toBe('Lufthansa');
    expect(airlineOf('ZZZ1')).toBe('');
    expect(modelOf('A20N')).toBe('Airbus A320neo');
    expect(modelOf('B38M')).toBe('Boeing 737 MAX 8');
    expect(modelOf('E295')).toBe('Embraer 195-E2');
    expect(modelOf('XY12')).toBe('Typ XY12');
    expect(modelOf('')).toBe('');
    expect(infoOf('BAW863Z', 'A320', route(PRG, LHR), LAT, LON, 280 * R)).toEqual(['British Airways', 'Airbus A320', ['Prag', 'PRG', 'London', 'LHR', expect.any(Number)]]);
    expect(infoOf('BAW863Z', 'A320', null, LAT, LON, 280 * R)).toEqual(['British Airways', 'Airbus A320', null]);
  });

  it('jede Strecke wird einmal nachgeschlagen und behalten, auch wenn es keine gibt; nach einem Fehler später noch einmal', async () => {
    let t = 0;
    const asked: string[] = [];
    let down = false;
    const routes = createRoutes({
      now: () => t,
      fetch: (async (url: string) => {
        asked.push(url);
        if (down) throw new Error('down');
        if (url.endsWith('/EWG1AB.json')) return new Response(JSON.stringify({ _airports: [PMI, DUS] }));
        return new Response('', { status: 404 });
      }) as typeof fetch,
    });
    await routes.prepare(['EWG1AB', 'EWG1AB', 'XYZ9'], 1000);
    expect(asked).toEqual(['https://vrs-standing-data.adsb.lol/routes/EW/EWG1AB.json', 'https://vrs-standing-data.adsb.lol/routes/XY/XYZ9.json']);
    expect(routes.route('EWG1AB')?.map((a) => a.code)).toEqual(['PMI', 'DUS']);
    expect(routes.route('XYZ9')).toBeNull();
    await routes.prepare(['EWG1AB', 'XYZ9'], 1000);
    expect(asked).toHaveLength(2);
    // hours later: asked again; the source is down: tried again after ten minutes, not before
    t += 7 * 3_600_000;
    down = true;
    await routes.prepare(['EWG1AB'], 1000);
    expect(asked).toHaveLength(3);
    expect(routes.route('EWG1AB')).toBeNull();
    t += 5 * 60_000;
    await routes.prepare(['EWG1AB'], 1000);
    expect(asked).toHaveLength(3);
    t += 6 * 60_000;
    down = false;
    await routes.prepare(['EWG1AB'], 1000);
    expect(asked).toHaveLength(4);
    expect(routes.route('EWG1AB')).not.toBeNull();
  });
});
