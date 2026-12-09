/**
 * Downloads the datasets the site uses from the open-data portal of the Rhein-Kreis Neuss, where the city of
 * Grevenbroich publishes its open data. Records go to data/raw/<id>.json as delivered, metadata (title, last change,
 * licence, link) to data/sources.json. Both are committed: the site is built from these files, not from the live
 * portal, so every number on the page can be traced to a file in the repository.
 *
 *   npm run fetch-data
 */
import { mkdirSync, writeFileSync } from 'node:fs';

const PORTAL = 'https://opendata.rhein-kreis-neuss.de';
export const DATASETS = [
  'grevenbroich-die-bevoelkerung-nach-geburtsjahrgaengen',
  'bevoelkerung-nach-geburtsjahrgaengen-31-12-2024',
  'gv-bevoelkerungsdaten_31-12-2025',
  'grevenbroich-bevoelkerungsentwicklung',
  'grevenbroich-geburten',
  'grevenbroich-defibrillatoren',
  'grevenbroich-rettungspunkte',
  'grevenbroich-notanlaufstellen-flaechendeckender-stromausfall',
  'stadtteile_grevenbroich',
];

const get = async (url: string) => {
  const res = await fetch(url, { headers: { 'user-agent': 'interaktive-zahlen-grevenbroich (open-data build script)' } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
};

mkdirSync('data/raw', { recursive: true });
const sources: Record<string, unknown> = {};
for (const id of DATASETS) {
  const meta = (await get(`${PORTAL}/api/v2/catalog/datasets/${id}`)).dataset.metas.default;
  const records = await get(`${PORTAL}/api/v2/catalog/datasets/${id}/exports/json`);
  writeFileSync(`data/raw/${id}.json`, JSON.stringify(records, null, 1) + '\n');
  sources[id] = {
    title: meta.title,
    publisher: meta.publisher ?? null,
    modified: meta.modified,
    license: meta.license,
    records: records.length,
    url: `${PORTAL}/explore/dataset/${id}/`,
    fetched: new Date().toISOString().slice(0, 10),
  };
  console.log(`${id}: ${records.length}`);
}
writeFileSync('data/sources.json', JSON.stringify(sources, null, 2) + '\n');
