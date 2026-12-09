/**
 * Runs after `vite build` (part of `npm run build`): the built site must be read-only and self-contained.
 * - every page carries the Content-Security-Policy (the only other origins allowed are for images: OpenStreetMap map
 *   tiles, loaded only when the reader asks for the street map, and the aerial-photo tiles of "Grevenbroich von
 *   oben" from manuel.kiessling.net, named on that page; and one connection: flying together in "Grevenbroich von
 *   oben", only after the reader chose it, to exactly the own server wss://grevenbroich-flug.manuel.kiessling.net)
 * - no HTML/CSS/JS loads anything from another origin (links to sources are navigation, not loading)
 * - no code touches cookies, Web Storage, IndexedDB, the Cache API or the network; the one WebSocket (flying
 *   together) only in code that names exactly that server and no other ws:// or wss:// address
 * - .htaccess sends the same policy as HTTP headers and redirects http to https (for Apache webspaces)
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { CSP, HTACCESS } from '../vite.config.ts';

// the policy itself: images from exactly these origins, connections to exactly the own server for flying together
const IMG_SRC = "img-src 'self' data: https://tile.openstreetmap.org https://manuel.kiessling.net";
const MP = 'wss://grevenbroich-flug.manuel.kiessling.net';
const CONNECT_SRC = `connect-src ${MP}`;
const policy = CSP.split('; ');
if (!policy.includes(IMG_SRC) || !policy.includes(CONNECT_SRC) || policy.filter((d) => d.startsWith('img-src')).length !== 1 || policy.filter((d) => d.startsWith('connect-src')).length !== 1) {
  console.log(`✗ vite.config.ts: CSP erlaubt mehr als „${IMG_SRC}“ und „${CONNECT_SRC}“`);
  process.exit(1);
}

const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
const OUT = process.argv[2] ?? 'dist';
const all = files(OUT);
const problems: string[] = [];

for (const f of all.filter((f) => f.endsWith('.html'))) {
  const html = readFileSync(f, 'utf8').replace(/&#39;/g, "'");
  if (!html.includes(`content="${CSP}"`)) problems.push(`${f}: Content-Security-Policy fehlt`);
  for (const m of html.matchAll(/<(script|link|img|iframe|source|video|audio|embed|object)\b[^>]*\b(src|href|srcset|data)="(https?:)?\/\/[^"]*"/gi)) problems.push(`${f}: lädt fremde Ressource ${m[0]}`);
}
for (const f of all.filter((f) => f.endsWith('.css'))) {
  const css = readFileSync(f, 'utf8');
  for (const m of css.matchAll(/(url\(\s*['"]?(https?:)?\/\/[^)]*\)|@import)/gi)) problems.push(`${f}: ${m[0]}`);
}
const ht = join(OUT, '.htaccess');
if (!all.includes(ht)) problems.push(`${ht} fehlt`);
else if (readFileSync(ht, 'utf8') !== HTACCESS || !HTACCESS.includes(`Content-Security-Policy "${CSP}; frame-ancestors 'none'"`) || !HTACCESS.includes('RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [R=301,L]') || !HTACCESS.includes('SetHandler default-handler') || !HTACCESS.includes('ForceType "text/html; charset=utf-8"')) problems.push(`${ht}: weicht von vite.config.ts ab`);

const FORBIDDEN = /\b(document\.cookie|localStorage|sessionStorage|indexedDB|caches\.open|navigator\.sendBeacon|serviceWorker\.register|new EventSource|XMLHttpRequest)\b|\bfetch\(/;
for (const f of all.filter((f) => f.endsWith('.js'))) {
  const js = readFileSync(f, 'utf8');
  const m = FORBIDDEN.exec(js);
  if (m) problems.push(`${f}: verwendet ${m[0]}`);
  // the WebSocket of flying together: only next to the own server's address, and no other ws:// or wss:// address
  const sockets = js.match(/new WebSocket\b/g)?.length ?? 0;
  const addresses = [...js.matchAll(/wss?:\/\/[^"'`\s)]*/g)].map((a) => a[0]);
  if (sockets > 1 || (sockets && !addresses.includes(MP))) problems.push(`${f}: WebSocket ohne die Adresse ${MP}`);
  for (const a of addresses) if (a !== MP) problems.push(`${f}: fremde Verbindungsadresse ${a}`);
}
for (const p of problems) console.log(`✗ ${p}`);
console.log(problems.length ? `${problems.length} Verstöße gegen „nur lesen, nichts nachladen“` : `✓ ${all.length} Dateien: nur lesend, keine fremden Ressourcen`);
if (problems.length) process.exit(1);
