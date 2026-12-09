const nf = new Intl.NumberFormat('de-DE');
const pf = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
/** 68.688 */
export const int = (n: number) => nf.format(n);
/** 46 % (rounded, never "0 %" for a share above zero) */
export const pct = (part: number, whole: number) => {
  const p = (100 * part) / whole;
  return p > 0 && p < 0.5 ? 'unter 1\u00a0%' : `${pf.format(p)}\u00a0%`;
};
/** 2026-02-19T12:44:57+00:00 -> 19.02.2026 */
export const day = (iso: string) => iso.slice(0, 10).split('-').reverse().join('.');
/** 1,2 km / 350 m */
export const distance = (m: number) => (m < 950 ? `${Math.round(m / 10) * 10} m` : `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(m / 1000)} km`);
