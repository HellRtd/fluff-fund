import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { THEME_STORAGE_KEY, type Theme } from '../lib/theme';
import { appStore } from '../state/store';

const root = () => document.documentElement;
const read = (): Theme => (root().dataset.theme === 'light' ? 'light' : 'dark');

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(root(), { attributes: true, attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
}

function storedTheme(): string | null {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    return null;
  }
}

let switchTimer: ReturnType<typeof setTimeout> | undefined;

/** Cross-fades colours: index.css transitions everything while `data-theme-switching` is set. */
function applyTheme(next: Theme) {
  const html = root();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    html.dataset.theme = next;
    return;
  }
  html.setAttribute('data-theme-switching', '');
  clearTimeout(switchTimer);
  requestAnimationFrame(() => {
    html.dataset.theme = next;
    switchTimer = setTimeout(() => html.removeAttribute('data-theme-switching'), 450);
  });
}

export function useTheme(): { theme: Theme; toggle(): void } {
  const theme = useSyncExternalStore(subscribe, read, () => 'dark' as Theme);

  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const follow = (e: MediaQueryListEvent) => {
      const stored = storedTheme();
      if (stored !== 'light' && stored !== 'dark') applyTheme(e.matches ? 'dark' : 'light');
    };
    mq.addEventListener('change', follow);
    return () => mq.removeEventListener('change', follow);
  }, []);

  const toggle = useCallback(() => {
    const next: Theme = read() === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Storage blocked: the choice lasts for this page only.
    }
    appStore.getState().announce(next === 'light' ? 'Light theme on' : 'Dark theme on');
  }, []);

  return { theme, toggle };
}
