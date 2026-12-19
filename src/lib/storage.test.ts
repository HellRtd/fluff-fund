import { describe, expect, test } from 'vitest';
import { createSeedState } from './seed';
import {
  isLinked,
  LINKED_KEY,
  loadState,
  markLinked,
  MAX_STORED_CENTS,
  migrateState,
  readLocalState,
  saveState,
  STORAGE_KEY,
} from './storage';

const now = new Date('2026-12-10T09:00:00Z');
const s = createSeedState(now);

describe('storage', () => {
  test('round-trips state', () => {
    const mem = new Map<string, string>();
    const fake = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    const s = { ...createSeedState(now), primaryGoalId: 'tokyo' };
    saveState(fake, s);
    expect(loadState(fake, now)).toEqual(s);
  });

  test('missing, corrupt or wrong-version data reseeds', () => {
    expect(loadState({ getItem: () => null }, now).primaryGoalId).toBe('leica');
    expect(loadState({ getItem: () => '{not json' }, now).goals).toHaveLength(5);
    expect(loadState({ getItem: () => JSON.stringify({ version: 0 }) }, now).version).toBe(2);
  });

  test('null storage and throwing storage never throw', () => {
    expect(() => loadState(null, now)).not.toThrow();
    expect(() =>
      saveState(
        {
          setItem: () => {
            throw new Error('QuotaExceeded');
          },
        },
        createSeedState(now),
      ),
    ).not.toThrow();
    expect(() =>
      loadState(
        {
          getItem: () => {
            throw new Error('denied');
          },
        },
        now,
      ),
    ).not.toThrow();
  });
  test('migrates v1 to v2', () => {
    const { discretionaryBudgetCents, ...profile } = s.profile;
    const v1 = { ...s, version: 1, profile } as Record<string, unknown>;
    delete v1.autoSweep; delete v1.rules;
    const m = migrateState(JSON.parse(JSON.stringify(v1)))!;
    expect(m.version).toBe(2); expect(m.profile.discretionaryBudgetCents).toBe(9500000);
    expect(m.autoSweep).toBe(false); expect(m.rules.map(r => r.id)).toEqual(['skip-dining', 'roundup-impulse']);
  });
  test('rejects malformed v2 fields', () => {
    const bad = (patch: object) => migrateState(JSON.parse(JSON.stringify({ ...s, ...patch })));
    expect(bad({ primaryGoalId: 7 })).toBeNull();
    expect(bad({ redirectedIds: [1] })).toBeNull();
    expect(bad({ goals: [{ ...s.goals[0], savedCents: 'x' }] })).toBeNull();
    expect(bad({ rules: [{ ...s.rules[0], kind: 'boost' }] })).toBeNull();
    expect(bad({ profile: { ...s.profile, netIncomeCents: null } })).toBeNull();
    expect(migrateState(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });
  test('rejects negative cents and a corrupt rules array', () => {
    const bad = (patch: object) => migrateState(JSON.parse(JSON.stringify({ ...s, ...patch })));
    expect(bad({ profile: { ...s.profile, discretionaryBudgetCents: -5000000 } })).toBeNull();
    expect(bad({ goals: [{ ...s.goals[0], savedCents: -1 }] })).toBeNull();
    expect(bad({ rules: { 0: s.rules[0] } })).toBeNull();
  });
  test('rejects cents above MAX_STORED_CENTS, the bound firestore.rules holds, and accepts the bound', () => {
    const load = (patch: object) => migrateState(JSON.parse(JSON.stringify({ ...s, ...patch })));
    expect(MAX_STORED_CENTS).toBe(1_000_000_000_000);
    expect(load({ goals: [{ ...s.goals[0], targetCents: MAX_STORED_CENTS + 1 }] })).toBeNull();
    expect(load({ goals: [{ ...s.goals[0], allocationCents: MAX_STORED_CENTS + 1 }] })).toBeNull();
    expect(load({ vaults: [{ ...s.vaults[0], freeCashCents: MAX_STORED_CENTS + 1 }] })).toBeNull();
    expect(load({ profile: { ...s.profile, netIncomeCents: MAX_STORED_CENTS + 1 } })).toBeNull();
    expect(load({ goals: [{ ...s.goals[0], targetCents: MAX_STORED_CENTS }] })!.goals[0]!.targetCents).toBe(MAX_STORED_CENTS);
  });
  test('a stored budget above its limit loads clamped to it', () => {
    const m = migrateState(JSON.parse(JSON.stringify({ ...s, profile: { ...s.profile, discretionaryBudgetCents: 50000000 } })))!;
    expect(m.profile.discretionaryBudgetCents).toBe(12582100);
  });
});

describe('the browser copy and the linked flag', () => {
  const memory = (entries: Record<string, string> = {}) => {
    const mem = new Map(Object.entries(entries));
    return { mem, getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  };

  test('readLocalState returns the saved state, migrated, or null', () => {
    const saved = { ...createSeedState(now), primaryGoalId: 'tokyo' };
    expect(readLocalState(memory({ [STORAGE_KEY]: JSON.stringify(saved) }))).toEqual(saved);
    const { discretionaryBudgetCents: _budget, ...profile } = s.profile;
    expect(readLocalState(memory({ [STORAGE_KEY]: JSON.stringify({ ...s, version: 1, profile }) }))?.version).toBe(2);
  });

  test('readLocalState is null when the copy is absent, corrupt, invalid or unreadable', () => {
    expect(readLocalState(memory())).toBeNull();
    expect(readLocalState(memory({ [STORAGE_KEY]: '{not json' }))).toBeNull();
    expect(readLocalState(memory({ [STORAGE_KEY]: JSON.stringify({ version: 0 }) }))).toBeNull();
    expect(readLocalState(null)).toBeNull();
    expect(
      readLocalState({
        getItem: () => {
          throw new Error('denied');
        },
      }),
    ).toBeNull();
  });

  test('markLinked sets linked@1 to 1 and leaves the copy alone', () => {
    const copy = JSON.stringify(s);
    const store = memory({ [STORAGE_KEY]: copy });
    expect(isLinked(store)).toBe(false);
    markLinked(store);
    expect(store.mem.get(LINKED_KEY)).toBe('1');
    expect(LINKED_KEY).toBe('fluff-fund/linked@1');
    expect(isLinked(store)).toBe(true);
    expect(store.mem.get(STORAGE_KEY)).toBe(copy);
  });

  test('a blocked store reads as not linked and never throws', () => {
    const blocked = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(isLinked(blocked)).toBe(false);
    expect(() => markLinked(blocked)).not.toThrow();
    expect(isLinked(null)).toBe(false);
  });
});
