import { useEffect } from 'react';
import { useSmoothScroll } from '../motion/SmoothScroll';

/**
 * While `active`, the page holds still behind a dialog: smooth scrolling stops and the document does
 * not scroll. A scroller inside the dialog keeps its own wheel with `data-lenis-prevent`.
 */
export function useHoldPage(active: boolean): void {
  const { stop, start } = useSmoothScroll();
  useEffect(() => {
    if (!active) return;
    stop();
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = 'hidden';
    return () => {
      html.style.overflow = before;
      start();
    };
  }, [active, stop, start]);
}
