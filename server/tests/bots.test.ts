import { describe, expect, it } from 'vitest';
import { BOTS, WAYPOINTS, botPose, createBot, stepBot } from '../src/bots.ts';
import { AREA, parsePose } from '../src/protocol.ts';

/** the same random numbers every run */
const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

describe('Rundflüge', () => {
  it('fliegen zwei Stunden lang wie ein kleines Flugzeug: über der Stadt, in sanften Kurven, nie zu tief', () => {
    const rnd = seeded(11);
    const xs = WAYPOINTS.map((w) => w[0]);
    const zs = WAYPOINTS.map((w) => w[1]);
    for (let n = 0; n < BOTS.count; n++) {
      const b = createBot(n + 1, n, rnd);
      const places = new Set<number>();
      let heading = b.heading;
      const bad: string[] = [];
      const check = (ok: boolean, what: string) => {
        if (!ok && bad.length < 5) bad.push(what);
      };
      for (let i = 0; i < 2 * 3600 * 10; i++) {
        stepBot(b, 0.1, rnd);
        places.add(b.target);
        check(parsePose(botPose(b)) !== null, 'Position, die der Server nicht annimmt');
        check(b.y > BOTS.minAlt - 25 && b.y < BOTS.maxAlt + 25, `Höhe ${b.y}`);
        check(b.speed >= BOTS.minSpeed - 0.01 && b.speed <= BOTS.maxSpeed + 0.01, `Tempo ${b.speed}`);
        check(Math.abs(b.bank) < 0.55, `Schräglage ${b.bank}`);
        let d = Math.abs(b.heading - heading);
        d = Math.min(d, Math.PI * 2 - d);
        check(d <= BOTS.turnRate * 0.1 + 1e-9, `Kurve ${d}`);
        heading = b.heading;
        // over the town: never far beyond its places
        check(b.x > Math.min(...xs) - 2500 && b.x < Math.max(...xs) + 2500 && b.z > Math.min(...zs) - 2500 && b.z < Math.max(...zs) + 2500, `Ort ${b.x} ${b.z}`);
      }
      expect(bad).toEqual([]);
      // it gets around: many different places, no endless circling
      expect(places.size).toBeGreaterThan(15);
    }
  });
});
