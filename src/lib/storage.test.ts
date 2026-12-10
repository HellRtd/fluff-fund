import { describe, expect, test } from 'vitest';
import { createSeedState } from './seed';
import { loadState, saveState } from './storage';

const now = new Date('2026-12-10T09:00:00Z');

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
    expect(loadState({ getItem: () => JSON.stringify({ version: 0 }) }, now).version).toBe(1);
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
});
