/**
 * Small, plain SVG charts for the docked card: columns for a series of years, horizontal bars for a comparison
 * (districts), and a tiny sparkline for the folded card. Values are labelled directly (highest, lowest, latest);
 * the axis shows the years. Built with DOM calls, so text from data never goes through innerHTML.
 */
import type { Chart } from './landmarks';

const NS = 'http://www.w3.org/2000/svg';
function s(tag: string, attrs: Record<string, string | number>, text?: string) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (text != null) e.textContent = text;
  return e;
}

/** which bars carry their value: highest, lowest, latest; all of them when there are few */
export function labelled(values: number[]) {
  if (values.length <= 4) return values.map(() => true);
  const hi = values.indexOf(Math.max(...values));
  const lo = values.indexOf(Math.min(...values));
  return values.map((_, i) => i === hi || i === lo || i === values.length - 1);
}

/** a full chart; `color` is the colour of the kind of place */
export function chartSvg(c: Chart, color: string) {
  const values = c.bars.map((b) => b.value);
  const max = Math.max(...c.bars.map((b) => b.value + (b.on?.value ?? 0)), 1);
  const title = `${c.caption}: ${c.bars.map((b) => `${b.label} ${b.text}`).join(', ')}`;

  // comparison: horizontal bars, the place itself stressed
  if (c.highlight || c.horizontal) {
    const row = 17;
    const W = 300;
    const lw = 112;
    const vw = 50;
    const H = c.bars.length * row + 2;
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart2d', role: 'img', 'aria-label': title });
    c.bars.forEach((b, i) => {
      const me = c.highlight ? b.label === c.highlight : true;
      const y = i * row + 1;
      const w = Math.max(1, (b.value / max) * (W - lw - vw - 4));
      svg.append(
        s('text', { x: lw - 6, y: y + row / 2 + 4, 'text-anchor': 'end', class: me && c.highlight ? 'lab me' : 'lab' }, b.label),
        s('rect', { x: lw, y: y + 2, width: w.toFixed(1), height: row - 5, rx: 1.5, fill: me ? (b.color ?? color) : 'var(--rule)' }),
        s('text', { x: lw + w + 5, y: y + row / 2 + 4, class: me && c.highlight ? 'val me' : 'val' }, b.text),
      );
    });
    return svg;
  }

  // a series: columns with the years below
  const W = 300;
  const H = 132;
  const top = 18;
  const base = H - 20;
  const n = c.bars.length;
  const step = W / n;
  const bw = Math.min(34, step * 0.66);
  const show = labelled(values);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart2d', role: 'img', 'aria-label': title });
  svg.append(s('line', { x1: 0, x2: W, y1: base + 0.5, y2: base + 0.5, class: 'axis' }));
  const every = n > 8 ? 2 : 1;
  c.bars.forEach((b, i) => {
    const cx = step * (i + 0.5);
    const h = Math.max(b.value > 0 ? 1.5 : 0, (b.value / max) * (base - top));
    svg.append(s('rect', { x: (cx - bw / 2).toFixed(1), y: (base - h).toFixed(1), width: bw.toFixed(1), height: h.toFixed(1), rx: 1.5, fill: b.color ?? color }));
    // a piece on top (the Minus on the income), with a hairline between
    const oh = b.on ? (b.on.value / max) * (base - top) : 0;
    if (b.on) svg.append(s('rect', { x: (cx - bw / 2).toFixed(1), y: (base - h - oh).toFixed(1), width: bw.toFixed(1), height: Math.max(0, oh - 0.8).toFixed(1), fill: b.on.color }));
    if (show[i]) svg.append(s('text', { x: cx.toFixed(1), y: (base - h - oh - 5).toFixed(1), 'text-anchor': 'middle', class: 'val' }, b.text));
    if (i % every === (n - 1) % every) svg.append(s('text', { x: cx.toFixed(1), y: H - 5, 'text-anchor': 'middle', class: 'lab' }, b.label));
  });
  return svg;
}

/** the folded card: a tiny picture of the series, no text (the card says the number) */
export function sparkSvg(c: Chart, color: string) {
  const W = 56;
  const H = 20;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'spark', 'aria-hidden': 'true' });
  const max = Math.max(...c.bars.map((b) => b.value), 1);
  const step = W / c.bars.length;
  c.bars.forEach((b, i) => {
    const h = Math.max(1, (b.value / max) * H);
    const me = c.highlight ? b.label === c.highlight : true;
    svg.append(s('rect', { x: (i * step + step * 0.15).toFixed(1), y: (H - h).toFixed(1), width: (step * 0.7).toFixed(1), height: h.toFixed(1), fill: me ? (b.color ?? color) : 'var(--rule)' }));
  });
  return svg;
}
