export type Theme = 'dark' | 'light';

export const THEME_STORAGE_KEY = 'fluff-fund/theme';

export function resolveInitialTheme(stored: string | null, prefersDark: boolean): Theme {
  if (stored === 'light' || stored === 'dark') return stored;
  return prefersDark ? 'dark' : 'light';
}
