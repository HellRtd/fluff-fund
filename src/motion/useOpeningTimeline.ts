import { useEffect, useLayoutEffect, useRef } from 'react';
import { markerBeat } from '../lib/intro';
import { gsap, MOTION_OK, MOTION_REDUCED, SplitText } from './gsap';
import { useOpening } from './opening';

/** Rise wrappers the opening plays; the scroll moments leave these alone. */
export const openingRows = new WeakSet<Element>();

// Timeline positions (s).
const LABELS_AT = 0.15;
const REVEAL_AT = 0.35;
const LINE_AT = 0.45;
const LINE_S = 1.8;
const ROWS_AT = 0.9;
const RISE_S = 0.8;

const reveal = () => useOpening.getState().reveal();

/**
 * The curve's stroke is non-scaling inside a non-uniformly scaled SVG, so its screen length is
 * not its user length and DrawSVG's dash would stop short or repeat near the end. `pathLength`
 * rescales dash units so DrawSVG's measure spans the line as drawn on screen.
 */
function fitDashToScreen(path: SVGPathElement) {
  const m = path.getScreenCTM();
  const user = path.getTotalLength();
  if (!m || !user) return;
  let screen = 0;
  let px = 0;
  let py = 0;
  for (let i = 0; i <= 200; i++) {
    const p = path.getPointAtLength((user * i) / 200);
    const x = p.x * m.a + p.y * m.c;
    const y = p.x * m.b + p.y * m.d;
    if (i) screen += Math.hypot(x - px, y - py);
    px = x;
    py = y;
  }
  // DrawSVG dashes in user units (vector-effect is CSS, so it does not rescale). With a
  // non-scaling stroke Chrome draws a dash of d as d * user / pathLength screen px, so this
  // pathLength makes a dash of the full user length span the full screen length.
  if (screen > 0) path.setAttribute('pathLength', String((user * user) / screen));
}

/**
 * The opening (spec §7): header drops in, hero labels rise from masks, odometers roll, the curve
 * draws while each goal marker lights as the line reaches it, and the first visible row rises.
 * Start states are set before first paint; the timeline is built once fonts are ready and plays
 * when `play` is true (after the intro). Under reduced motion it only calls `reveal()`.
 */
export function useOpeningTimeline(play: boolean) {
  const timeline = useRef<gsap.core.Timeline | null>(null);
  const playNow = useRef(play);
  const built = useRef(false);

  useLayoutEffect(() => {
    const mm = gsap.matchMedia();
    mm.add({ motion: MOTION_OK, reduced: MOTION_REDUCED }, (ctx) => {
      if (!ctx.conditions?.motion) {
        reveal();
        return;
      }
      // Once per page load: a later switch back from reduced motion leaves everything in place.
      if (built.current) return;

      const header = document.querySelector('header');
      const labels = gsap.utils.toArray<HTMLElement>('[data-anim="hero-label"]');
      const line = document.querySelector<SVGPathElement>('[data-anim="curve-line"]');
      const area = document.querySelector('[data-anim="curve-area"]');
      const markers = gsap.utils.toArray<HTMLElement>('[data-anim="marker"]');
      const rows = gsap.utils
        .toArray<HTMLElement>('[data-rise]')
        .filter((el) => el.getBoundingClientRect().top < window.innerHeight);
      rows.forEach((el) => openingRows.add(el));

      // Start states before first paint. Opacity alone (no visibility) keeps waiting content
      // focusable and in the accessibility tree.
      if (header) gsap.set(header, { y: -24, opacity: 0 });
      if (labels.length) gsap.set(labels, { opacity: 0 });
      if (line) gsap.set(line, { drawSVG: '0% 0%' });
      if (area) gsap.set(area, { opacity: 0 });
      if (markers.length) gsap.set(markers, { scale: 0, opacity: 0 });
      if (rows.length) gsap.set(rows, { y: 40, opacity: 0 });

      let alive = true;
      void document.fonts.ready.then(() => {
        if (!alive) return;
        ctx.add(() => {
          built.current = true;
          const tl = gsap.timeline({ defaults: { ease: 'fluff' }, paused: !playNow.current });

          if (header) tl.to(header, { y: 0, autoAlpha: 1, duration: 0.8 }, 0);

          const labelSplit = labels.length
            ? SplitText.create(labels, {
                type: 'lines',
                mask: 'lines',
                autoSplit: true,
                // The split copy is aria-hidden; its sr-only twin carries the text. aria: 'auto' would put
                // an aria-label on a paragraph, which ARIA prohibits and screen readers skip.
                aria: 'none',
                tag: 'span',
                onSplit(self) {
                  gsap.set(labels, { opacity: 1 });
                  const rise = gsap.fromTo(
                    self.lines,
                    { yPercent: 100 },
                    { yPercent: 0, duration: RISE_S, stagger: 0.06, ease: 'fluff' },
                  );
                  tl.add(rise, LABELS_AT);
                  return rise;
                },
              })
            : null;

          tl.call(reveal, undefined, REVEAL_AT);

          if (line) {
            fitDashToScreen(line);
            tl.fromTo(
              line,
              { drawSVG: '0% 0%' },
              // Linear, so the tip crosses each marker at its markerBeat.
              { drawSVG: '0% 100%', duration: LINE_S, ease: 'none' },
              LINE_AT,
            );
          }
          if (area) tl.to(area, { opacity: 1, duration: LINE_S, ease: 'none' }, LINE_AT);
          markers.forEach((m) => {
            tl.to(
              m,
              { scale: 1, autoAlpha: 1, duration: 0.4, ease: 'back.out(2)' },
              markerBeat(Number(m.dataset.x), LINE_AT, LINE_S),
            );
          });
          if (rows.length) tl.to(rows, { y: 0, autoAlpha: 1, duration: RISE_S, stagger: 0.06 }, ROWS_AT);

          tl.eventCallback('onComplete', () => {
            // Back to plain text, so later resizes rewrap natively.
            labelSplit?.revert();
            // The curve's length changes with the data; a leftover dash pattern would cut it short.
            line?.style.removeProperty('stroke-dasharray');
            line?.style.removeProperty('stroke-dashoffset');
            line?.removeAttribute('pathLength');
          });
          timeline.current = tl;
        });
      });

      return () => {
        alive = false;
        timeline.current = null;
        line?.removeAttribute('pathLength');
      };
    });
    return () => mm.revert();
  }, []);

  useEffect(() => {
    playNow.current = play;
    if (play) timeline.current?.play();
  }, [play]);
}
