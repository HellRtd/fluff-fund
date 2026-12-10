import { describe, expect, test } from 'vitest';
import { formatMoney } from './money';
import type { NewGoalInput } from './types';
import { parseRupeesToCents, validateNewGoal } from './validation';

const ctx = { safeToSpendCents: 48000000, leftoverCents: 3082100, activeGoalCount: 5 };
const ok: NewGoalInput = {
  name: 'Fellow Ode',
  category: 'Home',
  targetCents: 9500000,
  startingCents: 0,
  vaultId: 'fixed-deposit',
  allocationCents: 1000000,
  makePrimary: false,
};

describe('validateNewGoal', () => {
  test('brief cases', () => {
    expect(validateNewGoal(ok, ctx)).toEqual({});
    expect(validateNewGoal({ ...ok, name: '  ' }, ctx).name).toBe('Give it a name.');
    expect(validateNewGoal({ ...ok, name: 'x'.repeat(41) }, ctx).name).toBe('Keep it under 40 characters.');
    expect(validateNewGoal({ ...ok, targetCents: 0 }, ctx).targetCents).toBe('Enter a price above Rs 0.');
    expect(validateNewGoal({ ...ok, targetCents: 10000000001 }, ctx).targetCents).toBe(`Keep it under ${formatMoney(10000000000)}.`);
    expect(validateNewGoal({ ...ok, startingCents: ok.targetCents + 1 }, ctx).startingCents).toBe('Can’t start above the target.');
    expect(validateNewGoal({ ...ok, startingCents: 60000000, targetCents: 90000000 }, ctx).startingCents).toBe(`Only ${formatMoney(48000000)} is safe to spend.`);
    expect(validateNewGoal({ ...ok, allocationCents: 5000000 }, ctx).allocationCents).toBe(`Only ${formatMoney(3082100)} of surplus is unassigned.`);
    expect(validateNewGoal(ok, { ...ctx, activeGoalCount: 8 }).form).toBe('You can hold 8 goals at once. Purchase or delete one first.');
  });

  test('edges', () => {
    expect(validateNewGoal({ ...ok, name: 'x'.repeat(40) }, ctx)).toEqual({});
    expect(validateNewGoal({ ...ok, targetCents: 10000000000 }, ctx)).toEqual({});
    expect(validateNewGoal({ ...ok, targetCents: Number.NaN }, ctx).targetCents).toBe('Enter a price above Rs 0.');
    expect(validateNewGoal({ ...ok, startingCents: Number.NaN }, ctx).startingCents).toBe('Enter an amount in rupees, or 0.');
    expect(validateNewGoal({ ...ok, category: ' ' }, ctx).category).toBe('Pick a category or type your own.');
    expect(validateNewGoal({ ...ok, allocationCents: 0 }, { ...ctx, leftoverCents: -500 })).toEqual({});
  });
});

describe('parseRupeesToCents', () => {
  test('rupee text to cents', () => {
    expect(parseRupeesToCents('95000')).toBe(9500000);
    expect(parseRupeesToCents('95,000.5')).toBe(9500050);
    expect(parseRupeesToCents(' 1 250 ')).toBe(125000);
    expect(parseRupeesToCents('')).toBe(Number.NaN);
    expect(parseRupeesToCents('12abc')).toBe(Number.NaN);
    expect(parseRupeesToCents('1.234')).toBe(Number.NaN);
  });
});
