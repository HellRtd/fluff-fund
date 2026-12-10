import { useGSAP } from '@gsap/react';
import { gsap } from 'gsap';
import { CustomEase } from 'gsap/CustomEase';
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';

gsap.registerPlugin(ScrollTrigger, SplitText, DrawSVGPlugin, CustomEase, useGSAP);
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
