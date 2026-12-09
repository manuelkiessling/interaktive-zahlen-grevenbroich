/**
 * The places of "Grevenbroich von oben" that carry numbers: what each sign says, where it stands and why, and where
 * every number comes from. Numbers are only derived here, from the files they come from (data/raw, data/flug);
 * tests/flug.test.ts checks them against those files.
 *
 * Placement rule: a place is only used when it is certain – a named OSM object (src/flug/generated/places.json), an
 * address from the town's own data, or a place the budget draft names in so many words. Measures without such a
 * place stand on one sign above the town hall ("Ohne genauen Ort").
 */
import haushalt from '../../data/flug/haushalt-massnahmen.json';
import geburten from '../../data/raw/grevenbroich-geburten.json';
import schulen from '../../data/raw/grevenbroich-schulen.json';
import baeder from '../../data/raw/schwimmbaeder.json';
import jugend from '../../data/raw/grevenbroich-jugendfreizeiteinrichtungen.json';
import rad from '../../data/raw/radzaehlstelle-grevenbroich-tage.json';
import steine from '../../data/raw/grevenbroich-stolpersteine-gv-18012023.json';
import sources from '../../data/sources.json';
import places from './generated/places.json';
import stadtteile from '../generated/stadtteile.json';
import bezirke from '../../data/raw/gv-bevoelkerungsdaten_31-12-2025.json';
import osmMeta from '../../data/flug/osm-meta.json';
import { project, ringCentroid, unproject, type XZ } from './geo';

export type Category = 'haushalt' | 'menschen' | 'verkehr' | 'erinnerung';

/**
 * Colours of the kinds (checked with the dataviz palette validator, light mode: PASS). Text never wears them; every
 * kind also has its own shape (beam cross-section, marker, icon). The Stolpersteine light itself is a warm white.
 */
export const CATEGORIES: Record<Category, { label: string; color: string }> = {
  haushalt: { label: 'Haushalt 2027 (Entwurf)', color: '#e0a526' },
  menschen: { label: 'Menschen', color: '#3f8fd9' },
  verkehr: { label: 'Unterwegs', color: '#3fb58a' },
  erinnerung: { label: 'Erinnerung', color: '#9a6fb0' },
};

export type Src = { label: string; url: string };
export type Bar = { label: string; value: number; text: string; /** own colour (else the kind of place) */ color?: string; /** a piece stacked on top */ on?: { value: number; color: string } };
export type Chart = { bars: Bar[]; /** metres of column per unit of value */ scale: number; unit: string; caption: string; /** label of the bar to stress */ highlight?: string; /** bars side by side instead of columns (long names) */ horizontal?: boolean };
export type Landmark = {
  id: string;
  category: Category;
  /** shown from afar */
  title: string;
  /** the core statement, one line (docked card, list) */
  short: string;
  /** one key figure for the small mark at the beam */
  figure: string;
  /** shown when close and in the details */
  lines: string[];
  /** how the place was found */
  place: string;
  lat: number;
  lon: number;
  x: number;
  z: number;
  chart?: Chart;
  /** the chart in the docked card, when it differs from the columns (the town's districts side by side) */
  card?: Chart;
  /** the middle of a place larger than its beam (the installation) and the way to look at it: the card, the course
   *  and "Hinfliegen" use it (set in main.ts) */
  focus?: { x: number; z: number; heading: number; half: number };
  /** a page with more on the place, linked in the card (folded too) and in the list */
  link?: Src;
  /** further charts in the opened card */
  more?: Chart[];
  sources: Src[];
  /** smaller beam (many of a kind) */
  small?: boolean;
  /** Stolpersteine: a quiet light, nothing that moves */
  quiet?: boolean;
  /** longer text only in the details (inscriptions) */
  detail?: string[];
  draft?: boolean;
};

// ------------------------------------------------------------------ formatting

const nf1 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
export const int = (n: number) => nf0.format(n);
/** cents → "14,2 Mio. €"; below 0,1 Mio. € in thousands: "60.000 €" */
export function eur(cents: number) {
  const e = cents / 100;
  if (e >= 95_000) return `${nf1.format(e / 1e6)} Mio. €`;
  return `${nf0.format(Math.round(e / 1000) * 1000)} €`;
}
const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);

// ------------------------------------------------------------------ sources

const portal = (id: keyof typeof sources): Src => ({ label: `${sources[id].title} (${sources[id].publisher}, Open-Data-Portal)`, url: sources[id].url });
const DOC = haushalt.doc;
export const draftSrc = (page: number): Src => ({ label: `${DOC.title}, S. ${page}`, url: `${DOC.url}#page=${page}` });
export const OSM_SRC: Src = { label: `Karte: © OpenStreetMap-Mitwirkende, ODbL (Stand ${osmMeta.osmBase.slice(0, 10).split('-').reverse().join('.')})`, url: 'https://www.openstreetmap.org/copyright' };
export const DRAFT_NOTE = 'Entwurf der Verwaltung für den Haushalt 2027. Der Rat hat ihn noch nicht beschlossen.';

const M = Object.fromEntries(haushalt.measures.map((m) => [m.key, m])) as Record<string, (typeof haushalt.measures)[number]>;
const LOC = Object.fromEntries(haushalt.locations.map((l) => [l.key, l])) as Record<string, (typeof haushalt.locations)[number]>;

/** the years in which a measure pays out something, with the amount */
const years = (r: Record<string, number>) => Object.entries(r).filter(([, v]) => v > 0).map(([y, v]) => ({ year: Number(y), v }));
const span = (r: Record<string, number>) => {
  const y = years(r);
  return y.length === 1 ? `${y[0].year}` : `${y[0].year} bis ${y[y.length - 1].year}`;
};
/** "Erweiterung: 17,4 Mio. € (2027 bis 2029)" */
const measureLine = (label: string, key: string) => `${label}: ${eur(sum(M[key].out))} (${span(M[key].out)})`;
const grantLine = (key: string, what = 'Dafür') => (sum(M[key].in) > 0 ? `${what} sind ${eur(sum(M[key].in))} Zuschüsse als Einnahme eingeplant.` : null);
/** notes of the budget project on contradictions or uncertainties (shown in the details) */
const flagText = (f: { title: string; explanation: string }) =>
  `${f.title}${/[?.!:]$/.test(f.title) ? '' : ':'} ${f.explanation.replace('Diese Website folgt', 'Die Zahlen hier folgen').replace('auf dieser Website', 'hier')}`;
const flagLines = (keys: string[]) => keys.flatMap((k) => M[k].flags.map(flagText));

/** metres of column per euro-cent: 10 m per million euros */
export const EUR_SCALE = 10 / 1e8;

const yearBars = (key: string): Bar[] => years(M[key].out).map(({ year, v }) => ({ label: String(year), value: v, text: eur(v) }));

const at = (lat: number, lon: number) => {
  const [x, z] = project(lat, lon);
  return { lat, lon, x, z };
};

// ------------------------------------------------------------------ places from the town's data

const school = (re: RegExp) => {
  const hits = schulen.filter((s) => re.test(s.schulbezeichnung_1) || re.test(s.kurzbezeichnung));
  if (hits.length !== 1) throw new Error(`Schule ${re}: ${hits.length} Treffer`);
  return hits[0];
};
const pool = baeder.find((b) => b.stadtteil === 'Wevelinghoven')!;
const youth = jugend.find((j) => /Alte Feuerwache/.test(j.name_einrichtung))!;

// ------------------------------------------------------------------ budget

const haushaltMarks: Landmark[] = [];
const addBudget = (l: Omit<Landmark, 'category' | 'x' | 'z' | 'lat' | 'lon' | 'draft'> & { lat: number; lon: number }) =>
  haushaltMarks.push({ ...l, ...at(l.lat, l.lon), category: 'haushalt', draft: true });

{
  const s = school(/Diedrich-Uhlhorn/);
  addBudget({
    id: 'gesamtschule3',
    title: 'Gesamtschule III, Wevelinghoven',
    short: `${eur(sum(M.gesamtschule3.out) + sum(M.lehrschwimmbecken.out))} eingeplant`,
    figure: eur(sum(M.gesamtschule3.out) + sum(M.lehrschwimmbecken.out)),
    lines: [measureLine('Erweiterung der Gesamtschule III', 'gesamtschule3'), measureLine('Lehrschwimmbecken am selben Standort', 'lehrschwimmbecken'), grantLine('lehrschwimmbecken', 'Für das Lehrschwimmbecken')!],
    detail: flagLines(['gesamtschule3']),
    place: `Laut Entwurf entsteht die Erweiterung „am Standort der heutigen Diedrich-Uhlhorn-Realschule“ (S. ${LOC.gesamtschule3.ref.page}); Adresse aus den Schuldaten der Stadt: ${s.strasse}. Das Lehrschwimmbecken („am Standort Wevelinghoven“, S. ${LOC.lehrschwimmbecken.ref.page}) ist das Kleinschwimmbecken ${pool.strasse} aus den Bäderdaten der Stadt.`,
    lat: s.geo.lat,
    lon: s.geo.lon,
    chart: { bars: yearBars('gesamtschule3'), scale: EUR_SCALE, unit: 'ct', caption: 'Erweiterung Gesamtschule III: Auszahlungen je Jahr' },
    sources: [draftSrc(M.gesamtschule3.ref.page), draftSrc(LOC.gesamtschule3.ref.page), draftSrc(LOC.lehrschwimmbecken.ref.page), portal('grevenbroich-schulen'), portal('schwimmbaeder')],
  });
}
{
  const s = school(/Käthe-Kollwitz/);
  addBudget({
    id: 'kkg',
    title: 'Käthe-Kollwitz-Gesamtschule',
    short: `${eur(sum(M.kkgTurnhalle.out) + sum(M.kkgWerkraeume.out))} eingeplant`,
    figure: eur(sum(M.kkgTurnhalle.out) + sum(M.kkgWerkraeume.out)),
    lines: [measureLine('Sanierung der Turnhalle', 'kkgTurnhalle'), grantLine('kkgTurnhalle', 'Für die Turnhalle')!, measureLine('Neubau der Werkräume', 'kkgWerkraeume')],
    place: `Schuladresse aus den Schuldaten der Stadt: ${s.strasse}.`,
    lat: s.geo.lat,
    lon: s.geo.lon,
    sources: [draftSrc(M.kkgTurnhalle.ref.page), portal('grevenbroich-schulen')],
  });
}
{
  const s = school(/Erasmus/);
  addBudget({
    id: 'erasmus',
    title: 'Erasmus-Gymnasium',
    short: `Neubau: ${eur(sum(M.erasmus.out))}`,
    figure: eur(sum(M.erasmus.out)),
    lines: [measureLine('Neubau für die Naturwissenschaften', 'erasmus')],
    place: `Laut Entwurf „auf dem Gelände des Erasmusgymnasiums“ (S. ${LOC.erasmus.ref.page}); Adresse aus den Schuldaten der Stadt: ${s.strasse}.`,
    lat: s.geo.lat,
    lon: s.geo.lon,
    chart: { bars: yearBars('erasmus'), scale: EUR_SCALE, unit: 'ct', caption: 'Neubau Erasmus-Gymnasium: Auszahlungen je Jahr' },
    sources: [draftSrc(M.erasmus.ref.page), draftSrc(LOC.erasmus.ref.page), portal('grevenbroich-schulen')],
  });
}
{
  const s = school(/Grevenbroich-Süd\b/);
  addBudget({
    id: 'gsSuedstadt',
    title: 'Grundschule Südstadt',
    short: `Fassade: ${eur(sum(M.gsSuedstadt.out))}`,
    figure: eur(sum(M.gsSuedstadt.out)),
    lines: [measureLine('Energetische Sanierung der Gebäudehülle', 'gsSuedstadt')],
    place: `Im Entwurf „Grundschule Südstadt“. In den Schuldaten der Stadt trägt nur die Grundschule St. Josef den Zusatz „Grevenbroich-Süd“: ${s.strasse}.`,
    lat: s.geo.lat,
    lon: s.geo.lon,
    sources: [draftSrc(M.gsSuedstadt.ref.page), portal('grevenbroich-schulen')],
  });
}
addBudget({
  id: 'alteFeuerwache',
  title: 'Alte Feuerwache',
  short: `Umbau: ${eur(sum(M.alteFeuerwache.out))}`,
  figure: eur(sum(M.alteFeuerwache.out)),
  lines: [measureLine('Modernisierung und Umbau', 'alteFeuerwache'), grantLine('alteFeuerwache')!],
  place: `Jugendhilfezentrum Alte Feuerwache, ${youth.adresse_standort} (Daten der Stadt); Gebäude in OpenStreetMap (${places.alteFeuerwache.osm.join(', ')}).`,
  lat: places.alteFeuerwache.lat,
  lon: places.alteFeuerwache.lon,
  chart: { bars: yearBars('alteFeuerwache'), scale: EUR_SCALE, unit: 'ct', caption: 'Alte Feuerwache: Auszahlungen je Jahr' },
  sources: [draftSrc(M.alteFeuerwache.ref.page), portal('grevenbroich-jugendfreizeiteinrichtungen'), OSM_SRC],
});
addBudget({
  id: 'turnhalleNeukirchen',
  title: 'Neue Turnhalle Neukirchen',
  short: `Neubau: ${eur(sum(M.turnhalleNeukirchen.out))}`,
  figure: eur(sum(M.turnhalleNeukirchen.out)),
  lines: [measureLine('Neubau einer Turnhalle', 'turnhalleNeukirchen')],
  detail: flagLines(['turnhalleNeukirchen']),
  place: `Laut Entwurf „auf dem Gelände des ehemaligen Schwimmbads am Friedel-Netzer-Weg“ (S. ${LOC.turnhalleNeukirchen.ref.page}). Der Strahl steht in der Mitte dieser Straße (OpenStreetMap); das Grundstück selbst ist nicht genauer beschrieben.`,
  lat: places.friedelNetzerWeg.lat,
  lon: places.friedelNetzerWeg.lon,
  sources: [draftSrc(M.turnhalleNeukirchen.ref.page), draftSrc(LOC.turnhalleNeukirchen.ref.page), OSM_SRC],
});
addBudget({
  id: 'rechenzentrum',
  title: 'Rechenzentrum „Am Gasthausbusch“',
  short: `2028: Kauf ${eur(sum(M.rzAnkauf.out))}, Verkauf ${eur(sum(M.rzVerkauf.in))}`,
  figure: `Verkauf ${eur(sum(M.rzVerkauf.in))}`,
  lines: [
    `Für 2028 plant die Stadt ${eur(sum(M.rzAnkauf.out))} ein, um Grundstücke von Landwirten zu kaufen, und ${eur(sum(M.rzVerkauf.in))} Einnahmen aus dem Verkauf von Grundstücken für ein Rechenzentrum.`,
  ],
  detail: flagLines(['rzAnkauf']),
  place: `Der Entwurf nennt die Lage „Am Gasthausbusch“ (S. ${LOC.rechenzentrum.ref.page} und ${LOC.rzAnkauf.ref.page}). Der Strahl steht an der gleichnamigen Straße (OpenStreetMap); welche Grundstücke genau gemeint sind, steht dort nicht.`,
  lat: places.gasthausbusch.lat,
  lon: places.gasthausbusch.lon,
  chart: {
    bars: [
      { label: 'Kauf', value: sum(M.rzAnkauf.out), text: eur(sum(M.rzAnkauf.out)) },
      { label: 'Verkauf', value: sum(M.rzVerkauf.in), text: eur(sum(M.rzVerkauf.in)) },
    ],
    scale: EUR_SCALE,
    unit: 'ct',
    caption: 'Grundstücke für das Rechenzentrum, 2028: Kauf und Verkauf',
  },
  sources: [draftSrc(M.rzAnkauf.ref.page), draftSrc(M.rzVerkauf.ref.page), draftSrc(LOC.rechenzentrum.ref.page), draftSrc(LOC.rzAnkauf.ref.page), OSM_SRC],
});
for (const [key, pl, title] of [
  ['kwd1', places.anStMartin, 'Kirchplatz An St. Martin, Frimmersdorf'],
  ['kwd2', places.peterKauertzPlatz, 'Peter-Kauertz-Platz, Neurath'],
] as const) {
  addBudget({
    id: key,
    title,
    short: `Umgestaltung: ${eur(sum(M[key].out))}`,
    figure: eur(sum(M[key].out)),
    lines: [measureLine('Umgestaltung des Platzes', key), grantLine(key)!],
    place: `Laut Entwurf die „Fokusräume Kirchplatz „An St. Martin“ in Frimmersdorf und „Peter-Kauertz-Platz“ in Neurath“ (S. ${LOC.kraftwerksdoerfer.ref.page}). Der Strahl steht in der Mitte der gleichnamigen Straße (OpenStreetMap).`,
    lat: pl.lat,
    lon: pl.lon,
    sources: [draftSrc(M[key].ref.page), draftSrc(LOC.kraftwerksdoerfer.ref.page), OSM_SRC],
  });
}
for (const [key, re, title] of [
  ['ogsKapellen', /Kap\.\/Hemm/, 'Grundschule Kapellen'],
  ['ogsWevelinghoven', /Gebrüder-Grimm/, 'Gebrüder-Grimm-Schule'],
  ['ogsGustorf', /Erftaue/, 'Grundschule Erftaue, Gustorf'],
  ['ogsNeuenhausen', /am Welchenberg/, 'Grundschule am Welchenberg'],
  ['ogsElsen', /Erich Kästner/, 'Erich-Kästner-Schule, Elsen'],
  ['ogsNoithausen', /Arche Noah/, 'Grundschule Arche Noah'],
  ['ogsNeukirchen', /Jakobus/, 'Jakobus-Schule, Neukirchen'],
] as const) {
  const s = school(re);
  addBudget({
    id: key,
    title,
    short: `Ganztag: ${eur(sum(M[key].out))}`,
    figure: eur(sum(M[key].out)),
    lines: [measureLine('Ausbau für die Ganztagsbetreuung', key), grantLine(key)].filter((x): x is string => !!x),
    place: `Schuladresse aus den Schuldaten der Stadt: ${s.strasse}.`,
    lat: s.geo.lat,
    lon: s.geo.lon,
    small: true,
    sources: [draftSrc(M[key].ref.page), portal('grevenbroich-schulen')],
  });
}

/** measures without a certain place, on one sign above the town hall */
export const NO_PLACE = ['mobil', 'feuerwehrKapellen', 'baubetriebshof', 'festplatz', 'fwNeukirchen', 'vereinsheim'] as const;
export const SALES = ['verkaufGewerbe', 'verkaufSonst'] as const;
addBudget({
  id: 'ohneOrt',
  title: 'Ohne genauen Ort',
  short: 'Weitere Vorhaben im Entwurf',
  figure: `${NO_PLACE.length + SALES.length} Vorhaben`,
  lines: [
    ...NO_PLACE.map((k) => `${M[k].name.replace(/\s*\(.*\)$/, '')}: ${eur(sum(M[k].out))} (${span(M[k].out)})`),
    `Verkauf von Gewerbegrundstücken: ${eur(sum(M.verkaufGewerbe.in))} Einnahmen (${span(M.verkaufGewerbe.in)})`,
    `Verkauf weiterer Grundstücke: ${eur(sum(M.verkaufSonst.in))} Einnahmen (${span(M.verkaufSonst.in)})`,
  ],
  place: `Für diese Vorhaben nennt der Entwurf keinen genauen Ort (die neue Feuerwache Kapellen etwa nur „für den Löschzug Kapellen“, S. ${LOC.feuerwehrKapellen.ref.page}). Das Schild steht deshalb über dem Rathaus.`,
  lat: places.rathaus.lat,
  lon: places.rathaus.lon,
  sources: [...new Set([...NO_PLACE, ...SALES].map((k) => M[k].ref.page))].map(draftSrc),
});

// ------------------------------------------------------------------ the installation "Haushalt 2027 im Überblick"

/**
 * The key figures of the whole draft, as columns on a field at the edge of town (installation.ts). The place is not
 * from the budget: a large field (59 ha) north of the houses of Elsen, about 2,2 km north of the start over the town
 * hall. This is the light beam at the left end of the row; on the installation's footprint OpenStreetMap has no
 * buildings, roads or paths (checked in tests/flug.test.ts).
 */
export const OVERVIEW_AT = { lat: 51.10902, lon: 6.58206 };
const OV = haushalt.overview;
const R27 = OV.results[0];
/** Minus (or Plus) of a result in words, from its sign */
export const resultText = (c: number) => (c < 0 ? `Minus ${eur(-c)}` : `Plus ${eur(c)}`);
for (const r of OV.results) if (r.result >= 0) throw new Error(`${r.year}: kein Minus, die Installation zeigt Fehlbeträge`);
const shortName = (key: string | null, name: string) => LANDMARK_TITLE[key ?? ''] ?? name.replace(/\s*\(.*\)$/, '');
const LANDMARK_TITLE: Record<string, string> = Object.fromEntries(haushaltMarks.map((l) => [l.id, l.title]));
LANDMARK_TITLE.gesamtschule3 = 'Gesamtschule III';
LANDMARK_TITLE.feuerwehrKapellen = 'Feuerwache Kapellen';
LANDMARK_TITLE.ogsKapellen = 'Ganztag Grundschule Kapellen';

/**
 * Money colours of the budget site (haushalt-grevenbroich, src/pages/diagramme/diagramme.css): income green, expenses
 * orange, the Minus red; ink = the darker tone for text. Investments are no part of the expenses of the year (they
 * are in the financial plan), so they get a lighter orange of their own and their own sign (palette checked with the
 * dataviz validator: passes, the light orange only with direct labels, which every column has).
 */
/** the site of the budget project: charts, checks, small print */
export const BUDGET_SITE: Src = { label: 'Den ganzen Haushalt ansehen', url: 'https://manuel.kiessling.net/haushalt-grevenbroich-2027/' };
export const MONEY = { in: '#0a8a73', inInk: '#087a66', out: '#cc6d00', outInk: '#a85600', gap: '#c8102e', gapInk: '#c8102e', invest: '#e8a33d', investInk: '#a85600' } as const;

export type InstColumn = { look: 'in' | 'out' | 'minus' | 'invest'; value: number; base?: number; name: string; text: string };
export type InstGroup = { title: string; scale: string; /** cents per metre of height */ perMetre: number; slots: InstColumn[][] };
export const INVEST_TOP = 4;
/** what the installation shows; all from the snapshot of the budget project */
export const INSTALLATION: { title: string; note: string; groups: InstGroup[] } = {
  title: `Haushalt ${R27.year} im Überblick`,
  note: 'Entwurf der Verwaltung, vom Rat noch nicht beschlossen',
  groups: [
    {
      title: `Einnahmen und Ausgaben ${R27.year}`,
      scale: '1 m Höhe = 2 Mio. €',
      perMetre: 2e8,
      slots: [
        [
          { look: 'in', value: R27.income, name: 'Einnahmen', text: eur(R27.income) },
          { look: 'minus', value: -R27.result, base: R27.income, name: 'Minus', text: eur(-R27.result) },
        ],
        [{ look: 'out', value: R27.expenses, name: 'Ausgaben', text: eur(R27.expenses) }],
      ],
    },
    {
      title: `Minus je Jahr, ${OV.results[0].year} bis ${OV.results[OV.results.length - 1].year}`,
      scale: '1 m Höhe = 200.000 €',
      perMetre: 2e7,
      slots: OV.results.map((r) => [{ look: 'minus', value: -r.result, name: String(r.year), text: resultText(r.result) }]),
    },
    {
      title: `Größte Investitionen ${OV.investments.year}`,
      scale: `1 m Höhe = 200.000 € · alle ${OV.investments.count} zusammen: ${eur(OV.investments.total)}`,
      perMetre: 2e7,
      slots: OV.investments.top.slice(0, INVEST_TOP).map((m) => [{ look: 'invest', value: m.out, name: shortName(m.key, m.name), text: eur(m.out) }]),
    },
  ],
};
const resultFlags = [...new Map(OV.results.flatMap((r) => r.flags).map((f) => [f.id, f])).values()];
addBudget({
  id: 'ueberblick',
  title: INSTALLATION.title,
  short: `${R27.year}: Einnahmen ${eur(R27.income)}, Ausgaben ${eur(R27.expenses)}`,
  figure: `${resultText(R27.result)} (${R27.year})`,
  lines: [
    `Für ${R27.year} plant die Stadt Einnahmen von ${eur(R27.income)} und Ausgaben von ${eur(R27.expenses)}. Es fehlen ${eur(-R27.result)} (Minus).`,
    `Die Stadt darf einen pauschalen Abzug einplanen: Sie nimmt an, dass im Lauf des Jahres nicht alles ausgegeben wird (globaler Minderaufwand). Danach bleibt ${OV.results.map((r) => `${r.year} ${r.resultAfter < 0 ? 'ein Minus' : 'ein Plus'} von ${eur(Math.abs(r.resultAfter))}`).join(', ')}. Die Säulen zeigen die Zahlen vor diesem Abzug.`,
    `Für Investitionen (Bauten, Grundstücke, Ausstattung) sind ${OV.investments.year} ${eur(OV.investments.total)} eingeplant, verteilt auf ${OV.investments.count} Vorhaben.`,
    'Die Säulen auf dem Acker sind ein Modell für die Zahlen; dort steht nichts.',
  ],
  detail: resultFlags.map(flagText),
  place: 'Frei gewählter Platz für die Zahlen der ganzen Stadt: ein großer Acker am nördlichen Stadtrand bei Elsen, geradeaus vom Start aus. Auf der Fläche stehen laut OpenStreetMap keine Gebäude, Straßen oder Wege.',
  ...OVERVIEW_AT,
  chart: {
    bars: [
      { label: 'Einnahmen', value: R27.income, text: eur(R27.income), color: MONEY.in, on: { value: -R27.result, color: MONEY.gap } },
      { label: 'Ausgaben', value: R27.expenses, text: eur(R27.expenses), color: MONEY.out },
    ],
    scale: 1 / INSTALLATION.groups[0].perMetre,
    unit: 'ct',
    caption: `Einnahmen (grün) und Ausgaben (orange) ${R27.year} laut Ergebnisplan; rot: das Minus von ${eur(-R27.result)}`,
  },
  more: [
    {
      bars: OV.results.map((r) => ({ label: String(r.year), value: -r.result, text: resultText(r.result), color: MONEY.gap })),
      scale: 1 / INSTALLATION.groups[1].perMetre,
      unit: 'ct',
      caption: `Minus je Jahr vor dem pauschalen Abzug (${OV.results.map((r) => `${r.year} ${r.status === 'entwurf' ? 'Entwurf' : 'Planung'}`).join(', ')})`,
    },
    {
      bars: OV.investments.top.slice(0, INVEST_TOP).map((m) => ({ label: shortName(m.key, m.name), value: m.out, text: eur(m.out), color: MONEY.invest })),
      scale: 1 / INSTALLATION.groups[2].perMetre,
      unit: 'ct',
      horizontal: true,
      caption: `Die ${INVEST_TOP} größten von ${OV.investments.count} Investitionen ${OV.investments.year}, zusammen sind es ${eur(OV.investments.total)}`,
    },
  ],
  link: BUDGET_SITE,
  sources: [
    ...[...new Set([R27.ref.page, OV.investments.ref.page, ...OV.investments.top.slice(0, INVEST_TOP).map((m) => m.ref.page)])].map(draftSrc),
    { label: 'Haushalt 2027 im Überblick: Diagramme, Prüfprotokoll und Erläuterungen zum Entwurf', url: BUDGET_SITE.url },
    OSM_SRC,
  ],
});

// ------------------------------------------------------------------ people

export const STAND = '31.12.2025';
const total = (nr: number) => bezirke.filter((b) => b.kennnummer != null && Math.floor(b.kennnummer / 100) === nr).reduce((a, b) => a + b.gesamt, 0);
/** metres of column per inhabitant */
export const PEOPLE_SCALE = 0.012;
export const STADTTEIL_MARKS: Landmark[] = stadtteile
  .map((s) => {
    const nr = Number(s.stadtteil_nr);
    const ring = (s.geometry.coordinates[0] as number[][]).map(([lon, lat]) => project(lat, lon));
    const [x, z]: XZ = ringCentroid(ring);
    const { lat, lon } = unproject(x, z);
    const n = total(nr);
    return {
      id: `stadtteil-${nr}`,
      category: 'menschen' as const,
      title: s.stadtteil,
      short: `${int(n)} Einwohner`,
      figure: `${int(n)} Einwohner`,
      lines: [`Am ${STAND} lebten im Stadtteil ${s.stadtteil} ${int(n)} Menschen mit Hauptwohnsitz (Melderegister der Stadt).`],
      place: 'Mitte der Stadtteilfläche (Stadtteil-Grenzen der Stadt).',
      ...at(lat, lon),
      chart: { bars: [{ label: s.stadtteil, value: n, text: int(n) }], scale: PEOPLE_SCALE, unit: 'Menschen', caption: `Einwohner ${s.stadtteil}, ${STAND}` },
      sources: [portal('gv-bevoelkerungsdaten_31-12-2025'), portal('stadtteile_grevenbroich')],
    } satisfies Landmark;
  })
  .sort((a, b) => b.chart.bars[0].value - a.chart.bars[0].value);
// in the card each district stands beside the others
for (const l of STADTTEIL_MARKS)
  l.card = {
    bars: STADTTEIL_MARKS.map((o) => o.chart!.bars[0]),
    scale: PEOPLE_SCALE,
    unit: 'Menschen',
    caption: `Einwohner je Stadtteil, ${STAND}`,
    highlight: l.title,
  };

export const BIRTHS = geburten.map((g) => ({ year: Number(g.jahr), n: g.anzahl_geburten })).sort((a, b) => a.year - b.year);
/** the maternity ward closed at the beginning of February 2021 (source in the sign); the years before are full years */
export const WARD_CLOSED = 2021;
const before = BIRTHS.filter((b) => b.year < WARD_CLOSED);
export const BIRTHS_RANGE = { from: before[0].year, to: before[before.length - 1].year, min: Math.min(...before.map((b) => b.n)), max: Math.max(...before.map((b) => b.n)) };
const lastBirth = BIRTHS[BIRTHS.length - 1];
/** metres of column per birth */
export const BIRTH_SCALE = 0.35;
const births: Landmark = {
  id: 'geburten',
  category: 'menschen',
  title: 'Elisabethkrankenhaus',
  short: `bis ${BIRTHS_RANGE.to}: ${int(BIRTHS_RANGE.min)} bis ${int(BIRTHS_RANGE.max)} Geburten im Jahr`,
  figure: `${BIRTHS.find((b) => b.n === BIRTHS_RANGE.max)!.year}: ${int(BIRTHS_RANGE.max)}, ${lastBirth.year}: ${int(lastBirth.n)} Geburten`,
  lines: [
    `Von ${BIRTHS_RANGE.from} bis ${BIRTHS_RANGE.to} kamen im Stadtgebiet jedes Jahr ${int(BIRTHS_RANGE.min)} bis ${int(BIRTHS_RANGE.max)} Kinder zur Welt. Damals hatte das Krankenhaus noch eine Geburtsstation.`,
    `Anfang Februar ${WARD_CLOSED} wurde sie geschlossen. Seitdem beurkundet das Standesamt nur noch wenige Geburten im Stadtgebiet (${lastBirth.year}: ${int(lastBirth.n)}).`,
    'Im Jahr 2025 wurde das Krankenhaus geschlossen, auch die Notaufnahme.',
  ],
  place: `Krankenhausgelände in OpenStreetMap (${places.krankenhaus.osm.join(', ')}).`,
  ...at(places.krankenhaus.lat, places.krankenhaus.lon),
  chart: { bars: BIRTHS.map((b) => ({ label: String(b.year), value: b.n, text: int(b.n) })), scale: BIRTH_SCALE, unit: 'Geburten', caption: 'Geburten im Stadtgebiet je Jahr (Standesamt)' },
  sources: [
    portal('grevenbroich-geburten'),
    { label: 'Schließung der Geburtsstation: StattBlatt Grevenbroich, März 2021', url: 'https://e-pflicht.ub.uni-duesseldorf.de/download/pdf/339513' },
    { label: 'Schließung des Krankenhauses: Hinweis in der Beschreibung des Datensatzes „Grevenbroich: Sterbefälle“', url: sources['grevenbroich-sterbefaelle'].url },
    OSM_SRC,
  ],
};

// ------------------------------------------------------------------ bike counter

/** average bicycles per counted day (days with 0 are outages of the counter and left out), complete years only */
export const BIKE_YEARS = (() => {
  const by = new Map<number, { sum: number; days: number; zero: number }>();
  for (const r of rad) {
    const y = Number(r.tag.slice(0, 4));
    const e = by.get(y) ?? { sum: 0, days: 0, zero: 0 };
    if (r.anzahl > 0) {
      e.sum += r.anzahl;
      e.days++;
    } else e.zero++;
    by.set(y, e);
  }
  return [...by.entries()]
    .filter(([, e]) => e.days >= 300)
    .map(([year, e]) => ({ year, perDay: Math.round(e.sum / e.days), days: e.days }))
    .sort((a, b) => a.year - b.year);
})();
export const BIKE_COUNTER = { lat: 51.098904, lon: 6.60465 };
export const BIKE_SCALE = 0.4;
const bike: Landmark = {
  id: 'rad',
  category: 'verkehr',
  title: 'Radzählstelle Erft-Radweg',
  short: `${BIKE_YEARS[BIKE_YEARS.length - 1].year}: ${int(BIKE_YEARS[BIKE_YEARS.length - 1].perDay)} Räder am Tag`,
  figure: `${int(BIKE_YEARS[BIKE_YEARS.length - 1].perDay)} Räder am Tag`,
  lines: [
    'Schleifen im Radweg zählen jedes Fahrrad, das hier vorbeifährt.',
    `Im Schnitt pro Zähltag: ${BIKE_YEARS.map((b) => `${b.year}: ${int(b.perDay)}`).join(', ')}.`,
    'Tage, an denen die Zählstelle ausgefallen war (0 Räder), sind nicht mitgerechnet; gezeigt werden nur Jahre mit mindestens 300 Zähltagen.',
  ],
  place: 'Koordinaten der Zählstelle aus dem Datensatz des Rhein-Kreises Neuss.',
  ...at(BIKE_COUNTER.lat, BIKE_COUNTER.lon),
  chart: { bars: BIKE_YEARS.map((b) => ({ label: String(b.year), value: b.perDay, text: int(b.perDay) })), scale: BIKE_SCALE, unit: 'Räder pro Tag', caption: 'Fahrräder pro Zähltag, Schnitt je Jahr' },
  sources: [portal('radzaehlstelle-grevenbroich-tage')],
};

// ------------------------------------------------------------------ Stolpersteine

type Stein = (typeof steine)[number];
const groups = new Map<string, Stein[]>();
for (const s of steine) {
  const k = `${s.strasse} ${s.nr}|${s.ortsteil}`;
  groups.set(k, [...(groups.get(k) ?? []), s]);
}
export const STOLPERSTEINE: Landmark[] = [...groups.values()].map((g, i) => ({
  id: `stolperstein-${i + 1}`,
  category: 'erinnerung' as const,
  title: g.length === 1 ? 'Stolperstein' : `${g.length} Stolpersteine`,
  short: `${g[0].strasse} ${g[0].nr}, ${g[0].ortsteil}`,
  figure: '',
  lines: [`${g[0].strasse} ${g[0].nr}, ${g[0].ortsteil}`],
  detail: g.map((s) => s.steinbeschriftung.replace(/\s*\n\s*/g, ' · ')),
  place: 'Koordinaten aus dem Datensatz der Stadt.',
  ...at(g.reduce((a, s) => a + s.geo_punkte.lat, 0) / g.length, g.reduce((a, s) => a + s.geo_punkte.lon, 0) / g.length),
  quiet: true,
  small: true,
  sources: [portal('grevenbroich-stolpersteine-gv-18012023')],
}));

export const LANDMARKS: Landmark[] = [...haushaltMarks, births, bike, ...STADTTEIL_MARKS, ...STOLPERSTEINE];
export const START = LANDMARKS.find((l) => l.id === 'ohneOrt')!;
