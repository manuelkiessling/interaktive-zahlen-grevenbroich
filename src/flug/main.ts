/**
 * "Grevenbroich von oben": a small flight over a 3D model of the town. Light beams mark places with numbers; small
 * marks at flight height name them, and a docked card shows the place ahead with a plain chart.
 * Everything is bundled; the only requests at run time are the tiles of the aerial photograph (images, luftbild.ts).
 */
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/instrument-sans';
import './flug.css';
import { Color, DirectionalLight, Fog, HemisphereLight, PerspectiveCamera, Raycaster, Scene, Vector2, Vector3, WebGLRenderer } from 'three';
import { CATEGORIES, LANDMARKS, DRAFT_NOTE, OSM_SRC, INSTALLATION, OVERVIEW_AT, START, type Category, type Landmark } from './landmarks';
import { createInstallation } from './installation';
import { createMultiplayer, type MpStatus, type Multiplayer } from './multiplayer';
import { ALONE_ART, TOGETHER_ART } from './start-art';
import { createTrafficView, type TrafficView } from './traffic';
import { ADJECTIVES, NOUNS, PLACES, composeName, inflect, randomChoice, type NameChoice } from '../../server/src/names.ts';
import { SERVER_URL } from '../../server/src/protocol.ts';
import { SPEEDS, START_ALT, angleDiff, headingTo, jumpTo, newFlight, setGear, setWheels, startLanding, startTakeoff, step, forward } from './flight';
import { RUNWAYS, chooseEnd, zoneAt } from './airfield';
import { createAirfields, makeFigure } from './airfield-view';
import { WALK_SPEEDS, buildingTest, jumpTo as jumpWalker, stepOut, walkStep, type Walker } from './walk';
import { blockDoubleTapZoom, createControls } from './controls';
import { makePlane } from './plane';
import { createMarks, ICON } from './marks';
import { pickFocus } from './focus';
import { chartSvg, sparkSvg } from './chart2d';
import { SKY, buildWorld, skyDome } from './world';
import { LUFTBILD, createLuftbild } from './luftbild';
import { decodeCity, fromBase64 } from './city-format';
import { project, type XZ } from './geo';
import stadtteile from '../generated/stadtteile.json';
import stats from './generated/city-stats.json';
import osmMeta from '../../data/flug/osm-meta.json';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');

// zoomed in anyway (a double tap in a browser that ignores touch-action): back to 100 %, as the flight cannot be
// zoomed out by pinching. A viewport with maximum-scale=1 for a moment makes mobile browsers drop their zoom.
blockDoubleTapZoom(document.getElementById('flug')!);
const viewportMeta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
let unzooming = false;
window.visualViewport?.addEventListener('resize', () => {
  const vv = window.visualViewport!;
  if (unzooming || !viewportMeta || vv.scale <= 1.01) return;
  unzooming = true;
  const base = viewportMeta.content;
  viewportMeta.content = `${base}, maximum-scale=1`;
  setTimeout(() => {
    viewportMeta.content = base;
    unzooming = false;
  }, 400);
});
const reduced = () => reducedQuery.matches;
const int = (n: number) => new Intl.NumberFormat('de-DE').format(n);
const km = (m: number) => (m < 950 ? `${Math.round(m / 10) * 10} m` : `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(m / 1000)} km`);

/** builds DOM without innerHTML for text that comes from data */
function h(tag: string, attrs: Record<string, string> | null, ...kids: (Node | string | null | false)[]) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) if (v !== '') e.setAttribute(k, v);
  for (const k of kids) if (k) e.append(k);
  return e;
}

// ------------------------------------------------------------------ panels

const panels = { list: $('panel-list'), help: $('panel-help'), start: $('panel-start') };
let lastFocus: HTMLElement | null = null;
function openPanel(p: HTMLElement) {
  for (const q of Object.values(panels)) if (q !== p) q.hidden = true;
  if (p.hidden) lastFocus = document.activeElement as HTMLElement;
  p.hidden = false;
  (p.querySelector('[data-focus]') as HTMLElement | null)?.focus() ?? (p.querySelector('h2') as HTMLElement | null)?.focus();
}
function closePanels() {
  const was = Object.values(panels).some((p) => !p.hidden);
  for (const p of Object.values(panels)) p.hidden = true;
  if (was) lastFocus?.focus?.();
}
let cardOpen = false;
const paused = () => cardOpen || Object.values(panels).some((p) => !p.hidden);
for (const p of Object.values(panels)) p.querySelector('.close')?.addEventListener('click', closePanels);

// ------------------------------------------------------------------ flying together (opt-in)

/** the server; in the dev server a local one (VITE_MP_URL, default ws://localhost:8787); the built page knows only
 *  the real address, which its Content-Security-Policy allows as the only connection */
const MP_URL: string = import.meta.env.DEV ? import.meta.env.VITE_MP_URL || 'ws://localhost:8787' : SERVER_URL;
let mp: Multiplayer | null = null;
/** the choice of the start screen, kept only in this variable (asked again at every start) */
let together: NameChoice | null = null;
const mpListeners: ((s: MpStatus) => void)[] = [];
function flyTogether(c: NameChoice | null) {
  together = c;
  if (mp) {
    if (c) mp.enable(c);
    else mp.disable();
  } else for (const f of mpListeners) f({ state: c ? 'connecting' : 'off', name: c && composeName(c), others: 0 });
}
function onMpStatus(s: MpStatus) {
  // the source of the real flights, named as its licence asks, as long as they are shown
  $('adsb-credit').hidden = s.state === 'off' || s.real == null;
  for (const f of mpListeners) f(s);
}

// ------------------------------------------------------------------ a real flight up close

const SVG_NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag: string, attrs: Record<string, string | number>) => {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
};
/** a small airliner seen from above, nose to the right (24 by 24) */
const PLANE_TOP = 'M21.5 12c0-.8-.7-1.3-1.5-1.3h-5.2L10.2 3H8.3l2.3 7.7H6.1L4.4 8.2H3l.9 3.8-.9 3.8h1.4l1.7-2.5h4.5L8.3 21h1.9l4.6-7.7H20c.8 0 1.5-.5 1.5-1.3z';

/**
 * The card of an airline flight, opened by tapping its call sign in the sky: airline and type, the route as a line
 * from start to destination with the aircraft on it, and height, speed and distance, kept up to date while open.
 */
function createFlightCard(traffic: TrafficView, own: () => [number, number, number]) {
  const card = $('flight-card');
  const body = $('flight-body');
  let id = -1;
  let timer = 0;
  const figs = { alt: h('b', null), speed: h('b', null), dist: h('b', null), climb: h('span', null) };
  const fig = (v: HTMLElement, label: string, extra?: HTMLElement) => h('div', { class: 'fl-fig' }, v, h('span', null, label, ...(extra ? [' ', extra] : [])));
  let plane: SVGGElement | null = null;
  let done: SVGLineElement | null = null;

  function build() {
    const d = traffic.get(id);
    if (!d) return close();
    const [airline, model, route] = d.info ?? ['', '', null];
    const who = [airline, model].filter(Boolean).join(' · ') || 'Linienflug';
    const kids: Node[] = [h('p', { class: 'fl-cs' }, d.label), h('p', { class: 'fl-who' }, who)];
    plane = done = null;
    if (route) {
      const [from, fromCode, to, toCode, share] = route;
      // the way as a line: done solid, still ahead dotted, the aircraft where it is
      const x = 8 + share * 184;
      const svg = svgEl('svg', { viewBox: '0 0 200 24', class: 'fl-line', 'aria-hidden': 'true' });
      svg.append(svgEl('line', { x1: 8, y1: 12, x2: 192, y2: 12, class: 'ahead' }));
      done = svgEl('line', { x1: 8, y1: 12, x2: x, y2: 12, class: 'done' }) as SVGLineElement;
      svg.append(done, svgEl('circle', { cx: 8, cy: 12, r: 3.5, class: 'end' }), svgEl('circle', { cx: 192, cy: 12, r: 3.5, class: 'end' }));
      plane = svgEl('g', { transform: `translate(${x - 11} 1) scale(0.92)` }) as SVGGElement;
      plane.append(svgEl('path', { d: PLANE_TOP, class: 'plane' }));
      svg.append(plane);
      const end = (code: string, place: string, cls: string) => h('span', { class: `fl-end ${cls}` }, h('b', null, code), h('small', null, place));
      kids.push(
        h('div', { class: 'fl-route', role: 'img', 'aria-label': `Von ${from} nach ${to}, etwa ${Math.round(share * 100)} Prozent des Weges geflogen` }, end(fromCode, from, 'from'), svg, end(toCode, to, 'to')),
      );
    } else kids.push(h('p', { class: 'fl-none' }, 'Strecke unbekannt'));
    kids.push(h('div', { class: 'fl-figs' }, fig(figs.alt, 'Höhe', figs.climb), fig(figs.speed, 'Tempo'), fig(figs.dist, 'von Ihnen')));
    if (route) kids.push(h('p', { class: 'fl-note' }, 'Strecke laut Flugplandaten, kann abweichen.'));
    body.replaceChildren(...kids);
    tick();
  }

  function tick() {
    const d = traffic.get(id);
    if (!d) return close();
    const [x, y, z] = d.at;
    const [ox, oy, oz] = own();
    const km = Math.hypot(x - ox, y - oy, z - oz) / 1000;
    figs.alt.textContent = y < 50 ? 'unter 50 m' : `${int(Math.round(y / 50) * 50)} m`;
    figs.climb.textContent = d.climb > 1 ? '↗ steigt' : d.climb < -1 ? '↘ sinkt' : '';
    figs.speed.textContent = `${int(Math.round((d.speed * 3.6) / 10) * 10)} km/h`;
    figs.dist.textContent = `${km < 10 ? km.toLocaleString('de-DE', { maximumFractionDigits: 1, minimumFractionDigits: 1 }) : int(Math.round(km))} km`;
  }

  function open(next: number) {
    const fresh = card.hidden || next !== id;
    id = next;
    traffic.pick(id);
    card.hidden = false;
    if (fresh) build();
    clearInterval(timer);
    // a new list (once a minute) may bring a route: built again now and then, the figures twice a second
    let n = 0;
    timer = window.setInterval(() => (++n % 20 === 0 ? build() : tick()), 500);
  }

  function close() {
    clearInterval(timer);
    id = -1;
    traffic.pick(-1);
    card.hidden = true;
    body.replaceChildren();
  }

  card.querySelector('.close')!.addEventListener('click', close);
  return { open, close, isOpen: () => !card.hidden };
}

/** the start screen: alone or together; for together the name from the lists (dice or choose) */
function buildStart() {
  const c = panels.start.querySelector('.content')!;
  let pick: NameChoice = randomChoice();
  const out = h('output', { class: 'mp-name', 'aria-live': 'polite' });
  const sel = (label: string, options: string[], none?: string) => {
    const s = h('select', null, ...(none ? [h('option', { value: '-1' }, none)] : []), ...options.map((o, i) => h('option', { value: String(i) }, o))) as HTMLSelectElement;
    return { s, row: h('label', null, label, s) };
  };
  // the adjective shown in the form of the chosen noun
  const adj = sel('Eigenschaft', ADJECTIVES.map((a) => inflect(a, 'f')));
  const place = sel('Stadtteil', [...PLACES], 'ohne');
  const noun = sel('Vogel oder Flieger', NOUNS.map((n) => n.word));
  const show = () => {
    const g = NOUNS[pick[2]].genus;
    adj.s.querySelectorAll('option').forEach((o, i) => (o.textContent = inflect(ADJECTIVES[i], g)));
    adj.s.value = String(pick[0]);
    place.s.value = String(pick[1]);
    noun.s.value = String(pick[2]);
    out.textContent = composeName(pick);
  };
  for (const [k, x] of [adj, place, noun].entries())
    x.s.addEventListener('change', () => {
      pick = [...pick] as NameChoice;
      pick[k] = Number(x.s.value);
      show();
    });
  // the two choices as cards: a small picture, the name of the mode and what it means
  const card = (art: string, title: string, text: string, attrs: Record<string, string>) => {
    const pic = h('span', { class: 'art', 'aria-hidden': 'true' });
    pic.innerHTML = art;
    return h('button', { type: 'button', class: 'choice', ...attrs }, pic, h('span', { class: 'title' }, title), h('span', { class: 'text' }, text)) as HTMLButtonElement;
  };
  const alone = card(ALONE_ART, 'Alleine fliegen', 'Nur Ihr Flugzeug ist am Himmel. Die Seite baut dafür keine Verbindung auf.', { 'data-focus': '' });
  const withOthers = card(
    TOGETHER_ART,
    'Mit anderen fliegen',
    'Sie sehen, wer gerade auch über Grevenbroich fliegt, jeweils mit Namensschild, und die anderen sehen Sie. Dazu kommt der echte Flugverkehr über der Gegend.',
    { 'aria-expanded': 'false', 'aria-controls': 'start-together' },
  );
  const dice = h('button', { type: 'button', class: 'btn' }, 'Anderer Name') as HTMLButtonElement;
  const go = h('button', { type: 'button', class: 'btn primary' }, 'Losfliegen') as HTMLButtonElement;
  const step2 = h(
    'div',
    { id: 'start-together', class: 'together', hidden: '' },
    h('p', { class: 'small' }, 'Ihr Name am Himmel:'),
    h('div', { class: 'name-row' }, out, dice),
    h('p', { class: 'small' }, 'Die Namen setzt die Seite aus festen Wortlisten zusammen, eigene Eingaben gibt es nicht.'),
    h('details', null, h('summary', null, 'Selbst zusammenstellen'), h('div', { class: 'pick' }, adj.row, place.row, noun.row)),
    h('p', { class: 'small' }, 'Übertragen werden nur dieser Name und Ihre Flugdaten (Ort, Höhe, Richtung, Tempo), an die gerade Mitfliegenden. Gespeichert wird nichts. ', h('a', { href: '../impressum/' }, 'Mehr zum Datenschutz')),
    h('div', { class: 'row' }, go),
  );
  c.replaceChildren(
    h(
      'div',
      null,
      h('h2', { id: 'start-title', tabindex: '-1' }, 'Grevenbroich von oben'),
      h('p', { class: 'lead' }, 'Ein Flug über die Stadt: Lichtstrahlen markieren Orte, zu denen es Zahlen gibt, jeweils mit Grafik, Erläuterung und Quellen.'),
      h('p', { class: 'ask' }, 'Wie möchten Sie fliegen?'),
      h('div', { class: 'choices' }, alone, withOthers),
      step2,
      h('p', { class: 'small later' }, 'Ändern können Sie das später jederzeit unter „?“. Die Seite merkt sich Ihre Wahl nicht.'),
    ),
  );
  const open2 = (on: boolean) => {
    step2.hidden = !on;
    withOthers.setAttribute('aria-expanded', String(on));
    withOthers.classList.toggle('on', on);
    if (on) {
      show();
      go.focus();
    }
  };
  alone.addEventListener('click', () => {
    open2(false);
    flyTogether(null);
    closePanels();
  });
  withOthers.addEventListener('click', () => open2(step2.hidden));
  dice.addEventListener('click', () => {
    pick = randomChoice();
    show();
  });
  go.addEventListener('click', () => {
    flyTogether(pick);
    closePanels();
  });
  // keep the keyboard inside the dialog while it is open
  panels.start.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const f = [...panels.start.querySelectorAll<HTMLElement>('button, select, summary, a[href]')].filter((x) => x.offsetParent !== null);
    const i = f.indexOf(document.activeElement as HTMLElement);
    if (e.shiftKey && i <= 0) (e.preventDefault(), f[f.length - 1].focus());
    else if (!e.shiftKey && i === f.length - 1) (e.preventDefault(), f[0].focus());
  });
  /** open the screen again from the help: straight at the name */
  return (together2: boolean) => {
    openPanel(panels.start);
    open2(together2);
  };
}
let openStart: (together: boolean) => void = () => {};

/** the full content of a place: for the opened card (without title, the card has it) and for the list */
function placeContent(l: Landmark, headingTag: string | null = 'h4', withFly = true) {
  const cat = CATEGORIES[l.category];
  const box = h('div', { class: 'place' });
  if (headingTag) {
    const icon = h('span', { class: 'icon', style: `color:${cat.color}` });
    icon.innerHTML = ICON[l.category];
    box.append(h(headingTag, null, icon, l.title));
  } else box.append(h('p', { class: 'kicker' }, cat.label));
  const ch = l.card ?? (l.chart && l.chart.bars.length > 1 ? l.chart : null);
  if (ch) box.append(h('figure', { class: 'fig' }, chartSvg(ch, cat.color), h('figcaption', null, ch.caption)));
  for (const line of l.lines) box.append(h('p', null, line));
  for (const m of l.more ?? []) box.append(h('figure', { class: 'fig' }, chartSvg(m, cat.color), h('figcaption', null, m.caption)));
  if (l.draft) box.append(h('p', { class: 'draft' }, DRAFT_NOTE));
  if (l.detail?.length) {
    const d = h('div', { class: l.quiet ? 'inscriptions' : 'notes' });
    for (const t of l.detail) d.append(h('p', null, t));
    // notes on contradictions and open questions: folded, they are long
    box.append(l.quiet ? d : h('details', { class: 'notes-box' }, h('summary', null, 'Hinweise zu diesen Zahlen'), d));
  }
  // the exact values, folded under the charts
  const tables = [...(l.chart && l.chart.bars.length > 1 ? [l.chart] : []), ...(l.more ?? [])].map((c) => {
    const unit = c.unit === 'ct' ? 'Betrag' : c.unit;
    const tb = h('tbody', null);
    for (const b of c.bars) tb.append(h('tr', null, h('th', { scope: 'row' }, b.label), h('td', null, b.text)));
    return h('table', { class: 'data' }, h('caption', null, c.caption), h('thead', null, h('tr', null, h('th', { scope: 'col' }, ''), h('th', { scope: 'col' }, unit))), tb);
  });
  if (tables.length) box.append(h('details', { class: 'notes-box' }, h('summary', null, tables.length > 1 ? 'Werte als Tabellen' : 'Werte als Tabelle'), ...tables));
  if (l.link) box.append(h('p', { class: 'more-link' }, h('a', { href: l.link.url, rel: 'noopener noreferrer' }, `${l.link.label} →`)));
  const src = h('ul', { class: 'sources' });
  for (const s of l.sources) src.append(h('li', null, h('a', { href: s.url }, s.label)));
  box.append(h('p', { class: 'where' }, h('strong', null, 'Ort: '), l.place), h('p', { class: 'src-h' }, 'Quellen'), src);
  if (withFly) {
    const b = h('button', { type: 'button', class: 'btn primary' }, 'Hinfliegen') as HTMLButtonElement;
    b.addEventListener('click', () => {
      flyTo(l);
      closePanels();
    });
    box.append(b);
  }
  return box;
}

/** the reader's choice for the aerial photograph (slider in the help), until the page is reloaded; nothing is stored */
let photoOpacity = 0.3;
let setPhotoOpacity: (o: number) => void = (o) => void (photoOpacity = o);

/** set by start(): opens the docked card with the details of a place */
let showDetail: (l: Landmark) => void = () => {};
// tapping a mark in the sky: course to that place, and it becomes the place of the docked card
let selectPlace: (l: Landmark) => void = () => {};

function buildList() {
  const c = panels.list.querySelector('.content')!;
  const wrap = h('div', null, h('h2', { id: 'list-title', tabindex: '-1' }, 'Orte und Zahlen'), h('p', { class: 'lead' }, 'Alles, was die Lichtstrahlen zeigen, steht auch hier. „Hinfliegen“ setzt das Flugzeug vor den Ort.'));
  const order: Category[] = ['haushalt', 'menschen', 'verkehr', 'erinnerung'];
  for (const cat of order) {
    const items = LANDMARKS.filter((l) => l.category === cat);
    const icon = h('span', { class: 'icon', style: `color:${CATEGORIES[cat].color}` });
    icon.innerHTML = ICON[cat];
    const sec = h('section', { class: 'group' }, h('h3', null, icon, CATEGORIES[cat].label));
    if (cat === 'haushalt') sec.append(h('p', { class: 'draft' }, DRAFT_NOTE));
    if (cat === 'erinnerung') {
      const steine = items.reduce((a, l) => a + (l.detail?.length ?? 0), 0);
      sec.append(h('p', null, `Stolpersteine erinnern an Menschen, die in der NS-Zeit verfolgt und ermordet wurden. In Grevenbroich liegen ${int(steine)} Steine an ${int(items.length)} Orten. Über ihnen steht ein ruhiges Licht.`));
    }
    for (const l of items) {
      const d = h('details', { class: 'item' }, h('summary', null, h('span', { class: 'st' }, l.title), h('span', { class: 'ss' }, l.short)));
      d.append(placeContent(l));
      sec.append(d);
    }
    wrap.append(sec);
  }
  c.replaceChildren(wrap);
}

function buildHelp(webgl: boolean) {
  const c = panels.help.querySelector('.content')!;
  const tiltBtn = h('button', { type: 'button', class: 'btn', id: 'tilt' }, 'Mit Neigen steuern') as HTMLButtonElement;
  const tiltOut = h('p', { class: 'small', 'aria-live': 'polite' });
  // the aerial photograph, from opaque to gone (then the flat colours, lines and all trees show); acts at once
  const pct = (o: number) => `${Math.round(o * 100)} %`;
  const range = h('input', { type: 'range', id: 'photo-opacity', min: '0', max: '100', step: '5', value: String(Math.round(photoOpacity * 100)) }) as HTMLInputElement;
  const rangeOut = h('output', { for: 'photo-opacity' }, pct(photoOpacity));
  const ctl = h('div', { class: 'photo-ctl' }, h('label', { for: 'photo-opacity' }, 'Luftbild ', rangeOut), range);
  const panel = panels.help;
  let peekTimer = 0;
  // on small screens the panel covers the view: while the slider moves, the panel steps aside except for the slider
  const peek = (on: boolean) => {
    clearTimeout(peekTimer);
    if (on) panel.classList.add('peek');
    else peekTimer = window.setTimeout(() => panel.classList.remove('peek'), 900);
  };
  range.addEventListener('input', () => {
    const o = Number(range.value) / 100;
    setPhotoOpacity(o);
    rangeOut.textContent = pct(o);
    range.setAttribute('aria-valuetext', `Luftbild ${pct(o)}`);
    peek(true);
    peek(false);
  });
  // flying together: state, and switching it on or off afterwards (the start screen asks only once)
  const mpText = h('p', null);
  const mpBtn = h('button', { type: 'button', class: 'btn' }) as HTMLButtonElement;
  const mpRefresh = (s: MpStatus) => {
    mpText.textContent =
      s.state === 'off'
        ? 'Sie fliegen gerade allein: Niemand sieht Ihr Flugzeug, und die Seite baut keine Verbindung dafür auf.'
        : `Sie fliegen mit anderen, als „${s.name}“. Die anderen Flugzeuge haben eigene Farben und ein Namensschild. Dazu kommt der echte Flugverkehr im Umkreis von etwa 28 km: Linienflüge mit ihrem Rufzeichen, Kleinflugzeuge und Hubschrauber ohne Namen, jeweils mit der Höhe über dem Boden. Ein Tipp auf ein Rufzeichen zeigt Fluggesellschaft, Flugzeugtyp und, wenn bekannt, die Strecke. Neue Positionen kommen etwa einmal pro Minute; dazwischen rechnet die Seite die Flüge weiter, deshalb weichen sie etwas von der Wirklichkeit ab.`;
    mpBtn.textContent = s.state === 'off' ? 'Mit anderen fliegen …' : 'Gemeinsames Fliegen beenden';
  };
  mpListeners.push(mpRefresh);
  mpRefresh({ state: 'off', name: null, others: 0 });
  mpBtn.addEventListener('click', () => (together ? flyTogether(null) : openStart(true)));
  range.addEventListener('pointerdown', () => peek(true));
  range.addEventListener('pointerup', () => peek(false));
  range.addEventListener('blur', () => peek(false));
  c.replaceChildren(
    h(
      'div',
      null,
      h('h2', { id: 'help-title', tabindex: '-1' }, 'So fliegen Sie'),
      h('p', null, 'Das Flugzeug fliegt von selbst geradeaus und kann nicht abstürzen. Über dem Boden und an hohen Gebäuden zieht es sanft hoch, am Kartenrand dreht es um.'),
      h('h3', null, 'Landen und zu Fuß gehen'),
      h(
        'p',
        null,
        `Mit ausgefahrenem Fahrwerk zeigt der Kompass zur ${RUNWAYS[0]?.name ?? 'Landebahn'} auf den Feldern östlich der Innenstadt, und orangefarbene Rahmen markieren den Anflug. Nur durch diese Rahmen darf das Flugzeug tiefer als sonst, bis hinunter auf die Bahn; daneben zieht es wie gewohnt hoch. Ein Tipp auf den Kompass fliegt den Anflug von selbst. Nach der Landung können Sie aussteigen und herumlaufen, ein Knopf bringt Sie von überall zurück ins Flugzeug. Die Landebahn gibt es nur in diesem Modell.`,
      ),
      ctl,
      h('h3', null, 'Am Handy'),
      h('p', null, 'Steuerknüppel unten links, wie im Flugzeug: zur Seite für Kurven, nach oben schieben senkt die Nase (das Flugzeug sinkt), nach unten ziehen hebt sie (es steigt). Unten rechts ändern Sie das Tempo.'),
      tiltBtn,
      tiltOut,
      h('h3', null, 'Mit Tastatur und Maus'),
      h(
        'ul',
        null,
        h('li', null, 'Pfeil links und rechts oder A und D: Kurven'),
        h('li', null, 'Pfeil hoch oder W: Nase runter, das Flugzeug sinkt; Pfeil runter oder S: Nase hoch, es steigt (wie beim Steuerknüppel im Flugzeug)'),
        h('li', null, 'Plus und Minus (oder E und Q): schneller, langsamer'),
        h('li', null, 'N: Kurs auf den nächsten Lichtstrahl (Steuern beendet den Kurs); mit ausgefahrenem Fahrwerk: Anflug auf die Landebahn'),
        h('li', null, 'G: Fahrwerk aus- und einfahren; nach der Landung F: aussteigen und wieder einsteigen, T: starten'),
        h('li', null, 'I: Zahlen und Quellen zum Ort in der Karte unten links, L: Liste aller Orte, Esc: schließen'),
        h('li', null, 'Maus: mit gedrückter Taste auf der Karte ziehen, genauso belegt wie der Steuerknüppel (nach oben: Nase runter)'),
      ),
      h('h3', null, 'Die Lichtstrahlen'),
      h(
        'ul',
        { class: 'legend' },
        ...(Object.keys(CATEGORIES) as Category[]).map((k) => {
          const i = h('span', { class: 'icon', style: `color:${CATEGORIES[k].color}` });
          i.innerHTML = ICON[k];
          const shape = { haushalt: 'eckiger Strahl, Raute', menschen: 'runder Strahl, Kugel', verkehr: 'sechseckiger Strahl, Ring', erinnerung: 'schmales, ruhiges Licht' }[k];
          return h('li', null, i, `${CATEGORIES[k].label}: ${shape}`);
        }),
      ),
      h('p', null, 'Je näher ein Ort ist, desto deutlicher wird seine Marke am Strahl. Den Ort, auf den Sie zufliegen, zeigt die Karte unten links, am Handy die Leiste über dem Steuerknüppel: Name und wichtigste Zahl. Antippen, Anklicken oder die Taste I öffnet Grafik, Erläuterung und Quellen; solange sie offen ist, hält der Flug an.'),
      h('h3', null, 'Gemeinsam fliegen'),
      mpText,
      mpBtn,
      h('p', { class: 'small' }, 'Dabei gehen nur der Name aus der Liste und Ihre Flugdaten an die gerade Mitfliegenden; gespeichert wird nichts. ', h('a', { href: '../impressum/' }, 'Mehr zum Datenschutz')),
      h('h3', null, 'Das Modell'),
      h(
        'p',
        null,
        `Gebäude, Straßen, Wasser, Wald und Felder stammen aus OpenStreetMap (Stand ${osmMeta.osmBase.slice(0, 10).split('-').reverse().join('.')}, ${int(stats.buildings)} Gebäude). Für die meisten Gebäude ist dort keine Höhe eingetragen (${int(stats.buildingsEstimatedHeight)} von ${int(stats.buildings)}); ihre Höhe ist nach Gebäudeart geschätzt. Das Gelände ist flach dargestellt. Die Karte ist vereinfacht.`,
      ),
      h('p', null, 'Der Boden zeigt Luftbilder des Landes Nordrhein-Westfalen (Digitale Orthophotos). Solange sie laden oder wenn keine Verbindung besteht, zeigt er die Flächen aus OpenStreetMap in einfachen Farben.'),
      h('p', null, h('a', { href: OSM_SRC.url }, '© OpenStreetMap-Mitwirkende, Open Database License (ODbL)')),
      h('p', null, h('a', { href: LUFTBILD.license }, 'Luftbild: Geobasis NRW (DOP), Datenlizenz Deutschland – Zero – Version 2.0')),
      h('p', null, 'Die Seite setzt keine Cookies und speichert nichts. Beim Fliegen lädt sie nur die Luftbild-Kacheln nach, als Bilder von manuel.kiessling.net. Nur wenn Sie mit anderen fliegen, tauscht sie außerdem Name und Flugdaten mit grevenbroich-flug.manuel.kiessling.net aus. Den echten Flugverkehr holt dieser Server bei adsb.lol, einer offenen Sammlung von ADS-B-Daten (Lizenz ODbL); Die Strecken der Linienflüge schlägt er in den Flugplandaten von Virtual Radar Server nach, ebenfalls bei adsb.lol. Ihr Browser verbindet sich dafür nicht mit adsb.lol.'),
      !webgl && h('p', { class: 'draft' }, 'Dieser Browser kann die 3D-Ansicht nicht zeigen. Die Liste „Orte“ enthält alle Zahlen.'),
      h('p', null, h('a', { href: '../' }, 'Zur Startseite „Grevenbroich in Zahlen“')),
      h('p', null, h('a', { href: '../impressum/' }, 'Impressum und Datenschutz')),
    ),
  );
  tiltBtn.addEventListener('click', async () => {
    if (!controls) return;
    if (controls.tilt.active()) {
      controls.tilt.disable();
      tiltBtn.textContent = 'Mit Neigen steuern';
      tiltOut.textContent = 'Neigen ist aus.';
      return;
    }
    const err = await controls.tilt.enable();
    tiltOut.textContent = err ?? 'Neigen ist an. Die Haltung beim Einschalten gilt als Geradeausflug. Zur Seite neigen: Kurve. Oberkante von sich weg kippen: Nase runter, zu sich hin: Nase hoch.';
    if (!err) tiltBtn.textContent = 'Neigen ausschalten';
  });
}

$('btn-list').addEventListener('click', () => openPanel(panels.list));
$('btn-help').addEventListener('click', () => openPanel(panels.help));

// ------------------------------------------------------------------ 3D

let controls: ReturnType<typeof createControls> | null = null;
const flight = newFlight(0, 900, 0);
/** metres between the start and the middle of the budget installation */
const START_OFF = 2200;
let flyTo = (l: Landmark) => {
  jumpTo(flight, l.x, l.z);
};

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

async function start() {
  buildList();
  const ok = webglAvailable();
  buildHelp(ok);
  // asked at every start, before the town is ready: alone or with others
  if (ok) {
    openStart = buildStart();
    openStart(false);
  }
  if (!ok) {
    $('loading').textContent = 'Dieser Browser kann die 3D-Ansicht nicht zeigen. Unter „Orte“ stehen alle Zahlen.';
    return;
  }
  const canvas = $<HTMLCanvasElement>('view');
  // stencil: the aerial-photo tiles use it so that each ground pixel is blended once (luftbild.ts)
  const renderer = new WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: 'high-performance' });
  const coarse = matchMedia('(pointer: coarse)').matches;
  let ratio = Math.min(devicePixelRatio, coarse ? 1.75 : 2);
  renderer.setPixelRatio(ratio);
  const scene = new Scene();
  scene.background = SKY.horizon.clone();
  const fog = new Fog(SKY.horizon.clone(), 1600, 8500);
  scene.fog = fog;
  const camera = new PerspectiveCamera(60, 1, 2, 30000);

  scene.add(new HemisphereLight(new Color('#eef5fb'), new Color('#b8ab8a'), 1.6));
  const sun = new DirectionalLight(new Color('#fff3df'), 1.9);
  sun.position.set(-0.55, 1, 0.35);
  scene.add(sun);
  const sky = skyDome();
  scene.add(sky);

  // the city: decoding and meshing take a moment, so the module is loaded on its own
  const { default: b64 } = await import('./generated/city');
  await new Promise((r) => setTimeout(r, 0));
  const city = decodeCity(fromBase64(b64));
  const outlines: XZ[][] = stadtteile.map((s) => (s.geometry.coordinates[0] as number[][]).map(([lon, lat]) => project(lat, lon)));
  const world = buildWorld(city, outlines);
  scene.add(world.group);
  // the aerial photograph on the ground, loaded tile by tile; until it is there (or without network) the flat colours
  const photo = createLuftbild({ coarse, anisotropy: Math.min(coarse ? 2 : 4, renderer.capabilities.getMaxAnisotropy()) });
  scene.add(photo.group);
  let photoOn = false;
  let treeAmount = 0;
  photo.setOpacity(photoOpacity);
  setPhotoOpacity = (o: number) => {
    photoOpacity = o;
    photo.setOpacity(o);
  };
  const b = world.bounds;
  const bounds = { cx: (b.minX + b.maxX) / 2, cz: (b.minZ + b.maxZ) / 2, radius: Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 2 + 1500 };

  const { plane, prop, wheels } = makePlane();
  scene.add(plane);
  // the landing strip, the frames of its approach, and the figure for walking about after a landing
  const airfields = createAirfields(scene, RUNWAYS);
  const figure = makeFigure();
  scene.add(figure);
  const blocked = buildingTest(city.buildings);
  let walker: Walker | null = null;

  const layer = $('signs');
  const marks = createMarks(LANDMARKS, scene, layer, (l) => selectPlace(l), reduced);
  // the budget at a glance, on a field at the edge of town; its signs need the page fonts on the canvas
  await Promise.all(['650 40px "Bricolage Grotesque Variable"', '500 40px "Instrument Sans Variable"'].map((f) => document.fonts.load(f).catch(() => null)));
  const inst = createInstallation(INSTALLATION, OVERVIEW_AT, { x: START.x, z: START.z }, Math.min(coarse ? 2 : 4, renderer.capabilities.getMaxAnisotropy()));
  scene.add(inst.group);
  // the others in the sky, when chosen (the choice may come before the town is ready)
  // with them the real air traffic, which the server fetches for the pages flying together (traffic.ts)
  const traffic = createTrafficView({ scene, layer, onPick: (id) => openFlight(id) });
  const flightCard = createFlightCard(traffic, () => [flight.x, flight.y, flight.z]);
  const openFlight = (id: number) => flightCard.open(id);
  const others = createMultiplayer({ scene, layer, url: MP_URL, onStatus: onMpStatus, reduced, traffic });
  mp = others;
  if (together) others.enable(together);
  const overview = LANDMARKS.find((l) => l.id === 'ueberblick')!;
  overview.focus = inst.view;
  /** how far in front of a place to stand to have its whole width in view (between min and max) */
  const viewDistance = (f: { half: number }, min: number, max: number) => {
    const half = Math.atan(Math.tan(((camera.fov / 2) * Math.PI) / 180) * camera.aspect);
    return Math.min(max, Math.max(min, (f.half * 1.1) / Math.tan(half)));
  };
  const heightAt = (x: number, z: number) => Math.max(world.heightAt(x, z), inst.heightAt(x, z));
  controls = createControls($('stick'), $('knob'), canvas);

  flyTo = (l: Landmark) => {
    leaveWalk();
    const f = l.focus;
    // in front of the middle, far enough off to have the whole width in view
    if (f) jumpTo(flight, f.x, f.z, viewDistance(f, 800, 1250), f.heading);
    else jumpTo(flight, l.x, l.z);
    snapCamera = true;
    if (cardOpen) setCardOpen(false);
    // the card and the compass belong to the place now, with the course set to it
    selectPlace(l);
  };

  // ---- HUD
  const speedOut = $('speed-out');
  const kmh = (v: number) => `${int(Math.round((v * 3.6) / (v < 3 ? 1 : 10)) * (v < 3 ? 1 : 10))} km/h`;
  // the chosen speed in the air, the real one on the ground, the pace on foot
  const showSpeed = () => {
    const t = walker ? `${['Gehen', 'Laufen', 'Rennen'][walker.pace]} · ${kmh(WALK_SPEEDS[walker.pace])}` : flight.mode === 'air' ? kmh(SPEEDS[flight.gear]) : flight.speed < 0.5 ? 'steht' : kmh(flight.speed);
    if (speedOut.textContent !== t) speedOut.textContent = t;
  };
  showSpeed();
  const changeSpeed = (by: number) => {
    if (walker) walker.pace = Math.max(0, Math.min(WALK_SPEEDS.length - 1, walker.pace + by));
    else if (flight.mode === 'air') setGear(flight, flight.gear + by);
    showSpeed();
  };
  $('slower').addEventListener('click', () => changeSpeed(-1));
  $('faster').addEventListener('click', () => changeSpeed(1));

  // ---- landing gear, getting out and back in, taking off
  const gearBtn = $<HTMLButtonElement>('gear');
  const outBtn = $<HTMLButtonElement>('get-out');
  const offBtn = $<HTMLButtonElement>('take-off');
  // gear down starts the guided approach at once: the plane turns towards the strip, so it is clear what comes next
  // (steering takes over, the gear stays down)
  const toggleWheels = () => {
    if (walker || flight.mode !== 'air') return;
    if (flight.wheels) setWheels(flight, false);
    else startLanding(flight);
    showSpeed();
  };
  const leaveWalk = () => {
    if (!walker) return;
    walker = null;
    figure.visible = false;
    camera.near = 2;
    camera.updateProjectionMatrix();
    snapCamera = true;
    showSpeed();
  };
  const getOut = () => {
    if (walker) return leaveWalk();
    if (flight.mode !== 'ground' || flight.speed > 0.5) return;
    walker = stepOut(flight);
    figure.visible = true;
    camera.near = 0.3;
    camera.updateProjectionMatrix();
    snapCamera = true;
    if (cardOpen) setCardOpen(false);
    showSpeed();
  };
  const takeOff = () => {
    if (walker || flight.mode !== 'ground' || flight.speed > 0.5) return;
    startTakeoff(flight);
    showSpeed();
  };
  gearBtn.addEventListener('click', toggleWheels);
  // on foot: a tap (or click) on the ground jumps there
  const ray = new Raycaster();
  const ndc = new Vector2();
  let down: { x: number; y: number; t: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY, t: performance.now() }));
  canvas.addEventListener('pointerup', (e) => {
    const d = down;
    down = null;
    if (!walker || !d || paused() || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10 || performance.now() - d.t > 600) return;
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const { origin, direction } = ray.ray;
    if (direction.y > -0.002) return;
    const t = -origin.y / direction.y;
    let x = origin.x + direction.x * t;
    let z = origin.z + direction.z * t;
    // far off near the horizon: at most 3 km at once
    const far = Math.hypot(x - walker.x, z - walker.z);
    if (far > 3000) (x = walker.x + ((x - walker.x) * 3000) / far), (z = walker.z + ((z - walker.z) * 3000) / far);
    if (jumpWalker(walker, x, z, blocked)) snapCamera = true;
  });
  outBtn.addEventListener('click', getOut);
  offBtn.addEventListener('click', takeOff);
  let uiState = '';
  /** which of the three buttons show, and what they say */
  const landUi = () => {
    const parked = flight.mode === 'ground' && flight.speed <= 0.5;
    const st = walker ? 'walk' : parked ? 'parked' : flight.mode !== 'air' ? 'busy' : flight.wheels ? 'down' : 'up';
    if (st === uiState) return;
    uiState = st;
    gearBtn.hidden = st !== 'up' && st !== 'down';
    gearBtn.setAttribute('aria-pressed', String(st === 'down'));
    gearBtn.firstChild!.textContent = st === 'down' ? 'Fahrwerk einfahren ' : 'Fahrwerk ausfahren ';
    outBtn.hidden = st !== 'walk' && st !== 'parked';
    outBtn.firstChild!.textContent = st === 'walk' ? 'Zurück ins Flugzeug ' : 'Aussteigen ';
    offBtn.hidden = st !== 'parked';
    document.body.classList.toggle('on-foot', st === 'walk');
  };

  const compass = $('compass');
  const ctext = compass.querySelector('.ctext')!;
  const arrow = compass.querySelector('.arrow') as HTMLElement;
  let next: Landmark | null = null;
  let course: Landmark | null = null;
  const setCourse = () => {
    if (walker) return;
    if (flight.wheels && flight.mode === 'air') {
      startLanding(flight);
      return;
    }
    if (!next) return;
    course = next;
    flight.target = { x: next.x, z: next.z };
    flight.assist = 'course';
  };
  compass.addEventListener('click', setCourse);
  selectPlace = (l: Landmark) => {
    course = next = l;
    flight.target = { x: (l.focus ?? l).x, z: (l.focus ?? l).z };
    flight.assist = 'course';
    if (l !== cardPlace) showCard(l);
  };
  compass.hidden = false;
  const hint = $('hint');
  let hintText = '';
  const say = (t: string) => {
    if (t !== hintText) hint.textContent = hintText = t;
  };

  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select') && e.key !== 'Escape') return;
    const k = e.key.toLowerCase();
    if (k === 'escape' && flightCard.isOpen()) return flightCard.close();
    if (k === 'escape') return cardOpen ? setCardOpen(false) : closePanels();
    if (k === 'i' && cardOpen) return setCardOpen(false);
    if (paused() && k !== 'l' && k !== 'h') return;
    if (k === 'l') openPanel(panels.list);
    else if (k === 'h' || k === '?') openPanel(panels.help);
    else if (k === 'n') setCourse();
    else if (k === 'i' && (cardPlace ?? nearestAny)) showDetail((cardPlace ?? nearestAny)!);
    else if (k === '+' || k === 'e' || k === '=') changeSpeed(1);
    else if (k === '-' || k === 'q') changeSpeed(-1);
    else if (k === 'g') toggleWheels();
    else if (k === 'f') getOut();
    else if (k === 't') takeOff();
  });

  // ---- loop
  let snapCamera = true;
  const camPos = new Vector3();
  const look = new Vector3();
  let w = 0;
  let hgt = 0;
  let reserveTop = 0;
  const resize = () => {
    reserveTop = Math.max($('compass').getBoundingClientRect().bottom, document.querySelector('.bar')!.getBoundingClientRect().bottom) + 4;
    w = innerWidth;
    hgt = innerHeight;
    renderer.setSize(w, hgt, false);
    camera.aspect = w / hgt;
    camera.fov = w < hgt ? 70 : camera.aspect > 1.9 ? 50 : 58;
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();

  let nearestAny: Landmark | null = null;

  // ---- docked card with the place nearby: the details leave the scene. Folded it shows name, core statement and a
  // tiny chart; opened (tap, click, key I) the chart, the explanation and the sources, and the flight pauses.
  const card = $('card');
  const cardBtn = card.querySelector('.card-main') as HTMLButtonElement;
  const cardBody = $('card-body');
  let cardPlace: Landmark | null = null;
  let cardTimer = 0;
  const fillCard = (l: Landmark) => {
    const cat = CATEGORIES[l.category];
    const icon = card.querySelector('.icon') as HTMLElement;
    icon.innerHTML = ICON[l.category];
    icon.style.color = cat.color;
    card.querySelector('.card-title')!.textContent = l.title;
    card.querySelector('.card-short')!.textContent = l.draft ? `${l.short} · Entwurf` : l.short;
    const ch = l.card ?? (l.chart && l.chart.bars.length > 1 ? l.chart : null);
    card.querySelector('.card-spark')!.replaceChildren(...(ch ? [sparkSvg(ch, cat.color)] : []));
    card.classList.toggle('quiet', !!l.quiet);
    card.querySelector('.more-t')!.textContent = l.quiet ? 'Namen und Quellen' : 'Zahlen und Quellen';
    // a page with more, right in the folded card (same tab: the flight ends there)
    const link = $('card-link') as HTMLAnchorElement;
    link.hidden = !l.link;
    if (l.link) {
      link.href = l.link.url;
      link.rel = 'noopener noreferrer';
      link.textContent = `${l.link.label} →`;
    }
    if (cardOpen) cardBody.replaceChildren(placeContent(l, null, Math.hypot(l.x - flight.x, l.z - flight.z) > 1500));
  };
  const setCardOpen = (open: boolean) => {
    if (!cardPlace) open = false;
    cardOpen = open;
    card.classList.toggle('open', open);
    cardBtn.setAttribute('aria-expanded', String(open));
    cardBody.hidden = !open;
    if (open) {
      fillCard(cardPlace!);
      cardBody.scrollTop = 0;
    } else cardBody.replaceChildren();
    card.querySelector('.more-t')!.textContent = open ? 'Zuklappen' : cardPlace?.quiet ? 'Namen und Quellen' : 'Zahlen und Quellen';
  };
  const showCard = (l: Landmark | null) => {
    cardPlace = l;
    clearTimeout(cardTimer);
    if (reduced()) {
      if (l) fillCard(l);
      card.hidden = !l;
      return;
    }
    // cross-fade: out, swap, in
    card.classList.add('out');
    cardTimer = window.setTimeout(() => {
      if (!cardPlace) {
        card.hidden = true;
        return;
      }
      fillCard(cardPlace);
      card.hidden = false;
      requestAnimationFrame(() => card.classList.remove('out'));
    }, card.hidden ? 0 : 180);
  };
  showDetail = (l: Landmark) => {
    closePanels();
    if (l !== cardPlace) {
      clearTimeout(cardTimer);
      cardPlace = l;
      card.classList.remove('out');
      card.hidden = false;
      fillCard(l);
    }
    setCardOpen(true);
  };
  cardBtn.addEventListener('click', () => setCardOpen(!cardOpen));

  // the flight starts facing the budget installation, 2,2 km off and slow, so there is time to read on the way in;
  // card and compass show it, with the course set (it ends 450 m before; the soft floor lifts the plane over the
  // columns like over tall buildings)
  jumpTo(flight, inst.view.x, inst.view.z, START_OFF, inst.view.heading);
  setGear(flight, 0);
  showSpeed();
  snapCamera = true;
  selectPlace(overview);
  let last = performance.now();
  let slow = 0;
  let frames = 0;
  $('loading').hidden = true;
  document.body.classList.add('ready');

  function frame(now: number) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!paused()) {
      if (walker) walkStep(walker, controls!.input(), dt, blocked, bounds);
      else step(flight, controls!.input(), dt, heightAt, bounds);
    }
    if (flight.mode !== 'air') showSpeed();
    landUi();

    plane.position.set(flight.x, flight.y, flight.z);
    plane.rotation.set(flight.pitch, -flight.heading, -flight.bank, 'YXZ');
    const gearOut = flight.wheels || flight.mode !== 'air';
    if (wheels[0].visible !== gearOut) for (const m of wheels) m.visible = gearOut;
    // the engine is off while the plane stands (and while its pilot walks about)
    const engine = flight.mode !== 'ground' || flight.speed > 0.5;
    if (!reduced() && !paused() && engine) prop.rotation.z += dt * 40;
    if (!reduced()) for (const r of world.rotors) r.rotation.z += dt * 0.9;
    // the frames of the approach and the beam over the strip, while the gear is down in the air
    if (flight.wheels && flight.mode === 'air') {
      const zn = zoneAt(RUNWAYS, flight.x, flight.z);
      airfields.show(flight.land?.end ?? (zn?.kind === 'approach' ? zn.end : chooseEnd(RUNWAYS, flight.x, flight.z, flight.heading)?.end ?? null), true);
    } else airfields.show(null, false);

    /** who looks: the plane, or the figure on foot */
    const me = walker ? { x: walker.x, y: 1.7, z: walker.z, heading: walker.heading } : flight;
    const k = snapCamera ? 1 : 1 - Math.exp(-dt * 4);
    snapCamera = false;
    if (walker) {
      // on foot: behind the figure at head height, looking ahead
      figure.position.set(walker.x, 0, walker.z);
      figure.rotation.y = -walker.heading;
      const bx = -Math.sin(walker.heading);
      const bz = Math.cos(walker.heading);
      camPos.set(walker.x + bx * 7, 4, walker.z + bz * 7);
      camera.position.lerp(camPos, k);
      look.set(walker.x - bx * 14, 0.8, walker.z - bz * 14);
      fog.far = 8500;
      fog.near = 1600;
      camera.lookAt(look);
    } else {
      // chase camera, behind and a little above
      const back = { x: -Math.sin(flight.heading), z: Math.cos(flight.heading) };
      const dist = 38 * Math.min(1, 1.7 / camera.aspect);
      const up = 11;
      camPos.set(flight.x + back.x * dist, flight.y + up - flight.pitch * dist * 0.5, flight.z + back.z * dist);
      camera.position.lerp(camPos, k);
      const fw = forward(flight);
      // higher up the view tilts down and the haze recedes, so the town stays in sight
      const above = Math.max(0, flight.y - START_ALT);
      // (up to 600 m above the signs: higher up the view keeps that angle, so the own plane stays in the picture, and
      // the haze stops receding, so it still hides the edge of the model)
      look.set(flight.x + fw.x * 60, flight.y + fw.y * 60 + 2 - Math.min(above, 600) * 0.08, flight.z + fw.z * 60);
      fog.far = Math.min(15000, 8500 + above * 8);
      fog.near = Math.min(4500, 1600 + above * 2.5);
      camera.lookAt(look);
      if (!reduced()) camera.rotateZ(-flight.bank * 0.35);
    }
    sky.position.set(camera.position.x, 0, camera.position.z);

    // the docked card: the place of the course, else the nearest one ahead
    if (!cardOpen) {
      const want = pickFocus(LANDMARKS, me, cardPlace, !walker && flight.assist === 'course' ? course : null);
      if (want !== cardPlace) showCard(want);
    }
    inst.update(camera, w, hgt);
    others.update(camera, flight, w, hgt);
    marks.update(camera, me, cardPlace, dt, w, hgt, reserveTop, inst.covers);

    // compass: the nearest beam not right below
    let best: Landmark | null = null;
    let bd = Infinity;
    nearestAny = null;
    let nd = Infinity;
    for (const l of LANDMARKS) {
      const d = Math.hypot(l.x - me.x, l.z - me.z);
      if (d < nd && (!l.quiet || d < 900)) (nd = d), (nearestAny = l);
      if (l.quiet) continue;
      if (d > (walker ? 30 : 500) && d < bd) (bd = d), (best = l);
    }
    next = !walker && course && flight.assist === 'course' ? course : best;
    const rw = RUNWAYS[0];
    const toStrip = !walker && flight.wheels && flight.mode === 'air' && rw;
    let ct = '';
    let label = '';
    if (toStrip) {
      // with the gear down: towards the strip (where the guided approach joins it, once it is under way)
      const end = flight.land?.end;
      const tx = end && !flight.land!.joined ? end.x - end.dx * 1700 : rw.x;
      const tz = end && !flight.land!.joined ? end.z - end.dz * 1700 : rw.z;
      const rel = angleDiff(flight.heading, headingTo(flight.x, flight.z, tx, tz));
      arrow.style.transform = `rotate(${rel.toFixed(3)}rad)`;
      arrow.style.color = '#e0644a';
      const dn = km(Math.hypot(rw.x - flight.x, rw.z - flight.z));
      ct = `${flight.assist === 'landing' ? 'Anflug auf ' : ''}${rw.name} · ${dn}`;
      label = flight.assist === 'landing' ? `Anflug auf die ${rw.name}, ${dn}` : `Anflug auf die ${rw.name} starten, ${dn}`;
    } else if (next) {
      const dn = Math.hypot(next.x - me.x, next.z - me.z);
      const rel = angleDiff(me.heading, headingTo(me.x, me.z, next.x, next.z));
      arrow.style.transform = `rotate(${rel.toFixed(3)}rad)`;
      arrow.style.color = CATEGORIES[next.category].color;
      const set = !walker && flight.assist === 'course';
      ct = `${set ? 'Kurs auf ' : ''}${next.title} · ${km(dn)}`;
      label = walker ? `Nächster Lichtstrahl: ${next.title}, ${km(dn)}` : set ? `Kurs gesetzt: ${next.title}, ${km(dn)}` : `Kurs setzen auf den nächsten Lichtstrahl: ${next.title}, ${km(dn)}`;
    }
    if (ct && ctext.textContent !== ct) ctext.textContent = ct;
    if (label && compass.getAttribute('aria-label') !== label) compass.setAttribute('aria-label', label);
    const zn = flight.wheels && flight.mode === 'air' ? zoneAt(RUNWAYS, flight.x, flight.z) : null;
    if (paused()) say('Pause');
    else if (walker) say('Zu Fuß: Ein Tipp auf den Boden springt dorthin.');
    else if (flight.mode === 'takeoff') say('Start …');
    else if (flight.mode === 'ground') say(flight.speed > 0.5 ? 'Gelandet. Das Flugzeug rollt aus.' : 'Gelandet. Sie können aussteigen oder wieder starten.');
    else if (flight.assist === 'edge') say('Kartenrand: Das Flugzeug dreht um.');
    else if (flight.assist === 'landing') say(flight.land?.joined ? 'Anflug: durch die Rahmen bis auf die Bahn. Steuern übernimmt.' : 'Das Flugzeug fliegt zur Landebahn. Steuern übernimmt.');
    else if (flight.wheels) say(zn ? 'Durch die Rahmen bis auf die Bahn.' : 'Tiefer geht es nur durch die Rahmen. Kompass antippen: Anflug.');
    else if (flight.assist === 'course') say('Kurs gesetzt. Steuern beendet ihn.');
    else say('');

    photo.update(camera, hgt, dt, reduced());
    if (!photoOn && photo.covered()) photoOn = true;
    // the trees follow the slider; until the photograph covers the ground they all stand
    const amount = photoOn ? photoOpacity : 0;
    if (amount !== treeAmount) world.setPhoto((treeAmount = amount));
    renderer.render(scene, camera);

    // if frames are slow for a while, draw fewer pixels
    frames++;
    if (dt > 0.045) slow++;
    if (frames === 120) {
      if (slow > 60 && ratio > 1) {
        ratio = Math.max(1, ratio - 0.5);
        renderer.setPixelRatio(ratio);
        resize();
      }
      frames = 0;
      slow = 0;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  // for the screenshot script and debugging
  (window as unknown as { __flug: unknown }).__flug = { flight, world: world.counts, plane, camera, flyTo: (id: string) => flyTo(LANDMARKS.find((l) => l.id === id)!), photo: photo.stats, traffic: traffic.where, trafficView: traffic, walker: () => walker, getOut, takeOff, toggleWheels, land: () => startLanding(flight) };
}

start();
