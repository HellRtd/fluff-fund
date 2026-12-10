import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { appStore } from '../state/store';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]';

/** Tabbable, rendered elements inside `root`, in DOM order. Hidden tab panels have no client rects. */
function tabbables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.tabIndex >= 0 && el.getClientRects().length > 0);
}

/** The element to refocus on close. A menu item unmounts with its menu, so its menu button stands in. */
function returnTarget(el: Element | null): { el: HTMLElement | null; fallback: HTMLElement | null } {
  const active = el instanceof HTMLElement && el !== document.body ? el : null;
  const menu = active?.closest('[role="menu"]');
  const fallback = menu?.parentElement?.querySelector<HTMLElement>('[aria-haspopup="menu"]') ?? null;
  return { el: active, fallback };
}

/**
 * While `active`: Tab and Shift+Tab cycle inside `ref`, Esc calls `onEscape` (the drawer's close by default).
 * When `active` turns false, focus returns to the element that held it before.
 */
export function useFocusTrap(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
  onEscape: () => void = () => appStore.getState().closeDrawer(),
) {
  const escape = useRef(onEscape);
  useEffect(() => {
    escape.current = onEscape;
  });

  // A layout effect, so it records the trigger before any child's passive effect moves focus into the panel.
  useLayoutEffect(() => {
    if (!active) return;
    const back = returnTarget(document.activeElement);

    const onKeyDown = (e: KeyboardEvent) => {
      const root = ref.current;
      if (!root) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        escape.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const list = tabbables(root);
      const first = list[0];
      const last = list.at(-1);
      if (!first || !last) {
        e.preventDefault();
        return;
      }
      const at = document.activeElement;
      if (!root.contains(at)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && at === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && at === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      const target = back.el?.isConnected ? back.el : back.fallback?.isConnected ? back.fallback : null;
      target?.focus({ preventScroll: true });
    };
  }, [active, ref]);
}
