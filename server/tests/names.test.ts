import { describe, expect, it } from 'vitest';
import { ADJECTIVES, NOUNS, PLACES, composeName, inflect, isNameChoice, randomChoice } from '../src/names.ts';

/**
 * Parts that must not appear in any name, also when the words are run together ("…es Turm…" → "sturm"):
 * symbols, codes and words of National Socialism and the far right, war and weapons, insults, sex and the body,
 * spelled numbers of the known codes. Checked in lower case, with and without umlauts spelled out.
 */
const BLOCKED = [
  'reich', 'sturm', 'führ', 'fuehr', 'fuhrer', 'hitler', 'adolf', 'nazi', 'nsdap', 'npd', 'heil', 'sieg', 'wolf', 'wolfs',
  'rune', 'odal', 'swastik', 'haken', 'sonnenrad', 'schwarzesonne', 'thule', 'walhall', 'walküre', 'odin', 'wotan', 'germane',
  'germanen', 'arier', 'arisch', 'volk', 'rasse', 'blut', 'ehre', 'treue', 'boden', 'heimat', 'vaterland', 'deutsch',
  'braun', 'schwarz', 'weiss', 'weiß', 'glatze', 'skin', 'hammer', 'kreuz', 'ritter', 'eisern', 'stahl', 'helm', 'gau',
  'krieg', 'kampf', 'kämpf', 'waffe', 'panzer', 'soldat', 'armee', 'front', 'bomb', 'granat', 'gewehr', 'kanone', 'schwert',
  'dolch', 'jäger', 'jaeger', 'tod', 'toten', 'totenkopf', 'mord', 'gas', 'ofen', 'lager', 'jude', 'juden', 'zion', 'neger',
  'nigg', 'zigeun', 'kanak', 'schwul', 'spast', 'behindert', 'krüppel', 'idiot', 'dumm', 'depp', 'trottel', 'blöd', 'doof',
  'hure', 'fick', 'arsch', 'sex', 'porno', 'nackt', 'penis', 'titt', 'kotz', 'scheiß', 'scheiss', 'kack', 'piss', 'pfaff',
  'achtacht', 'achtzehn', 'vierzehn', 'dreiundachtzig', 'hundert', 'tausend', 'duce', 'sturmvogel', 'kommando', 'elite',
];
/** initials that read as abbreviations of Nazi organisations or the like */
const INITIALS = ['SS', 'SA', 'SD', 'HJ', 'HH', 'NS', 'KZ', 'AH', 'NSU', 'KKK', 'BDM'];

const variants = (s: string) => {
  const low = s.toLowerCase().replace(/[\s-]/g, '');
  return [low, low.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss'), low.replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 's')];
};
const all = () => {
  const out: string[] = [];
  for (let a = 0; a < ADJECTIVES.length; a++) for (let p = -1; p < PLACES.length; p++) for (let n = 0; n < NOUNS.length; n++) out.push(composeName([a, p, n])!);
  return out;
};

describe('Namen aus dem Baukasten', () => {
  it('Listen: etwa 30 Adjektive, 9 Stadtteile, 40 Nomen, ohne Doppelte, ohne Ziffern und Sonderzeichen', () => {
    expect(ADJECTIVES.length).toBe(30);
    expect(PLACES.length).toBe(9);
    expect(NOUNS.length).toBe(40);
    for (const list of [ADJECTIVES, PLACES, NOUNS.map((n) => n.word)]) {
      expect(new Set(list).size).toBe(list.length);
      for (const w of list) expect(w).toMatch(/^[A-Za-zÄÖÜäöüß-]+$/);
    }
  });

  it('Endungen nach Genus', () => {
    expect(composeName([0, -1, NOUNS.findIndex((n) => n.word === 'Erft-Möwe')])).toBe('Flinke Erft-Möwe');
    expect(composeName([1, 0, NOUNS.findIndex((n) => n.word === 'Kranich')])).toBe('Ruhiger Kapellener Kranich');
    expect(composeName([2, -1, NOUNS.findIndex((n) => n.word === 'Windrad')])).toBe('Munteres Windrad');
    expect(inflect('leise', 'm')).toBe('Leiser');
    expect(inflect('leise', 'f')).toBe('Leise');
    expect(inflect('leise', 'n')).toBe('Leises');
  });

  it('keine Kombination enthält ein gesperrtes Wort, auch nicht zusammengezogen', () => {
    const names = all();
    expect(names.length).toBe(30 * 10 * 40);
    const hits = names.filter((name) => variants(name).some((v) => BLOCKED.some((b) => v.includes(b))));
    expect(hits).toEqual([]);
  });

  it('keine Kombination hat heikle Anfangsbuchstaben (SS, NS, HJ …)', () => {
    const hits = all().filter((name) => {
      const ini = name.split(/[\s-]/).map((w) => w[0].toUpperCase()).join('');
      return INITIALS.some((i) => ini.includes(i));
    });
    expect(hits).toEqual([]);
  });

  it('nur drei ganze Zahlen in den Listen ergeben einen Namen', () => {
    for (const bad of [null, 'Flinke Möwe', {}, [0, 0], [0, 0, 0, 0], [30, 0, 0], [0, 9, 0], [0, -2, 0], [0, 0, 40], [0.5, 0, 0], ['0', 0, 0], [-1, 0, 0], [0, 0, NaN]])
      expect(composeName(bad)).toBeNull();
    expect(isNameChoice([29, -1, 39])).toBe(true);
  });

  it('Würfeln ergibt immer einen gültigen Namen', () => {
    for (let i = 0; i < 500; i++) expect(composeName(randomChoice())).not.toBeNull();
    expect(composeName(randomChoice(() => 0.999999))).not.toBeNull();
  });
});
