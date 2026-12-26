import { describe, expect, test } from 'vitest';
import { formatMoney } from './money';
import { createSeedState } from './seed';
import type { AppState, NewGoalInput } from './types';
import { centsToRupeeText, parseRupeesToCents, validateGoalEdit, validateNewGoal } from './validation';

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

describe('centsToRupeeText', () => {
  test('is the text parseRupeesToCents reads back', () => {
    expect(centsToRupeeText(215000000)).toBe('2,150,000');
    expect(centsToRupeeText(9500050)).toBe('95,000.50');
    for (const cents of [100, 9500050, 215000000]) expect(parseRupeesToCents(centsToRupeeText(cents))).toBe(cents);
  });
});

describe('validateGoalEdit', () => {
  const seed = createSeedState(new Date(2026, 11, 10, 12));
  const withGoal = (id: string, patch: object): AppState => ({ ...seed, goals: seed.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)) });

  test('a valid edit has no errors', () => {
    expect(validateGoalEdit({}, 'leica', seed)).toEqual({});
    expect(validateGoalEdit({ name: 'Leica M11', category: 'Studio', targetCents: 250000000, vaultId: 'money-market' }, 'leica', seed)).toEqual({});
  });

  test('name, category and price follow the new goal rules', () => {
    expect(validateGoalEdit({ name: ' ', category: '', targetCents: Number.NaN }, 'leica', seed)).toEqual({
      name: 'Give it a name.',
      category: 'Pick a category or type your own.',
      targetCents: 'Enter a price above Rs 0.',
    });
  });

  test('the target stays at or above the savings', () => {
    expect(validateGoalEdit({ targetCents: 198500000 }, 'leica', seed)).toEqual({});
    expect(validateGoalEdit({ targetCents: 198499999 }, 'leica', seed).targetCents).toBe(`Enter ${formatMoney(198500000)} or more. That much is already saved.`);
    const odd = withGoal('leica', { savedCents: 100040 });
    expect(validateGoalEdit({ targetCents: 100000 }, 'leica', odd).targetCents).toBe(`Enter ${formatMoney(100040, { decimals: 2 })} or more. That much is already saved.`);
  });

  test('a funded goal reopens only while fewer than 8 goals are active', () => {
    const full: AppState = {
      ...withGoal('leica', { savedCents: 215000000 }),
      goals: [
        { ...seed.goals[0]!, savedCents: 215000000 },
        ...Array.from({ length: 8 }, (_, i) => ({ ...seed.goals[1]!, id: `g${i}` })),
      ],
    };
    expect(validateGoalEdit({ targetCents: 220000000 }, 'leica', full).targetCents).toBe('You can hold 8 goals at once. Purchase or delete one first.');
    expect(validateGoalEdit({ name: 'Leica' }, 'leica', full)).toEqual({});
    expect(validateGoalEdit({ targetCents: 330000000 }, 'g1', full)).toEqual({});
  });

  test('savings do not leave a sealed vault, and the new vault must exist', () => {
    expect(validateGoalEdit({ vaultId: 'buffer' }, 'tokyo', seed).vaultId).toBe('Break the seal on Treasury Bill Ladder first. It holds this goal’s savings.');
    expect(validateGoalEdit({ vaultId: 'buffer' }, 'tokyo', withGoal('tokyo', { savedCents: 0 }))).toEqual({});
    expect(validateGoalEdit({ vaultId: 't-bills' }, 'tokyo', seed)).toEqual({});
    expect(validateGoalEdit({ vaultId: 'nope' }, 'leica', seed).vaultId).toBe('Choose a vault.');
  });
});
