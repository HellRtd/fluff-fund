import { useContext, useEffect, useLayoutEffect, useRef } from 'react';
import { AfterGate } from '../components/gate/Gate';
import { INTRO_SESSION_KEY, introSteps, shouldPlayIntro } from '../lib/intro';
import { gsap, MOTION_OK, MOTION_REDUCED, SplitText } from './gsap';
import { useSmoothScroll } from './SmoothScroll';

/** Everything under the curtain that a pointer or screen reader could reach. */
const UNDER_CURTAIN = '#main, header, nav, footer';
const WORDMARK_FONT = 'italic 400 64px "Instrument Serif"';
/** The wordmark waits this long at most for its font, so letters never swap face mid-rise. */
const FONT_WAIT_MS = 100;
/** Spec §7: the whole intro takes at most 1.4 s; the curtain lift is its last 0.6 s. */
const INTRO_S = 1.4;
const LIFT_S = 0.6;

/** True on the first load of a session without reduced motion. Blocked storage counts as seen. */
export function introWanted(): boolean {
  let seen = true;
  try {
    seen = window.sessionStorage.getItem(INTRO_SESSION_KEY) !== null;
  } catch {
    seen = true;
  }
  return shouldPlayIntro(seen, window.matchMedia(MOTION_REDUCED).matches);
}

/** The press that skips the intro must not also press whatever sits under the curtain. */
function swallowNextClick() {
  const block = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };
  window.addEventListener('click', block, { capture: true, once: true });
  const drop = () => setTimeout(() => window.removeEventListener('click', block, true), 0);
  window.addEventListener('pointerup', drop, { once: true });
  window.addEventListener('pointercancel', drop, { once: true });
}

interface IntroProps {
  /** Called once, when the curtain has lifted or was skipped. */
  onDone(): void;
}

/**
 * First visit per session: the wordmark rises from masks, an orange hairline draws beneath it,
 * then the curtain lifts. After the sign-in gate, which already shows the wordmark and hairline,
 * the curtain lifts alone. Any key or press skips to the end. The page underneath is inert and
 * the smooth scroll stopped until then, and both are restored on every path out.
 */
export function Intro({ onDone }: IntroProps) {
  const liftOnly = !introSteps(useContext(AfterGate)).includes('rise');
  const curtain = useRef<HTMLDivElement>(null);
  const word = useRef<HTMLParagraphElement>(null);
  const hairline = useRef<HTMLSpanElement>(null);
  const { stop, start } = useSmoothScroll();
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  useLayoutEffect(() => {
    const mountedAt = performance.now();
    const page = [...document.querySelectorAll<HTMLElement>(UNDER_CURTAIN)];
    const wasInert = page.map((el) => el.inert);
    page.forEach((el) => {
      el.inert = true;
    });
    stop();

    let finished = false;
    let tl: gsap.core.Timeline | null = null;

    const release = () => {
      window.removeEventListener('keydown', skip, true);
      window.removeEventListener('pointerdown', skipByPointer, true);
      page.forEach((el, i) => {
        el.inert = wasInert[i] ?? false;
      });
      start();
    };
    const finish = () => {
      if (finished) return;
      finished = true;
      release();
      try {
        window.sessionStorage.setItem(INTRO_SESSION_KEY, '1');
      } catch {
        // Storage blocked: the intro plays again next load, which is harmless.
      }
      done.current();
    };
    // Jumping the timeline to its end fires onComplete, which finishes.
    function skip() {
      if (tl) tl.progress(1);
      else finish();
    }
    function skipByPointer() {
      swallowNextClick();
      skip();
    }
    window.addEventListener('keydown', skip, true);
    window.addEventListener('pointerdown', skipByPointer, true);

    const mm = gsap.matchMedia();
    mm.add({ motion: MOTION_OK, reduced: MOTION_REDUCED }, (ctx) => {
      if (!ctx.conditions?.motion) {
        finish();
        return;
      }
      if (liftOnly) {
        // The gate's wordmark and hairline are already on screen in the same place: the curtain lifts at once.
        tl = gsap
          .timeline({ defaults: { ease: 'fluff' }, onComplete: finish })
          .fromTo(curtain.current, { clipPath: 'inset(0% 0% 0% 0%)' }, { clipPath: 'inset(0% 0% 100% 0%)', duration: LIFT_S });
        return () => {
          tl = null;
        };
      }
      // Hidden until the letters are split; the curtain itself shows at once.
      gsap.set(word.current, { autoAlpha: 0 });
      gsap.set(hairline.current, { scaleX: 0, transformOrigin: 'left center' });
      let alive = true;
      const timeout = new Promise((resolve) => setTimeout(resolve, FONT_WAIT_MS));
      void Promise.race([document.fonts.load(WORDMARK_FONT), timeout])
        .catch(() => undefined)
        .then(() => {
          if (!alive || finished) return;
          // The font wait comes out of the lift's delay, so the curtain is gone 1.4 s after mount.
          const waited = (performance.now() - mountedAt) / 1000;
          ctx.add(() => {
            const split = SplitText.create(word.current, { type: 'chars', mask: 'chars', aria: 'none' });
            // Masks clip vertically only, so italic overhangs keep their tails.
            gsap.set(split.masks, { overflowX: 'visible' });
            gsap.set(word.current, { autoAlpha: 1 });
            tl = gsap
              .timeline({ defaults: { ease: 'fluff' }, onComplete: finish })
              .from(split.chars, { yPercent: 100, stagger: 0.03, duration: 0.6 })
              .to(hairline.current, { scaleX: 1, duration: 0.5 }, '-=0.2')
              .fromTo(
                curtain.current,
                { clipPath: 'inset(0% 0% 0% 0%)' },
                { clipPath: 'inset(0% 0% 100% 0%)', duration: LIFT_S },
                Math.max(0, INTRO_S - LIFT_S - waited),
              );
          });
        });
      return () => {
        alive = false;
        tl = null;
      };
    });

    return () => {
      mm.revert();
      if (!finished) release();
    };
  }, [start, stop, liftOnly]);

  return (
    <div
      ref={curtain}
      data-intro
      aria-hidden="true"
      className="fixed inset-0 z-[200] grid place-items-center bg-canvas"
    >
      <div className="flex flex-col">
        <p ref={word} className="m-0 font-serif text-[64px] leading-[1.2] tracking-[-0.01em] text-ink italic">
          Fluff Fund
        </p>
        <span ref={hairline} className="mt-2 block h-px bg-accent" />
      </div>
    </div>
  );
}
