// Small pictures for the two choices of the start screen: one plane alone, or the own plane with two others
// carrying name tags. Same colours as the 3D planes (plane.ts) and the others (multiplayer.ts).
import { PLAYER_COLORS } from './multiplayer';

const BODY = '#f6f0e4';
const OWN = '#e0644a';
const DARK = '#3b4a52';

/** a plane seen from behind, as in the flight: wing, tailplane, fin, fuselage, wheels */
function plane(x: number, y: number, s: number, wing: string) {
  return `<g transform="translate(${x} ${y}) scale(${s})">
    <line x1="-5" y1="8" x2="-6" y2="14" stroke="${DARK}" stroke-width="1.4"/><line x1="5" y1="8" x2="6" y2="14" stroke="${DARK}" stroke-width="1.4"/>
    <circle cx="-6" cy="14.5" r="2.2" fill="${DARK}"/><circle cx="6" cy="14.5" r="2.2" fill="${DARK}"/>
    <rect x="-13" y="-6" width="26" height="3" rx="1.5" fill="${wing}"/>
    <rect x="-1.3" y="-15" width="2.6" height="11" rx="1.2" fill="${wing}"/>
    <rect x="-32" y="-1.5" width="64" height="5" rx="2.5" fill="${wing}"/>
    <ellipse cx="0" cy="2" rx="7" ry="8" fill="${BODY}" stroke="${DARK}" stroke-width="0.8"/>
  </g>`;
}

/** a name tag over another plane: coloured dot and a line standing for the name */
function tag(x: number, y: number, color: string, w: number) {
  return `<g transform="translate(${x} ${y})">
    <rect x="${-w / 2}" y="-6" width="${w}" height="12" rx="6" fill="#fff" fill-opacity="0.94"/>
    <circle cx="${-w / 2 + 7}" cy="0" r="2.6" fill="${color}"/>
    <rect x="${-w / 2 + 13}" y="-1.3" width="${w - 20}" height="2.6" rx="1.3" fill="${DARK}" fill-opacity="0.55"/>
  </g>`;
}

/** sky, a strip of town with fields and roofs at the bottom */
function scene(inner: string) {
  return `<svg viewBox="0 0 200 100" preserveAspectRatio="xMidYMid slice" focusable="false">
    <rect width="200" height="100" fill="#dcebf3"/>
    <path d="M0 74 L200 70 L200 100 L0 100 Z" fill="#c9dcbf"/>
    <path d="M0 84 L70 80 L64 100 L0 100 Z M120 78 L200 76 L200 100 L132 100 Z" fill="#b7cfa9"/>
    <g fill="#e6dccb"><rect x="78" y="80" width="9" height="6"/><rect x="92" y="83" width="12" height="7"/><rect x="108" y="79" width="7" height="5"/><rect x="40" y="76" width="8" height="4"/><rect x="150" y="73" width="10" height="4"/></g>
    ${inner}
  </svg>`;
}

export const ALONE_ART = scene(plane(100, 48, 1.25, OWN));

export const TOGETHER_ART = scene(
  plane(46, 34, 0.55, PLAYER_COLORS[1]) +
    tag(46, 19, PLAYER_COLORS[1], 42) +
    plane(158, 28, 0.45, PLAYER_COLORS[2]) +
    tag(158, 15, PLAYER_COLORS[2], 38) +
    plane(100, 56, 1.05, OWN),
);
