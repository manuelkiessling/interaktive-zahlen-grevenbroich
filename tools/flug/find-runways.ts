/**
 * Looks for places for a landing strip in the city model: a straight strip on open fields whose approach corridors at
 * both ends are clear (airfield-check.ts). Prints the best candidates; the chosen ones are written by hand into
 * src/flug/airfield.ts, and the tests check them again.
 *
 *   npx tsx tools/flug/find-runways.ts [length=700] [max distance from the town hall in m=7000]
 */
import city64 from '../../src/flug/generated/city';
import { decodeCity, fromBase64 } from '../../src/flug/city-format';
import { rasterize, checkRunway } from '../../src/flug/airfield-check';
import { unproject } from '../../src/flug/geo';
import { LANDMARKS, INSTALLATION, OVERVIEW_AT } from '../../src/flug/landmarks';
import { project } from '../../src/flug/geo';

const length = Number(process.argv[2] ?? 700);
const reach = Number(process.argv[3] ?? 7000);
const t0 = Date.now();
const r = rasterize(decodeCity(fromBase64(city64)));
console.error(`raster ${r.nx}×${r.nz} in ${Date.now() - t0} ms`);
void INSTALLATION;
const [ix, iz] = project(OVERVIEW_AT.lat, OVERVIEW_AT.lon);

const found: { x: number; z: number; heading: number; dist: number }[] = [];
for (let x = -reach; x <= reach; x += 50)
  for (let z = -reach; z <= reach; z += 50) {
    const dist = Math.hypot(x, z);
    if (dist > reach || Math.hypot(x - ix, z - iz) < 1500) continue;
    for (let deg = 0; deg < 180; deg += 5) {
      const rw = { id: '', name: '', x, z, heading: (deg * Math.PI) / 180, length, width: 30 };
      if (!checkRunway(r, rw, true).length) found.push({ x, z, heading: deg, dist });
    }
  }
console.error(`${found.length} clear strips in ${Math.round((Date.now() - t0) / 1000)} s`);
// one per area: the nearest to the town hall first, then nothing within 1,2 km of one already taken
found.sort((a, b) => a.dist - b.dist);
const taken: typeof found = [];
for (const f of found) if (!taken.some((t) => Math.hypot(t.x - f.x, t.z - f.z) < 1200)) taken.push(f);
for (const f of taken.slice(0, 15)) {
  const near = LANDMARKS.reduce((b, l) => (Math.hypot(l.x - f.x, l.z - f.z) < Math.hypot(b.x - f.x, b.z - f.z) ? l : b));
  const ll = unproject(f.x, f.z);
  const same = found.filter((g) => Math.hypot(g.x - f.x, g.z - f.z) < 300).map((g) => g.heading);
  console.log(`${f.x}\t${f.z}\t${f.heading}°\t${Math.round(f.dist)} m\t${ll.lat.toFixed(5)},${ll.lon.toFixed(5)}\tnear ${near.title} (${Math.round(Math.hypot(near.x - f.x, near.z - f.z))} m)\theadings ${[...new Set(same)].join(',')}`);
}
