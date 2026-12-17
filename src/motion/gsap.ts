import { useGSAP } from '@gsap/react';
import { gsap } from 'gsap';
import { CustomEase } from 'gsap/CustomEase';
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';

gsap.registerPlugin(ScrollTrigger, SplitText, DrawSVGPlugin, CustomEase, useGSAP);
// ScrollTrigger polls the scroll position every 250 ms, which wakes an idle page 4 times a second (P6).
// The page needs no poll: native scroll events and Lenis's scrollCallback (SmoothScroll.tsx) both call its update.
// config() clears the 250 ms interval that registerPlugin started; GSAP 3.15.1 offers no way to stop it outright,
// so the replacement runs at the longest delay setInterval allows (2^31 - 1 ms, about 24.8 days).
// patches/gsap+3.15.1.patch removes ScrollTrigger's empty frame loop (P6).
// An empty requestAnimationFrame loop helped Firefox repaint, and the Lenis render keeps frames queued whenever the page scrolls.
ScrollTrigger.config({ syncInterval: 2 ** 31 - 1 });
CustomEase.create('fluff', '0.16,1,0.3,1');
gsap.ticker.lagSmoothing(0);

// Web fonts change line heights after first layout; re-measure every trigger once they land.
if (typeof document !== 'undefined' && document.fonts) {
  void document.fonts.ready.then(() => ScrollTrigger.refresh());
}

/** The only condition GSAP effects are created under (spec §7). */
export const MOTION_OK = '(prefers-reduced-motion: no-preference)';
/** Its complement: content shows in its final state and the opening only flips `reveal()`. */
export const MOTION_REDUCED = '(prefers-reduced-motion: reduce)';

export { gsap, ScrollTrigger, SplitText, useGSAP };
