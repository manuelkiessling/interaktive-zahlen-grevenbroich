/**
 * Single figures from the smaller city files, each with what it counts. Only counts and simple ratios; no names of
 * private persons (the lodging list contains some, they are not used).
 */
import besuche from '../../data/raw/grevenbroich-stadtbuecherei-besuche.json';
import bestand from '../../data/raw/grevenbroich-stadtbuecherei-bestand-und-entleihungen.json';
import lade from '../../data/raw/grevenbroich-e-ladesaeulen.json';
import glas from '../../data/raw/grevenbroich-glascontainer-standorte.json';
import friedhoefe from '../../data/raw/grevenbroich-friedhoefe.json';
import juedisch from '../../data/raw/grevenbroich-juedische-friedhoefe.json';
import partner from '../../data/raw/grevenbroich-partnerstaedte.json';
import unterkuenfte from '../../data/raw/grevenbroich-unterkuenfte.json';
import heime from '../../data/raw/seniorenwohnheime.json';
import altentagesstaetten from '../../data/raw/grevenbroich-altentagesstaetten.json';
import baeder from '../../data/raw/schwimmbaeder.json';
import hallen from '../../data/raw/sporthallen.json';
import { STADTTEILE } from '../data';

const d1 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
/** 2,8 */
export const dec1 = (n: number) => d1.format(n);

// ---------------------------------------------------------------- library

export const LIBRARY = besuche
  .map((b) => {
    const s = bestand.find((x) => x.jahr === b.jahr)!;
    return { year: Number(b.jahr), visits: b.besuche, loans: s.entleihungen, stock: s.bestand };
  })
  .sort((a, b) => a.year - b.year);
export const LIB = LIBRARY[LIBRARY.length - 1];
export const LIB_PREV = LIBRARY.length > 1 ? LIBRARY[LIBRARY.length - 2] : null;

// ---------------------------------------------------------------- charging (Bundesnetzagentur)

export const CHARGERS = lade.map((l) => ({ points: l.anzahl_ladepunkte, fast: l.art_der_ladeeinrichung === 'Schnellladeeinrichtung', kw: l.nennleistung_ladeeinrichtung_kw }));
export const CHARGE = {
  stations: CHARGERS.length,
  points: CHARGERS.reduce((s, c) => s + c.points, 0),
  fastStations: CHARGERS.filter((c) => c.fast).length,
  fastPoints: CHARGERS.filter((c) => c.fast).reduce((s, c) => s + c.points, 0),
};

// ---------------------------------------------------------------- glass containers

export const GLASS = {
  sites: glas.length,
  places: new Set(glas.map((g) => g.stadtteil)).size,
  /** "Kirmesplatz", "Parkplatz am Kirmesplatz", "Zufahrt Kirmesplatz" … */
  fair: glas.filter((g) => /kirmesplatz/i.test(g.standort ?? '')).length,
  cemetery: glas.filter((g) => /friedhof/i.test(g.standort ?? '')).length,
};

// ---------------------------------------------------------------- cemeteries

export const CEMETERIES = {
  all: friedhoefe.length,
  inUse: friedhoefe.filter((f) => f.in_nutzung === 'ja').length,
  closed: friedhoefe.filter((f) => f.in_nutzung === 'nein').length,
  jewish: juedisch.map((j) => j.ortsteil).sort((a, b) => a.localeCompare(b, 'de')),
};

// ---------------------------------------------------------------- partner towns

/** a reference point for "Grevenbroich": the mean of the outline points of the Stadtteil Grevenbroich (town centre) */
export const CENTRE = (() => {
  const ring = STADTTEILE.find((s) => s.nr === 1)!.geometry.coordinates[0];
  const pts = ring.slice(0, -1);
  return { lon: pts.reduce((s, p) => s + p[0], 0) / pts.length, lat: pts.reduce((s, p) => s + p[1], 0) / pts.length };
})();
export const km = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
};
export const PARTNERS = partner
  .map((p) => ({ town: p.stadt, country: p.land, km: km(CENTRE, p.geokoordinaten) }))
  .sort((a, b) => a.km - b.km);
/** distances rounded to 10 km: the reference point is only the middle of the town */
export const round10 = (n: number) => Math.round(n / 10) * 10;

// ---------------------------------------------------------------- lodging

export const LODGING = {
  all: unterkuenfte.length,
  inTown: unterkuenfte.filter((u) => u.ort === 'Grevenbroich').length,
  hotels: unterkuenfte.filter((u) => u.art === 'Hotel').length,
  neighbours: [...new Set(unterkuenfte.filter((u) => u.ort !== 'Grevenbroich').map((u) => u.ort))].sort((a, b) => a.localeCompare(b, 'de')),
};

// ---------------------------------------------------------------- older people

const centre = heime.filter((h) => h.stadtteil === 'Stadtmitte');
export const SENIORS = {
  homes: heime.length,
  places: heime.reduce((s, h) => s + (h.platze ?? 0), 0),
  withoutPlaces: heime.filter((h) => h.platze == null).length,
  centreHomes: centre.length,
  centrePlaces: centre.reduce((s, h) => s + (h.platze ?? 0), 0),
  dayCentres: altentagesstaetten.length,
};

// ---------------------------------------------------------------- sport under a roof

export const SPORT = {
  halls: hallen.length,
  triple: hallen.filter((h) => h.art === 'Dreifachhalle').length,
  cityHalls: hallen.filter((h) => h.zustandigkeit.startsWith('Städtisch')).length,
  pools: baeder.length,
  publicPools: baeder.filter((b) => b.nutzung === 'Öffentlich').map((b) => ({ kind: b.art_des_bades, where: b.stadtteil })),
  schoolPools: baeder.filter((b) => b.nutzung !== 'Öffentlich').length,
};
