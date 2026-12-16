import { expect, test } from 'vitest';
import { createSeedState } from '../lib/seed';
import { modelFor } from './model';

const seed = createSeedState(new Date(2026, 11, 10, 12));

test('modelFor returns the cached model for the same data and day', () => {
  expect(modelFor(seed, new Date(2026, 11, 10, 9))).toBe(modelFor(seed, new Date(2026, 11, 10, 18)));
});

test('modelFor recomputes on a new day and for new data', () => {
  const a = modelFor(seed, new Date(2026, 11, 10, 9));
  expect(modelFor(seed, new Date(2026, 11, 11, 9))).not.toBe(a);
  expect(modelFor({ ...seed }, new Date(2026, 11, 11, 9))).not.toBe(a);
});
