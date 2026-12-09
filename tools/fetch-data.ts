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
  // people
  'grevenbroich-die-bevoelkerung-nach-geburtsjahrgaengen',
  'bevoelkerung-nach-geburtsjahrgaengen-31-12-2024',
  'gv-bevoelkerungsdaten_31-12-2025',
  'bevoelkerungsdaten-31-12-2024',
  'grevenbroich-bevoelkerungsentwicklung',
  'grevenbroich-bevoelkerung-nach-familienstand',
  'bevoelkerung-nach-familienstand-31-12-2024',
  'grevenbroich-haushalte-nach-haushaltsgroesse',
  'grevenbroich-haushalte-nach-seniorenstatus-des-haushalts',
  'grevenbroich-haushalte-nach-typ-des-privaten-haushalts-familien',
  'grevenbroich-haushalte-nach-typ-des-privaten-haushalts-lebensform',
  // Standesamt
  'grevenbroich-geburten',
  'grevenbroich-eheschliessungen',
  'grevenbroich-sterbefaelle',
  // places
  'stadtteile_grevenbroich',
  'grevenbroich-defibrillatoren',
  'grevenbroich-rettungspunkte',
  'grevenbroich-notanlaufstellen-flaechendeckender-stromausfall',
  'grevenbroich-stolpersteine-gv-18012023',
  'grevenbroich-kunst-im-offenen-raum',
  'spielplaetze',
  'grevenbroich-bolzplaetze',
  'grevenbroich-basketballplaetze',
  'grevenbroich-tennisplaetze',
  'sportplaetze',
  'sporthallen',
  'schwimmbaeder',
  'grevenbroich-kindertageseinrichtungen',
  'grevenbroich-schulen',
  'ogs-grevenbroich',
  'grevenbroich-jugendfreizeiteinrichtungen',
  'grevenbroich-e-ladesaeulen',
  'grevenbroich-glascontainer-standorte',
  'grevenbroich-friedhoefe',
  'grevenbroich-juedische-friedhoefe',
  'seniorenwohnheime',
  'grevenbroich-altentagesstaetten',
  'grevenbroich-unterkuenfte',
  'grevenbroich-partnerstaedte',
  // events and customs
  'grevenbroich-volks-und-heimatfeste-2027',
  'grevenbroich-sankt-martinsumzuege-2026',
  'grevenbroich-stadtschuetzenorden',
  'grevenbroich-brauchtumsvereine',
  'rhein-kreis-neuss-ueberblick-karnevalsumzuege',
  // traffic, library
  'grevenbroich-2021-unfallatlas',
  'grevenbroich-stadtbuecherei-besuche',
  'grevenbroich-stadtbuecherei-bestand-und-entleihungen',
];

/**
 * The bicycle counter dataset of the district holds ~2 million hourly records for five stations. Only the
 * Grevenbroich station is needed, and only in sums: these are fetched as aggregates through the portal's query API.
 * The query is stored with the result (sources.json), so it can be repeated.
 */
const AGGREGATES = [
  { id: 'radzaehlstelle-grevenbroich-tage', dataset: 'eco-counter-data', groupBy: 'date_format(date, "yyyy-MM-dd") as tag' },
  { id: 'radzaehlstelle-grevenbroich-wochentag-stunde', dataset: 'eco-counter-data', groupBy: 'date_format(date, "e") as wochentag, date_format(date, "HH") as stunde' },
];
const COUNTER_WHERE = 'counter_name="Grevenbroich"';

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
for (const a of AGGREGATES) {
  const meta = (await get(`${PORTAL}/api/v2/catalog/datasets/${a.dataset}`)).dataset.metas.default;
  const q = new URLSearchParams({ where: COUNTER_WHERE, select: 'sum(counts) as anzahl', group_by: a.groupBy, timezone: 'Europe/Berlin', limit: '10000' });
  const query = `${PORTAL}/api/v2/catalog/datasets/${a.dataset}/records?${q}`;
  const records = (await get(query)).records.map((r: { record: { fields: unknown } }) => r.record.fields);
  writeFileSync(`data/raw/${a.id}.json`, JSON.stringify(records, null, 1) + '\n');
  sources[a.id] = {
    title: `${meta.title} – Zählstelle Grevenbroich, summiert`,
    publisher: meta.publisher ?? null,
    modified: meta.modified,
    license: meta.license,
    records: records.length,
    url: `${PORTAL}/explore/dataset/${a.dataset}/`,
    query,
    fetched: new Date().toISOString().slice(0, 10),
  };
  console.log(`${a.id}: ${records.length}`);
}
writeFileSync('data/sources.json', JSON.stringify(sources, null, 2) + '\n');
