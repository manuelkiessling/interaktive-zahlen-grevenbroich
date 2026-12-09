/**
 * Takes a snapshot of the investment measures "Grevenbroich von oben" shows from the sister project
 * haushalt-grevenbroich (read only): its src/generated/site.json holds every measure of the draft budget 2027 with
 * amounts per year (integer cents) and the page of the investment list they come from. Next to the amounts, the
 * snapshot keeps the sentences of the draft that say where a measure is built, checked word for word against the
 * extracted text of the PDF (data/raw/2027/Entwurf_Haushalt_2027.pages.txt there, one page per form feed).
 *
 *   npx tsx tools/flug/import-haushalt.ts [path/to/haushalt-grevenbroich]
 *
 * Writes data/flug/haushalt-massnahmen.json. The figures are a DRAFT of the administration; the council decides later.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.argv[2] ?? '../haushalt-grevenbroich';
const sitePath = join(ROOT, 'src/generated/site.json');
const siteText = readFileSync(sitePath, 'utf8');
type Ref = { doc: string; page: number };
type Measure = { produkt: string; name: string; out: Record<string, number>; in: Record<string, number>; ref: Ref; s: string; flags: string[] };
const site = JSON.parse(siteText) as {
  budgetYear: number;
  draft: boolean;
  sources: Record<string, { title: string; url: string; landingPage: string; publisher: string; retrieved: string }>;
  measures: Measure[];
  flags: Record<string, { id: string; type: string; title: string; explanation: string; sources: (Ref | { url: string })[] }>;
};

/** the measures the flight shows, by their exact name in the investment list */
export const MEASURES: Record<string, string> = {
  gesamtschule3: 'Erweiterung Gesamtschule III Wevelinghoven',
  lehrschwimmbecken: 'Lehrschwimmbecken Wevelinghoven (inkl. kl. Turnhalle - da ein Gebäude)',
  kkgWerkraeume: 'Neubau Werkräume Käthe Kollwitz Gesamtschule',
  kkgTurnhalle: 'Sanierung Turnhalle Gesamtschule Käthe-Kollwitz',
  erasmus: 'Neubau NW-Gebäude Erasmusgymnasium',
  gsSuedstadt: 'Grundschule Südstadt - Energetische Sanierung Gebäudehülle',
  alteFeuerwache: 'Flex-Reserve: Modernisierung Alte Feuerwache',
  turnhalleNeukirchen: 'Neubau Turnhalle Neukirchen (ehem. Schwimmbad)',
  rzAnkauf: 'Erwerb von Grundstücken und Gebäuden Umsetzung Hyperscaler',
  rzVerkauf: 'Verkauf von Grundstücken und Gebäuden Hyperscaler',
  kwd1: 'Kraftwerksdörfer 1 Kirchenplatz St.Martin',
  kwd2: 'Kraftwerksdörfer 2 Peter-Kauertz-Platz',
  ogsKapellen: 'OGATA GS Kapellen',
  ogsWevelinghoven: 'OGATA GS Wevelinghoven Gebrüder-Grimm- Schule',
  ogsGustorf: 'OGATA GS Gustorf Erftaue',
  ogsNeuenhausen: 'OGATA GS Neuenhausen Am Welchenberg',
  ogsElsen: 'OGATA GS Elsen Erich-Kästner-Schule',
  ogsNoithausen: 'OGATA GS Noithausen Arche Noah',
  ogsNeukirchen: 'OGATA GS Neukirchen Jakobusschule',
  // no place given in the draft: shown on one sign above the town hall
  feuerwehrKapellen: 'Neubau Feuerwehr Kapellen',
  fwNeukirchen: 'Fahrzeughalle FW Neukirchen',
  festplatz: 'Umbau neuer Festplatz ISEK II',
  mobil: 'Grevenbroich.Mobil (Schöner Ankommen)',
  baubetriebshof: 'Erweiterung Baubetriebshof',
  vereinsheim: 'Neuerrichtung Vereinsheim Sportanl. Wevelinghoven',
  verkaufGewerbe: 'Verkauf von Grundstücken Gewerbegebiet und Gebäuden',
  verkaufSonst: 'Verkauf von Grundstücken und Gebäuden',
};

/** sentences of the draft that say where something is built (whitespace is normalised before comparing) */
export const LOCATIONS: Record<string, string> = {
  gesamtschule3: 'Die Erweiterung Sekundarstufe I soll am Standort der heutigen Diedrich-Uhlhorn-Realschule beheimatet sein',
  lehrschwimmbecken: 'wird am Standort Wevelinghoven ergänzend ein Lehrschwimmbecken kernsaniert',
  turnhalleNeukirchen: 'Geplant ist ein Hallenneubau auf dem Gelände des ehemaligen Schwimmbads am Friedel-Netzer-Weg',
  erasmus: 'Es soll ein Neubau auf dem Gelände des Erasmusgymnasiums entstehen.',
  rechenzentrum: 'Veräußerung von Grundstücken im Zusammenhang mit der Umsetzung des Rechenzentrums „Am Gasthausbusch“ eingeplant sind (rd. 32,7 Mio. €).',
  rzAnkauf: 'Die Auszahlungen im Jahr 2028 sind zur vollständigen Abwicklung der Kaufpreise an die Landwirte aus der Umsetzung „Am Gasthausbusch“ veranschlagt.',
  kraftwerksdoerfer: 'Mit dem Antrag sollen die Fokusräume Kirchplatz „An St. Martin“ in Frimmersdorf und „Peter-Kauertz-Platz“ in Neurath weiterentwickelt werden.',
  feuerwehrKapellen: 'Für den Löschzug Kapellen soll ein neues Gerätehaus gebaut werden.',
};

const DOC = 'Entwurf_Haushalt_2027';
const pagesPath = join(ROOT, 'data/raw/2027', `${DOC}.pages.txt`);
const pages = readFileSync(pagesPath, 'utf8').split('\f');
const norm = (s: string) => s.replace(/-\n(?=[a-zäöüß])/g, '').replace(/-\n(?=[A-ZÄÖÜ])/g, '-').replace(/\s+/g, ' ').trim();
const normPages = pages.map(norm);

const measures = Object.entries(MEASURES).map(([key, name]) => {
  const hits = site.measures.filter((m) => m.name === name);
  if (hits.length !== 1) throw new Error(`${name}: ${hits.length} Treffer in site.json`);
  const m = hits[0];
  if (m.s !== 'entwurf') throw new Error(`${name}: Status ${m.s}, erwartet „entwurf“`);
  return { key, name: m.name, produkt: m.produkt, out: m.out, in: m.in, ref: m.ref, flags: m.flags.map((f) => ({ id: f, title: site.flags[f].title, explanation: site.flags[f].explanation })) };
});

const locations = Object.entries(LOCATIONS).map(([key, quote]) => {
  const q = norm(quote);
  const found = normPages.flatMap((p, i) => (p.includes(q) ? [i + 1] : []));
  if (found.length === 0) throw new Error(`Ortsangabe ${key} nicht wörtlich im Entwurf gefunden: ${quote}`);
  return { key, quote, ref: { doc: DOC, page: found[0] } };
});

const src = site.sources[DOC];
const out = {
  about:
    'Schnappschuss aus haushalt-grevenbroich/src/generated/site.json (tools/flug/import-haushalt.ts). Beträge in Cent je Jahr, wie dort. Entwurf der Verwaltung, vom Rat noch nicht beschlossen.',
  siteJsonSha256: createHash('sha256').update(siteText).digest('hex'),
  budgetYear: site.budgetYear,
  draft: site.draft,
  doc: { id: DOC, title: src.title, url: src.url, landingPage: src.landingPage, publisher: src.publisher, retrieved: src.retrieved },
  measures,
  locations,
};
writeFileSync('data/flug/haushalt-massnahmen.json', JSON.stringify(out, null, 2) + '\n');
console.log(`${measures.length} Maßnahmen, ${locations.length} Ortsangaben (Seiten ${locations.map((l) => l.ref.page).join(', ')})`);
