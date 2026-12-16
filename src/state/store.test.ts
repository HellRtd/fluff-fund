import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import * as finance from '../lib/finance';
import { applyFundedRules, computeModel } from '../lib/finance';
import { withBudgetInLimit } from '../lib/router';
import { formatMoney } from '../lib/money';
import { createSeedState } from '../lib/seed';
import { createAppStore } from './store';
import { today } from './clock';
import { modelFor } from './model';

const now = new Date(2026, 11, 10, 12);
let st: ReturnType<typeof createAppStore>;
beforeEach(() => {
  st = createAppStore(createSeedState(now));
});

describe('app store', () => {
  test('quickFund stops at zero safe-to-spend', () => {
    let n = 0;
    while (st.getState().quickFund('reserve', 5000000)) n++;
    expect(n).toBeGreaterThan(0);
    expect(st.getState().data.vaults.every((v) => v.freeCashCents >= 0)).toBe(true);
    expect(computeModel(st.getState().data, now).safeToSpendCents).toBeLessThan(5000000);
  });
  test('setAllocation clamps when leftover is nearly zero', () => {
    expect(st.getState().setAllocation('tokyo', 9500000)).toBe(9500000);
    expect(st.getState().setAllocation('op1', 5000000)).toBe(1800000);
  });
  test('un-redirecting below allocations trims and toasts', () => {
    st.getState().toggleRedirect('wine');
    st.getState().setAllocation('tokyo', 10800000);
    st.getState().toggleRedirect('wine');
    const m = computeModel(st.getState().data, now);
    expect(m.allocatedCents).toBeLessThanOrEqual(m.surplusCents);
    expect(st.getState().toasts.at(-1)!.text).toBe('Allocations trimmed to fit your surplus');
  });
  test('deleteGoal returns saved money to its vault and clears primary', () => {
    st.getState().deleteGoal('leica');
    const d = st.getState().data;
    expect(d.primaryGoalId).toBeNull();
    expect(d.vaults.find((v) => v.id === 'fixed-deposit')!.freeCashCents).toBe(210500000);
  });
  test('quickFund pushes an undoable toast', () => {
    const before = st.getState().data;
    expect(st.getState().quickFund('leica', 5000000)).toBe(true);
    const t = st.getState().toasts.at(-1)!;
    expect(t.text).toBe(`Added ${formatMoney(5000000)} to Leica Q3.`);
    expect(t.undo).toBe(before);
    st.getState().undoToast(t.id);
    expect(st.getState().data).toBe(before);
    expect(st.getState().toasts.find((x) => x.id === t.id)).toBeUndefined();
  });
  test('a later change strips Undo from standing toasts; undo still works when nothing followed', () => {
    const before = st.getState().data;
    st.getState().quickFund('leica', 5000000);
    const t = st.getState().toasts.at(-1)!;
    st.getState().setDiscretionaryBudget(5000000);
    expect(st.getState().toasts.find((x) => x.id === t.id)!.undo).toBeUndefined();
    st.getState().undoToast(t.id);
    expect(st.getState().data.profile.discretionaryBudgetCents).toBe(5000000);
    st.getState().quickFund('leica', 5000000);
    const u = st.getState().toasts.at(-1)!;
    st.getState().undoToast(u.id);
    expect(st.getState().ui.announcement).toBe('Undone.');
    expect(before.goals.find((g) => g.id === 'leica')!.savedCents).toBeLessThan(
      st.getState().data.goals.find((g) => g.id === 'leica')!.savedCents,
    );
  });
  test('resetDemo bumps resetId so the canvas baseline restarts', () => {
    const id = st.getState().ui.resetId;
    st.getState().resetDemo();
    expect(st.getState().ui.resetId).toBe(id + 1);
  });
  test('addGoal refuses a ninth goal', () => {
    const input = { name: 'Fellow Ode', category: 'Home', targetCents: 9500000, startingCents: 0, vaultId: 'fixed-deposit', allocationCents: 0, makePrimary: false };
    for (let i = 0; i < 3; i++) expect(st.getState().addGoal(input)).not.toBeNull();
    expect(st.getState().addGoal(input)).toBeNull();
    const ids = st.getState().data.goals.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  test('toasts are spoken: announcement mirrors the toast and the id increments', () => {
    const before = st.getState().ui.announcementId;
    st.getState().quickFund('leica', 5000000);
    const { ui, toasts } = st.getState();
    expect(ui.announcement).toBe(toasts.at(-1)!.text);
    expect(ui.announcementId).toBeGreaterThan(before);
  });
  test('announce increments the id even for identical text', () => {
    const a = st.getState().ui.announcementId;
    st.getState().announce('x');
    st.getState().announce('x');
    expect(st.getState().ui.announcement).toBe('x');
    expect(st.getState().ui.announcementId).toBe(a + 2);
  });
  test('keeps at most three toasts', () => {
    for (let i = 0; i < 5; i++) st.getState().pushToast(`t${i}`);
    expect(st.getState().toasts.map((t) => t.text)).toEqual(['t2', 't3', 't4']);
  });
  test('setDiscretionaryBudget clamps to Rs 0 and the promised allocations', () => {
    expect(st.getState().setDiscretionaryBudget(10450000)).toBe(10500000);
    expect(st.getState().setDiscretionaryBudget(99000000)).toBe(12582100);
    expect(st.getState().data.profile.discretionaryBudgetCents).toBe(12582100);
    expect(st.getState().setDiscretionaryBudget(-5)).toBe(0);
  });
  test('un-redirecting with the budget at its max keeps the buffer within its limit', () => {
    for (const g of st.getState().data.goals) st.getState().setAllocation(g.id, 0);
    st.getState().toggleRedirect('gym');
    expect(st.getState().setDiscretionaryBudget(99000000)).toBe(35232100);
    st.getState().toggleRedirect('gym');
    const d = st.getState().data;
    expect(d.profile.discretionaryBudgetCents).toBe(33382100);
    expect(computeModel(d, now).leftoverCents).toBeGreaterThanOrEqual(0);
  });
  test('assignUnassigned gives the exact leftover, off the grid, and announces it', () => {
    st.getState().assignUnassigned('tokyo');
    const d = st.getState().data;
    expect(d.goals.find((g) => g.id === 'tokyo')!.allocationCents).toBe(9582100);
    expect(computeModel(d, now).leftoverCents).toBe(0);
    expect(st.getState().ui.announcement).toBe(`${formatMoney(3082100)} a month assigned to Tokyo.`);
    expect(st.getState().toasts).toHaveLength(0);
    st.getState().assignUnassigned('reserve');
    expect(st.getState().data.goals.find((g) => g.id === 'reserve')!.allocationCents).toBe(6000000);
  });
  test('rebalance moves the pull between goals and announces the new date', () => {
    st.getState().setAllocation('leica', 7000000);
    st.getState().rebalance('leica', 'reserve', 2500000);
    const goals = st.getState().data.goals;
    expect(goals.find((g) => g.id === 'leica')!.allocationCents).toBe(9500000);
    expect(goals.find((g) => g.id === 'reserve')!.allocationCents).toBe(3500000);
    expect(st.getState().ui.announcement).toMatch(/^Moved Rs\u00a025,000 a month from Reserve to Leica Q3\. Leica Q3 now /);
    expect(st.getState().toasts).toHaveLength(0);
    st.getState().rebalance('leica', 'op1', 9900000);
    expect(st.getState().data.goals.find((g) => g.id === 'op1')!.allocationCents).toBe(1800000);
  });
  test('restoreBackup replaces the data and Undo brings it back', () => {
    expect(st.getState().quickFund('leica', 500_000)).toBe(true);
    const before = st.getState().data;
    const seed = createSeedState(now);
    st.getState().restoreBackup(seed);
    expect(st.getState().data).toEqual(withBudgetInLimit(applyFundedRules(seed)));
    const t = st.getState().toasts.at(-1)!;
    expect(t.text).toBe('Backup restored.');
    st.getState().undoToast(t.id);
    expect(st.getState().data).toEqual(before);
  });
  test('a restore and its Undo each start a new canvas baseline; other Undos do not', () => {
    const id0 = st.getState().ui.resetId;
    st.getState().quickFund('leica', 500_000);
    st.getState().undoToast(st.getState().toasts.at(-1)!.id);
    expect(st.getState().ui.resetId).toBe(id0);
    st.getState().restoreBackup({ ...createSeedState(now), profile: { ...createSeedState(now).profile, discretionaryBudgetCents: 5_000_000 } });
    expect(st.getState().ui.resetId).toBe(id0 + 1);
    st.getState().undoToast(st.getState().toasts.at(-1)!.id);
    expect(st.getState().ui.resetId).toBe(id0 + 2);
  });
  describe('one computeModel run on the live data per action (P3)', () => {
    afterEach(() => vi.restoreAllMocks());
    // The page already holds the model for the current data; after the action it reads the new one.
    const runs = (action: () => void) => {
      modelFor(st.getState().data, today());
      const spy = vi.spyOn(finance, 'computeModel');
      action();
      modelFor(st.getState().data, today());
      return spy.mock.calls.length;
    };
    test('rebalance', () => {
      st.getState().setAllocation('leica', 7000000);
      expect(runs(() => st.getState().rebalance('leica', 'reserve', 2500000))).toBe(1);
    });
    test('assignUnassigned', () => {
      expect(runs(() => st.getState().assignUnassigned('tokyo'))).toBe(1);
    });
  });
  test('setAutoSweep persists the flag', () => {
    st.getState().setAutoSweep(true);
    expect(st.getState().data.autoSweep).toBe(true);
  });
});
