import 'locomotive-scroll/dist/locomotive-scroll.css';
import LocomotiveScroll from 'locomotive-scroll';
import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { gsap, MOTION_OK, ScrollTrigger } from './gsap';
import { idleTicker } from './idleTicker';

type ScrollTarget = string | HTMLElement | number;

interface ScrollToOptions {
  offset?: number;
  duration?: number;
  immediate?: boolean;
}

export interface SmoothScroll {
  scrollTo(target: ScrollTarget, opts?: ScrollToOptions): void;
  stop(): void;
  start(): void;
}

function nativeScrollTo(target: ScrollTarget) {
  if (typeof target === 'number') {
    window.scrollTo(0, target);
    return;
  }
  const el = typeof target === 'string' ? document.querySelector(target) : target;
  // scroll-padding-top keeps the target clear of the sticky header.
  el?.scrollIntoView();
}

/** Document top from layout alone: offsetTop ignores the parallax and rise transforms on the way up. */
function layoutTop(el: HTMLElement): number {
  let top = 0;
  for (let n: HTMLElement | null = el; n; n = n.offsetParent as HTMLElement | null) top += n.offsetTop;
  return top;
}

const fallback: SmoothScroll = { scrollTo: nativeScrollTo, stop() {}, start() {} };
const SmoothScrollContext = createContext<SmoothScroll>(fallback);

export function SmoothScrollProvider({ children }: { children: ReactNode }) {
  const instance = useRef<LocomotiveScroll | null>(null);
  // A stop() asked for before Locomotive exists (the intro stops it on mount) applies once it does.
  const stopped = useRef(false);
  // The current instance's wake, so a programmatic scroll can put the render back before it starts.
  const wakeRender = useRef<() => void>(() => {});

  useEffect(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      // Created a frame late so StrictMode's mount, unmount, mount never builds a throwaway instance.
      let loco: LocomotiveScroll | null = null;
      let settle = 0;
      let release = () => {};
      const frame = requestAnimationFrame(() => {
        // The render leaves the ticker once the page has been still for 500 ms, so GSAP's ticker can sleep too.
        // Lenis's clock is zeroed on wake so the first frame after a sleep does not jump to the target.
        let made: LocomotiveScroll;
        const idle = idleTicker(
          gsap.ticker,
          // 'native' counts as still: a touch that scrolls nothing leaves it set, and every native scroll wakes the render anyway.
          () => made.lenisInstance?.isScrolling !== 'smooth',
          () => {
            if (made.lenisInstance) made.lenisInstance.time = 0;
          },
        );
        made = new LocomotiveScroll({
          lenisOptions: { lerp: 0.1, smoothWheel: true },
          scrollCallback: () => ScrollTrigger.update(),
          initCustomTicker: idle.init,
          destroyCustomTicker: idle.destroy,
        });
        loco = made;
        instance.current = made;
        wakeRender.current = idle.wake;
        // Input, a resize or a taller page wakes the render. Lenis's own listeners die with destroy().
        made.lenisInstance?.on('virtual-scroll', idle.wake);
        made.lenisInstance?.on('scroll', idle.wake);
        window.addEventListener('resize', idle.wake);
        const observer = new ResizeObserver(idle.wake);
        observer.observe(document.documentElement);
        release = () => {
          window.removeEventListener('resize', idle.wake);
          observer.disconnect();
        };
        // Locomotive starts itself on the next frame and ignores stop() until then.
        settle = requestAnimationFrame(() => {
          if (stopped.current) made.stop();
        });
      });
      return () => {
        cancelAnimationFrame(frame);
        cancelAnimationFrame(settle);
        release();
        if (!loco) return;
        const dead = loco;
        dead.destroy();
        // Locomotive starts its ticker one frame after construction; if that frame is still
        // pending, stop the ticker it is about to add.
        requestAnimationFrame(() => dead.stop());
        if (instance.current === dead) {
          instance.current = null;
          wakeRender.current = () => {};
        }
      };
    });
    return () => mm.revert();
  }, []);

  const api = useMemo<SmoothScroll>(
    () => ({
      scrollTo(target, opts = {}) {
        const loco = instance.current;
        if (!loco) return nativeScrollTo(target);
        const { offset = 0, duration = 1.2, immediate = false } = opts;
        const el = typeof target === 'string' ? document.querySelector<HTMLElement>(target) : typeof target === 'number' ? null : target;
        // An element lands scroll-padding-top (104 px) from the top, below the sticky header, as native
        // focus scrolling puts it. Measured from layout, a parallax transform cannot shift the landing.
        const padding = Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
        const to = el ? layoutTop(el) - padding : target;
        // scrollTo emits nothing until its first frame, so the render must be running before it.
        wakeRender.current();
        loco.scrollTo(to, { offset, duration, immediate, easing: gsap.parseEase('fluff') });
      },
      stop() {
        stopped.current = true;
        instance.current?.stop();
      },
      start() {
        stopped.current = false;
        instance.current?.start();
      },
    }),
    [],
  );

  return <SmoothScrollContext.Provider value={api}>{children}</SmoothScrollContext.Provider>;
}

export function useSmoothScroll(): SmoothScroll {
  return useContext(SmoothScrollContext);
}
