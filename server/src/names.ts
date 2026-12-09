/**
 * Names of the people flying along: no free text. A name is put together from three curated lists, e.g.
 * "Flinke Erft-Möwe" or "Ruhiger Kapellener Kranich": adjective, optionally the adjective of one of the nine
 * districts, and a bird or something else that flies. The browser sends only the three list numbers; the server
 * checks them and builds the name itself (server.ts). The same file is used by the browser for the preview.
 *
 * The lists are chosen so that no combination can be a problem: no numbers, nothing military, political or
 * derogatory, no word that hints at codes of the far right. tests/names.test.ts checks every combination, also
 * with the parts run together, against a block list, and the initials (no "SS", "NS", "HJ" and the like): so no
 * adjective starts with S, H, N, K or A and no noun with S, H, Z or J.
 *
 * No dependencies, no TypeScript-only syntax: runs as it is in Node (type stripping) and in the browser.
 */

export type Genus = 'm' | 'f' | 'n';

/** stems; the ending follows the noun (strong declension, nominative: -er, -e, -es) */
export const ADJECTIVES: readonly string[] = [
  'flink', 'ruhig', 'munter', 'gewitzt', 'froh', 'fröhlich', 'wach', 'gemütlich', 'geduldig', 'freundlich',
  'luftig', 'verträumt', 'pfiffig', 'emsig', 'zügig', 'gelassen', 'wendig', 'umsichtig', 'lustig', 'fleißig',
  'behutsam', 'lässig', 'quirlig', 'gesellig', 'entspannt', 'vergnügt', 'beschwingt', 'findig', 'flott', 'lebhaft',
];

/** the nine districts (Stadtteile of the open data), as adjectives; these do not change their ending */
export const PLACES: readonly string[] = [
  'Kapellener', 'Wevelinghovener', 'Hemmerdener', 'Gustorfer', 'Neuenhausener', 'Frimmersdorfer', 'Neukirchener', 'Elsener', 'Grevenbroicher',
];

/** birds and other things that fly, with their grammatical gender */
export const NOUNS: readonly { word: string; genus: Genus }[] = [
  { word: 'Kranich', genus: 'm' },
  { word: 'Fischreiher', genus: 'm' },
  { word: 'Erft-Reiher', genus: 'm' },
  { word: 'Eisvogel', genus: 'm' },
  { word: 'Kiebitz', genus: 'm' },
  { word: 'Bussard', genus: 'm' },
  { word: 'Milan', genus: 'm' },
  { word: 'Uhu', genus: 'm' },
  { word: 'Kuckuck', genus: 'm' },
  { word: 'Pirol', genus: 'm' },
  { word: 'Kormoran', genus: 'm' },
  { word: 'Mauersegler', genus: 'm' },
  { word: 'Wiedehopf', genus: 'm' },
  { word: 'Buntspecht', genus: 'm' },
  { word: 'Distelfink', genus: 'm' },
  { word: 'Marienkäfer', genus: 'm' },
  { word: 'Papierflieger', genus: 'm' },
  { word: 'Ballon', genus: 'm' },
  { word: 'Möwe', genus: 'f' },
  { word: 'Erft-Möwe', genus: 'f' },
  { word: 'Feldlerche', genus: 'f' },
  { word: 'Amsel', genus: 'f' },
  { word: 'Drossel', genus: 'f' },
  { word: 'Kohlmeise', genus: 'f' },
  { word: 'Brieftaube', genus: 'f' },
  { word: 'Elster', genus: 'f' },
  { word: 'Erft-Ente', genus: 'f' },
  { word: 'Libelle', genus: 'f' },
  { word: 'Biene', genus: 'f' },
  { word: 'Fledermaus', genus: 'f' },
  { word: 'Pusteblume', genus: 'f' },
  { word: 'Bachstelze', genus: 'f' },
  { word: 'Nachtigall', genus: 'f' },
  { word: 'Uferschwalbe', genus: 'f' },
  { word: 'Rotkehlchen', genus: 'n' },
  { word: 'Glühwürmchen', genus: 'n' },
  { word: 'Luftschiff', genus: 'n' },
  { word: 'Teichhuhn', genus: 'n' },
  { word: 'Tagpfauenauge', genus: 'n' },
  { word: 'Windrad', genus: 'n' },
];

/** "flink" + f → "Flinke"; stems ending in e would take only r / – / s ("leise" → "Leiser", "Leise", "Leises"; none in the list now) */
export function inflect(stem: string, genus: Genus): string {
  const end = { m: 'er', f: 'e', n: 'es' }[genus];
  const w = stem.endsWith('e') ? stem + end.slice(1) : stem + end;
  return w[0].toUpperCase() + w.slice(1);
}

/** a choice: [adjective, district or -1 for none, noun] */
export type NameChoice = [number, number, number];

const index = (v: unknown, n: number, none = false) => Number.isInteger(v) && ((v as number) >= 0 || (none && v === -1)) && (v as number) < n;

/** true only for three whole numbers inside the lists (anything else is no name) */
export function isNameChoice(v: unknown): v is NameChoice {
  return Array.isArray(v) && v.length === 3 && index(v[0], ADJECTIVES.length) && index(v[1], PLACES.length, true) && index(v[2], NOUNS.length);
}

/** the name for a choice, or null */
export function composeName(v: unknown): string | null {
  if (!isNameChoice(v)) return null;
  const [a, p, n] = v;
  const noun = NOUNS[n];
  return [inflect(ADJECTIVES[a], noun.genus), p >= 0 ? PLACES[p] : null, noun.word].filter(Boolean).join(' ');
}

/** a random choice; a district in about every third name */
export function randomChoice(rand: () => number = Math.random): NameChoice {
  const pick = (n: number) => Math.min(n - 1, Math.floor(rand() * n));
  return [pick(ADJECTIVES.length), rand() < 0.35 ? pick(PLACES.length) : -1, pick(NOUNS.length)];
}
