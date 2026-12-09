// Small pictures for the two choices of the start screen: one plane alone, or the own plane with two others
// carrying name tags. Same colours as the 3D planes (plane.ts) and the others (multiplayer.ts).
import { PLAYER_COLORS } from './multiplayer';

const BODY = '#f6f0e4';
const OWN = '#e0644a';
const DARK = '#3b4a52';

/** the plane of plane.ts seen from behind, in metres (y up): round fuselage, high wing with cream tips, struts,
 *  wheels, the turning propeller as a faint disc, tailplane and fin in front. Wing and tail are drawn a little
 *  thicker than in the model so that they still read at this size. */
function plane(x: number, y: number, s: number, wing: string) {
  return `<g transform="translate(${x} ${y}) scale(${5 * s})">
    <circle r="1.6" fill="${DARK}" fill-opacity="0.13"/>
    <path d="M-2.6 -0.94 L-0.75 0.6 M2.6 -0.94 L0.75 0.6" stroke="${DARK}" stroke-width="0.14"/>
    <rect x="-1.03" y="0.8" width="0.26" height="0.7" rx="0.12" fill="${DARK}"/><rect x="0.77" y="0.8" width="0.26" height="0.7" rx="0.12" fill="${DARK}"/>
    <circle r="1.05" fill="${BODY}" stroke="${DARK}" stroke-width="0.08"/>
    <rect x="-6.35" y="-1.24" width="12.7" height="0.36" rx="0.1" fill="${wing}"/>
    <rect x="-6.35" y="-1.24" width="0.5" height="0.36" fill="${BODY}"/><rect x="5.85" y="-1.24" width="0.5" height="0.36" fill="${BODY}"/>
    <rect x="-2.1" y="-0.33" width="4.2" height="0.26" rx="0.08" fill="${wing}"/>
    <rect x="-0.15" y="-1.9" width="0.3" height="1.75" rx="0.08" fill="${wing}"/>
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

export const ALONE_ART = scene(plane(100, 46, 1.6, OWN));

export const TOGETHER_ART = scene(
  plane(44, 36, 0.7, PLAYER_COLORS[1]) +
    tag(44, 19, PLAYER_COLORS[1], 42) +
    plane(160, 30, 0.6, PLAYER_COLORS[2]) +
    tag(160, 15, PLAYER_COLORS[2], 38) +
    plane(100, 56, 1.3, OWN),
);
