import { expect, test } from 'vitest';
import { createSeedState } from './seed';
import { tradeoffDonors } from './tradeoff';
import type { NewRuleInput } from './rules';
import type { NewGoalInput } from './types';
import {
  assignUnassignedTo,
  createGoal,
  createRule,
  editGoal,
  moveAllocation,
  purchaseGoal,
  removeGoal,
  setPrimaryGoal,
  toggleRedirectItem,
} from './transitions';

const now = new Date(2026, 11, 10, 12);
const seed = createSeedState(now);

const goalInput = (name: string): NewGoalInput => ({
  name,
  category: 'Workspace',
  targetCents: 10_000_000,
  startingCents: 0,
  vaultId: 'buffer',
  allocationCents: 0,
  makePrimary: false,
});

const ruleInput = (label: string): NewRuleInput => ({
  kind: 'skip',
  merchant: 'PickMe Food',
  amountCents: 50_000,
  targetVaultId: null,
  label,
});

test('removeGoal returns saved money to the goal vault and clears the primary', () => {
  const next = removeGoal(seed, 'leica')!;
  expect(next.goals.some((g) => g.id === 'leica')).toBe(false);
  expect(next.vaults.find((v) => v.id === 'fixed-deposit')!.freeCashCents).toBe(12_000_000 + 198_500_000);
  expect(next.primaryGoalId).toBeNull();
});

test('removeGoal refuses an unknown goal', () => {
  expect(removeGoal(seed, 'nope')).toBeNull();
});

test('purchaseGoal removes the goal and its money', () => {
  const next = purchaseGoal(seed, 'leica')!;
  expect(next.goals.some((g) => g.id === 'leica')).toBe(false);
  expect(next.vaults.find((v) => v.id === 'fixed-deposit')!.freeCashCents).toBe(12_000_000);
  expect(next.primaryGoalId).toBeNull();
});

test('setPrimaryGoal refuses a funded goal and clears on null', () => {
  const funded = { ...seed, goals: seed.goals.map((g) => (g.id === 'embody' ? { ...g, savedCents: g.targetCents } : g)) };
  expect(setPrimaryGoal(funded, 'embody')).toBeNull();
  expect(setPrimaryGoal(seed, null)!.primaryGoalId).toBeNull();
});

test('setPrimaryGoal clears when given the current primary and sets another goal', () => {
  expect(setPrimaryGoal(seed, 'leica')!.primaryGoalId).toBeNull();
  expect(setPrimaryGoal(seed, 'tokyo')!.primaryGoalId).toBe('tokyo');
  expect(setPrimaryGoal(seed, 'nope')).toBeNull();
});

test('toggleRedirectItem refuses to redirect with no primary', () => {
  expect(toggleRedirectItem({ ...seed, primaryGoalId: null }, 'gym')).toBeNull();
});

test('toggleRedirectItem trims allocations when an un-redirect shrinks the surplus', () => {
  const on = toggleRedirectItem(seed, 'gym')!.state; // surplus becomes Rs 257,321
  const full = { ...on, goals: on.goals.map((g) => (g.id === 'leica' ? { ...g, allocationCents: 8_900_000 } : g)) }; // allocations Rs 257,000
  const off = toggleRedirectItem(full, 'gym')!;
  expect(off.trimmed).toBe(true);
  const total = off.state.goals.reduce((s, g) => s + g.allocationCents, 0);
  expect(total).toBeLessThanOrEqual(23_882_100);
  expect(off.state.goals.every((g) => g.allocationCents % 100_000 === 0)).toBe(true);
});

test('createGoal stops at 8 active goals and suffixes a repeated name', () => {
  const first = createGoal(seed, goalInput('Desk'), now)!;
  expect(first.id).toBe('desk');
  const second = createGoal(first.state, goalInput('Desk'), now)!;
  expect(second.id).toBe('desk-2');
  const third = createGoal(second.state, goalInput('Lamp'), now)!;
  expect(third.state.goals.filter((g) => g.savedCents < g.targetCents)).toHaveLength(8);
  expect(createGoal(third.state, goalInput('Chair'), now)).toBeNull();
});

test('assignUnassignedTo adds the positive leftover to the goal allocation', () => {
  const freed = { ...seed, goals: seed.goals.map((g) => (g.id === 'op1' ? { ...g, allocationCents: 0 } : g)) };
  const result = assignUnassignedTo(freed, 'leica', now)!;
  expect(result.cents).toBeGreaterThan(0);
  const before = freed.goals.find((g) => g.id === 'leica')!.allocationCents;
  expect(result.state.goals.find((g) => g.id === 'leica')!.allocationCents).toBe(before + result.cents);
});

test('moveAllocation refuses a pull larger than the donor allocation', () => {
  const donor = tradeoffDonors(seed, 'leica')[0]!;
  const cap = seed.goals.find((g) => g.id === donor)!.allocationCents;
  expect(moveAllocation(seed, 'leica', donor, cap + 1)).toBeNull();
  expect(moveAllocation(seed, 'leica', donor, cap)).not.toBeNull();
});

test('createRule refuses a ninth rule', () => {
  let state = seed;
  for (let n = 1; n <= 6; n++) {
    const made = createRule(state, ruleInput(`Skip ${n}`))!;
    expect(made.id).toBe(`rule-skip-${n}`);
    state = made.state;
  }
  expect(state.rules).toHaveLength(8);
  expect(createRule(state, ruleInput('Skip 7'))).toBeNull();
});

test('editGoal changes only the fields given and keeps the id, savings and allocation', () => {
  const before = seed.goals.find((g) => g.id === 'leica')!;
  const next = editGoal(seed, 'leica', { name: '  Leica M11 Body ', targetCents: 250_000_000 })!;
  expect(next.goals.find((g) => g.id === 'leica')).toEqual({ ...before, name: 'Leica M11 Body', shortName: 'Leica M11', targetCents: 250_000_000 });
  expect(next.goals.filter((g) => g.id !== 'leica')).toEqual(seed.goals.filter((g) => g.id !== 'leica'));
  expect(next.vaults).toBe(seed.vaults);
});

test('editGoal keeps the short name while the name stays', () => {
  const next = editGoal(seed, 'embody', { name: 'Herman Miller Embody', category: 'Home' })!;
  expect(next.goals.find((g) => g.id === 'embody')).toMatchObject({ shortName: 'Embody', category: 'Home' });
});

test('editGoal refuses an unknown goal, an invalid field and an edit that changes nothing', () => {
  expect(editGoal(seed, 'nope', { name: 'X' })).toBeNull();
  expect(editGoal(seed, 'leica', { name: ' ' })).toBeNull();
  expect(editGoal(seed, 'leica', { targetCents: 100 })).toBeNull();
  expect(editGoal(seed, 'leica', {})).toBeNull();
  expect(editGoal(seed, 'leica', { name: 'Leica Q3 Camera' })).toBeNull();
});
