/**
 * Builds a chart up once, when it scrolls into view. The action only sets data-rv on the chart's container:
 * "wait" until it is in view, "in" while it builds up, "done" afterwards. What builds up and how is said by classes
 * on the marks (rv-x, rv-xr, rv-y, rv-pop, rv-fade; see app.css), the order by --rv-d. In "done"
 * the build-up transitions are gone again, so later changes (dimming, a new selection) are not held back by them.
 * Marks that appear later inside a chart that is already built stand there at once.
 * Without IntersectionObserver or with reduced motion nothing waits and nothing moves.
 */
export function reveal(node: HTMLElement | SVGElement) {
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true;
  if (still || typeof IntersectionObserver !== 'function') {
    node.dataset.rv = 'done';
    return;
  }
  node.dataset.rv = 'wait';
  let timer = 0;
  const io = new IntersectionObserver(
    (es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect();
      node.dataset.rv = 'in';
      timer = window.setTimeout(() => (node.dataset.rv = 'done'), 3200);
    },
    // starts when the top of the chart is a little above the bottom of the screen, whatever the chart's height
    { rootMargin: '0px 0px -12% 0px' },
  );
  io.observe(node);
  return {
    destroy() {
      io.disconnect();
      clearTimeout(timer);
    },
  };
}
