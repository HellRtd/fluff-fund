import 'locomotive-scroll/dist/locomotive-scroll.css';
import LocomotiveScroll from 'locomotive-scroll';
import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { gsap, MOTION_OK, ScrollTrigger } from './gsap';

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

const fallback: SmoothScroll = { scrollTo: nativeScrollTo, stop() {}, start() {} };
const SmoothScrollContext = createContext<SmoothScroll>(fallback);

export function SmoothScrollProvider({ children }: { children: ReactNode }) {
  const instance = useRef<LocomotiveScroll | null>(null);

  useEffect(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      // Created a frame late so StrictMode's mount, unmount, mount never builds a throwaway instance.
      let loco: LocomotiveScroll | null = null;
      const frame = requestAnimationFrame(() => {
        loco = new LocomotiveScroll({
          lenisOptions: { lerp: 0.1, smoothWheel: true },
          scrollCallback: () => ScrollTrigger.update(),
          initCustomTicker: (render) => gsap.ticker.add(render),
          destroyCustomTicker: (render) => gsap.ticker.remove(render),
        });
        instance.current = loco;
      });
      return () => {
        cancelAnimationFrame(frame);
        if (!loco) return;
        const dead = loco;
        dead.destroy();
        // Locomotive starts its ticker one frame after construction; if that frame is still
        // pending, stop the ticker it is about to add.
        requestAnimationFrame(() => dead.stop());
        if (instance.current === dead) instance.current = null;
      };
    });
    return () => mm.revert();
  }, []);

  const api = useMemo<SmoothScroll>(
    () => ({
      scrollTo(target, opts = {}) {
        const loco = instance.current;
        if (!loco) return nativeScrollTo(target);
        // Elements land below the sticky header; a raw position is taken as given.
        const { offset = typeof target === 'number' ? 0 : -96, duration = 1.2, immediate = false } = opts;
        loco.scrollTo(target, { offset, duration, immediate, easing: gsap.parseEase('fluff') });
      },
      stop: () => instance.current?.stop(),
      start: () => instance.current?.start(),
    }),
    [],
  );

  return <SmoothScrollContext.Provider value={api}>{children}</SmoothScrollContext.Provider>;
}

export function useSmoothScroll(): SmoothScroll {
  return useContext(SmoothScrollContext);
}
