import { withBudgetInLimit } from './router';
import { createSeedState, seedRules } from './seed';
import type { AppState } from './types';

export const STORAGE_KEY = 'fluff-fund/state@1';

type Rec = Record<string, unknown>;

const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
/** Every stored amount is a whole, non-negative number of cents. */
const isCents = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';
const isStrOrNull = (v: unknown) => v === null || isStr(v);
const isList = (v: unknown, item: (x: unknown) => boolean) => Array.isArray(v) && v.every(item);

/** Every key in `spec` is present on `v` and passes its check. */
const shape = (v: unknown, spec: Record<string, (x: unknown) => boolean>): v is Rec =>
  isRec(v) && Object.entries(spec).every(([k, check]) => check(v[k]));

const PROFILE_V1 = {
  netIncomeCents: isCents,
  fixedCostsCents: isCents,
  impulseMonthlyAverageCents: isCents,
  fixedBreakdown: (v: unknown) => isList(v, (x) => shape(x, { label: isStr, cents: isCents })),
};
const PROFILE_V2 = { ...PROFILE_V1, discretionaryBudgetCents: isCents };

const GOAL = {
  id: isStr,
  name: isStr,
  shortName: isStr,
  category: isStr,
  targetCents: isCents,
  savedCents: isCents,
  allocationCents: isCents,
  vaultId: isStr,
  createdAt: isStr,
};
const VAULT = { id: isStr, name: isStr, kind: isStr, apyBps: isNum, freeCashCents: isCents, sealed: isBool };
const LEDGER = {
  id: isStr,
  merchant: isStr,
  note: isStr,
  kind: (v: unknown) => v === 'recurring' || v === 'impulse',
  amountCents: isCents,
  date: isStr,
};
const RULE = {
  id: isStr,
  kind: (v: unknown) => v === 'skip' || v === 'roundup',
  merchant: isStrOrNull,
  label: isStr,
  amountCents: isCents,
  targetVaultId: isStrOrNull,
  enabled: isBool,
  sweptIds: (v: unknown) => isList(v, isStr),
  movedCents: isCents,
};

const COMMON = {
  seededAt: isStr,
  goals: (v: unknown) => isList(v, (x) => shape(x, GOAL)),
  vaults: (v: unknown) => isList(v, (x) => shape(x, VAULT)),
  ledger: (v: unknown) => isList(v, (x) => shape(x, LEDGER)),
  primaryGoalId: isStrOrNull,
  redirectedIds: (v: unknown) => isList(v, isStr),
};

const isV1 = (v: unknown): v is Rec =>
  shape(v, { ...COMMON, version: (x) => x === 1, profile: (x) => shape(x, PROFILE_V1) });

const isV2 = (v: unknown): v is AppState =>
  shape(v, {
    ...COMMON,
    version: (x) => x === 2,
    profile: (x) => shape(x, PROFILE_V2),
    autoSweep: isBool,
    rules: (x) => isList(x, (r) => shape(r, RULE)),
  });

/**
 * A valid v2 state, or a valid v1 state upgraded to v2, with its budget kept within `maxDiscretionaryCents`.
 * Anything else is null.
 */
export function migrateState(raw: unknown): AppState | null {
  if (isV2(raw)) return withBudgetInLimit(raw);
  if (!isV1(raw)) return null;
  const profile = raw.profile as Rec;
  const upgraded: unknown = {
    ...raw,
    version: 2,
    profile: { ...profile, discretionaryBudgetCents: profile.impulseMonthlyAverageCents },
    autoSweep: false,
    rules: seedRules(),
  };
  return isV2(upgraded) ? withBudgetInLimit(upgraded) : null;
}

/** Saved state when valid (v1 is migrated), else a fresh seed. Never throws. */
export function loadState(storage: Pick<Storage, 'getItem'> | null, now: Date): AppState {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (raw) {
      const state = migrateState(JSON.parse(raw));
      if (state) return state;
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
