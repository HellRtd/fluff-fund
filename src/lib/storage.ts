import { withBudgetInLimit } from './router';
import { createSeedState, seedRules } from './seed';
import type { AppState } from './types';

export const STORAGE_KEY = 'fluff-fund/state@1';
/** Set to '1' once the owner's first sign-in in this browser has decided between its copy and the fund. */
export const LINKED_KEY = 'fluff-fund/linked@1';

type Rec = Record<string, unknown>;

const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
/**
 * The largest stored amount, Rs 10,000,000,000. `isCents` in firestore.rules holds the same bound, so a
 * value the rules accept always loads here, and every sum of stored cents stays a safe integer.
 */
export const MAX_STORED_CENTS = 1_000_000_000_000;

/** Every stored amount is a whole number of cents from 0 to MAX_STORED_CENTS. */
const isCents = (v: unknown): v is number =>
  Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) <= MAX_STORED_CENTS;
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

/** This browser's saved copy when valid (v1 is migrated), else null. Never throws. */
export function readLocalState(storage: Pick<Storage, 'getItem'> | null): AppState | null {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    return raw ? migrateState(JSON.parse(raw)) : null;
  } catch {
    // Corrupt or unreadable: no copy.
    return null;
  }
}

/** Saved state when valid (v1 is migrated), else a fresh seed. Never throws. */
export function loadState(storage: Pick<Storage, 'getItem'> | null, now: Date): AppState {
  return readLocalState(storage) ?? createSeedState(now);
}

/** True once this browser's copy and the shared fund were linked. Blocked storage reads as false. */
export function isLinked(storage: Pick<Storage, 'getItem'> | null): boolean {
  try {
    return storage?.getItem(LINKED_KEY) === '1';
  } catch {
    return false;
  }
}

/** Records the link. A full or blocked store is ignored: the owner is asked again next time. */
export function markLinked(storage: Pick<Storage, 'setItem'> | null): void {
  try {
    storage?.setItem(LINKED_KEY, '1');
  } catch {
    // Quota or privacy mode.
  }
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
