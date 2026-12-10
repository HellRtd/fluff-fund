import { createSeedState } from './seed';
import type { AppState } from './types';

export const STORAGE_KEY = 'fluff-fund/state@1';

function isAppState(v: unknown): v is AppState {
  if (typeof v !== 'object' || v === null) return false;
  const s = v as Record<string, unknown>;
  return s.version === 1 && Array.isArray(s.goals) && Array.isArray(s.vaults) && Array.isArray(s.ledger);
}

/** Saved state when valid, else a fresh seed. Never throws. */
export function loadState(storage: Pick<Storage, 'getItem'> | null, now: Date): AppState {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (isAppState(parsed)) return parsed;
    }
  } catch {
    // Corrupt or unreadable: fall through to the seed.
  }
  return createSeedState(now);
}

/** Writes state; a full or blocked store is ignored. */
export function saveState(storage: Pick<Storage, 'setItem'> | null, state: AppState): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Quota or privacy mode: the session keeps working unsaved.
  }
}

export function safeLocalStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
