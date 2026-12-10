import { beforeEach, describe, expect, test } from 'vitest';
import { computeModel } from '../lib/finance';
import { formatMoney } from '../lib/money';
import { createSeedState } from '../lib/seed';
import { createAppStore } from './store';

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
});
