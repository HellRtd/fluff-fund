import { describe, expect, test } from 'vitest';
import { applyDeposit, planDeposit } from './finance';
import { createSeedState } from './seed';
import { purchaseGoal, removeGoal } from './transitions';
import type { AppState } from './types';
import { planUndo, showsChange, type UndoOutcome, type UndoRecord } from './undo';

const seed = createSeedState(new Date(2026, 11, 10, 12));
const goal = (s: AppState, id: string) => s.goals.find((g) => g.id === id)!;
const vault = (s: AppState, id: string) => s.vaults.find((v) => v.id === id)!;
const withAllocation = (s: AppState, id: string, cents: number): AppState => ({
  ...s,
  goals: s.goals.map((g) => (g.id === id ? { ...g, allocationCents: cents } : g)),
});
const deposit = (s: AppState, id: string, cents: number) => applyDeposit(s, id, planDeposit(s, id, cents)!);
const stateOf = (outcome: UndoOutcome): AppState => {
  if ('refused' in outcome) throw new Error('Undo refused');
  return outcome.state;
};

describe('planUndo', () => {
  const allocation: UndoRecord = {
    before: seed,
    after: withAllocation(seed, 'leica', 5_000_000),
    area: 'goals',
    kind: 'edit',
    text: 'set Leica Q3 to Rs 50,000 a month.',
  };

  test('undo of an allocation change restores the old value when nothing changed since', () => {
    expect(stateOf(planUndo(allocation, structuredClone(allocation.after)))).toEqual(seed);
  });

  test("undo of an allocation change keeps the other person's change to another goal", () => {
    const current = withAllocation(allocation.after, 'tokyo', 7_000_000);
    const undone = stateOf(planUndo(allocation, current));
    expect(goal(undone, 'leica').allocationCents).toBe(4_000_000);
    expect(goal(undone, 'tokyo').allocationCents).toBe(7_000_000);
  });

  test("undo of an allocation change is refused after the other person changed that goal's allocation", () => {
    expect(planUndo(allocation, withAllocation(allocation.after, 'leica', 6_000_000))).toEqual({ refused: true });
  });

  test('undo of a Rs 5,000 deposit after another Rs 3,000 deposit to Leica returns only its own cents', () => {
    const record: UndoRecord = {
      before: seed,
      after: deposit(seed, 'leica', 500_000),
      area: 'deposits',
      kind: 'move',
      text: 'added Rs 5,000 to Leica Q3.',
    };
    const current = deposit(record.after, 'leica', 300_000);
    const undone = stateOf(planUndo(record, current));
    expect(goal(undone, 'leica').savedCents).toBe(goal(seed, 'leica').savedCents + 300_000);
    expect(vault(undone, 'fixed-deposit').freeCashCents).toBe(vault(current, 'fixed-deposit').freeCashCents + 500_000);
  });

  const deleted: UndoRecord = { before: seed, after: removeGoal(seed, 'leica')!, area: 'goals', kind: 'move', text: 'deleted Leica Q3.' };

  test('undo of deleting Leica recreates it and takes its savings back from fixed-deposit', () => {
    // The other person deposits Rs 3,000 to Reserve from fixed-deposit in between.
    const current = deposit(deleted.after, 'reserve', 300_000);
    const undone = stateOf(planUndo(deleted, current));
    expect(undone.goals.map((g) => g.id)).toEqual(seed.goals.map((g) => g.id));
    expect(goal(undone, 'leica')).toEqual(goal(seed, 'leica'));
    expect(goal(undone, 'reserve').savedCents).toBe(goal(seed, 'reserve').savedCents + 300_000);
    expect(vault(undone, 'fixed-deposit').freeCashCents).toBe(
      vault(current, 'fixed-deposit').freeCashCents - goal(seed, 'leica').savedCents,
    );
    expect(undone.primaryGoalId).toBe('leica');
  });

  test("that undo is refused when fixed-deposit no longer holds Leica's savings", () => {
    // Rs 720,000 to Reserve leaves fixed-deposit with Rs 1,385,000, under Leica's Rs 1,985,000.
    const current = deposit(deleted.after, 'reserve', 72_000_000);
    expect(vault(current, 'fixed-deposit').freeCashCents).toBeLessThan(goal(seed, 'leica').savedCents);
    expect(planUndo(deleted, current)).toEqual({ refused: true });
  });

  test('a move leaves a field the other person changed since, and never refuses for it', () => {
    const current = { ...deleted.after, primaryGoalId: 'tokyo' };
    const undone = stateOf(planUndo(deleted, current));
    expect(undone.primaryGoalId).toBe('tokyo');
    expect(goal(undone, 'leica').savedCents).toBe(goal(seed, 'leica').savedCents);
  });

  test('undo of a purchase recreates the goal with its savings', () => {
    const record: UndoRecord = { before: seed, after: purchaseGoal(seed, 'embody')!, area: 'goals', kind: 'spend', text: 'marked Embody purchased.' };
    const current = withAllocation(record.after, 'tokyo', 7_000_000);
    const undone = stateOf(planUndo(record, current));
    expect(goal(undone, 'embody')).toEqual(goal(seed, 'embody'));
    expect(undone.goals.map((g) => g.id)).toEqual(seed.goals.map((g) => g.id));
    expect(goal(undone, 'tokyo').allocationCents).toBe(7_000_000);
  });

  test('undo of a deleted rule is refused when a rule with its id exists again', () => {
    const record: UndoRecord = {
      before: seed,
      after: { ...seed, rules: seed.rules.filter((r) => r.id !== 'skip-dining') },
      area: 'rules',
      kind: 'edit',
      text: 'deleted the rule Skip a food delivery.',
    };
    expect(stateOf(planUndo(record, { ...record.after, autoSweep: true })).rules).toEqual(seed.rules);
    expect(planUndo(record, { ...record.after, rules: [...record.after.rules, { ...seed.rules[0]!, label: 'Skip lunch' }] })).toEqual({
      refused: true,
    });
  });
});

describe('showsChange', () => {
  const after = removeGoal(withAllocation(seed, 'tokyo', 7_000_000), 'embody')!;

  test('a state shows a change while every field the change wrote holds there', () => {
    expect(showsChange(seed, after, structuredClone(after))).toBe(true);
    expect(showsChange(seed, after, { ...after, autoSweep: true })).toBe(true);
  });

  test('a state that lacks a written field, or has a deleted item back, does not show it', () => {
    expect(showsChange(seed, after, seed)).toBe(false);
    expect(showsChange(seed, after, withAllocation(after, 'tokyo', 6_000_000))).toBe(false);
    expect(showsChange(seed, after, { ...after, goals: [...after.goals, goal(seed, 'embody')] })).toBe(false);
  });
});
