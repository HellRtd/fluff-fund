import { describe, expect, test } from 'vitest';
import { createSeedState } from './seed';
import { loadState, migrateState, saveState } from './storage';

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
  test('a stored budget above its limit loads clamped to it', () => {
    const m = migrateState(JSON.parse(JSON.stringify({ ...s, profile: { ...s.profile, discretionaryBudgetCents: 50000000 } })))!;
    expect(m.profile.discretionaryBudgetCents).toBe(12582100);
  });
});
