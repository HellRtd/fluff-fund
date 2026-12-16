import { describe, expect, test } from 'vitest';
import {
  applyDeposit,
  clampAllocation,
  computeModel,
  daysFaster,
  deriveShortName,
  interestThisMonthCents,
  totalInterestThisMonthCents,
  planDeposit,
  trimAllocations,
} from './finance';
import { formatDate } from './dates';
import { createSeedState } from './seed';

const now = new Date(2026, 11, 10, 12);
const s = createSeedState(now);

describe('finance engine', () => {
  test('seed model', () => {
    const m = computeModel(s, now);
    expect(m.surplusCents).toBe(23882100);
    expect(m.allocatedCents).toBe(20800000);
    expect(m.leftoverCents).toBe(3082100);
    expect(m.velocityCents).toBe(23882100);
    expect(m.totalSavedCents).toBe(794700000);
    expect(m.safeToSpendCents).toBe(48000000);
    const leica = m.goals.find((g) => g.goal.id === 'leica')!;
    expect(leica.rateCents).toBe(7082100);
    expect(leica.etaDays).toBeCloseTo(70.912, 2);
    expect(formatDate(leica.etaDate!)).toBe('19 Feb 2027');
    expect(m.goals.find((g) => g.goal.id === 'op1')!.etaDays).toBeCloseTo(574.919, 2);
  });
  test('daysFaster: recurring adds to leftover, impulse is a one-time lump', () => {
    expect(daysFaster(s, 'gym', now)).toBe(15);
    expect(daysFaster(s, 'daraz', now)).toBe(18);
  });
  test('planDeposit draws own vault first, then buffer when own vault is sealed', () => {
    expect(planDeposit(s, 'leica', 5000000)).toEqual({ amountCents: 5000000, draws: [{ vaultId: 'fixed-deposit', cents: 5000000 }] });
    expect(planDeposit(s, 'tokyo', 5000000)!.draws).toEqual([{ vaultId: 'buffer', cents: 5000000 }]);
  });
  test('planDeposit caps at remaining and splits across vaults', () => {
    const near = { ...s, goals: s.goals.map((g) => (g.id === 'embody' ? { ...g, savedCents: 77200000 } : g)) };
    expect(planDeposit(near, 'embody', 5000000)!.amountCents).toBe(800000);
    const poor = { ...s, vaults: s.vaults.map((v) => (v.id === 'fixed-deposit' ? { ...v, freeCashCents: 2000000 } : v)) };
    expect(planDeposit(poor, 'leica', 5000000)!.draws).toEqual([
      { vaultId: 'fixed-deposit', cents: 2000000 },
      { vaultId: 'buffer', cents: 3000000 },
    ]);
  });
  test('planDeposit returns null when safe-to-spend is short', () => {
    const broke = { ...s, vaults: s.vaults.map((v) => ({ ...v, freeCashCents: v.sealed ? v.freeCashCents : 0 })) };
    expect(planDeposit(broke, 'leica', 1000000)).toBeNull();
  });
  test('funding the primary clears it and releases allocation', () => {
    const almost = { ...s, goals: s.goals.map((g) => (g.id === 'leica' ? { ...g, savedCents: 214900000 } : g)) };
    const after = applyDeposit(almost, 'leica', planDeposit(almost, 'leica', 1000000)!);
    expect(after.primaryGoalId).toBeNull();
    expect(after.goals.find((g) => g.id === 'leica')!.allocationCents).toBe(0);
  });
  test('no primary: velocity equals allocated and daysFaster is null', () => {
    const np = { ...s, primaryGoalId: null };
    const m = computeModel(np, now);
    expect(m.velocityCents).toBe(20800000);
    expect(daysFaster(np, 'gym', now)).toBeNull();
  });
  test('clampAllocation never exceeds current plus leftover', () => {
    expect(clampAllocation(s, 'tokyo', 999999999)).toBe(9500000);
    expect(clampAllocation(s, 'tokyo', 6120000)).toBe(6100000);
    expect(clampAllocation(s, 'tokyo', -5)).toBe(0);
  });
  test('trimAllocations scales down to fit and floors to Rs 1,000 steps', () => {
    expect(trimAllocations(s.goals, 20000000).map((g) => g.allocationCents)).toEqual([3800000, 6200000, 5700000, 2400000, 1700000]);
  });
  test('interest accrues by seconds elapsed this month', () => {
    expect(interestThisMonthCents(553700000, 850, new Date(2026, 11, 11))).toBeCloseTo(1289438.356, 2);
  });
  test('deriveShortName takes two words, max 14 characters', () => {
    expect(deriveShortName('Fellow Ode Brew Kit')).toBe('Fellow Ode');
    expect(deriveShortName('Extraordinarily Longword')).toBe('Extraordinaril');
  });
});

test('totalInterestThisMonthCents sums each vault', () => {
  const at = new Date(2026, 11, 10, 12);
  const totals = computeModel(s, at).vaultTotals;
  const sum = s.vaults.reduce((acc, v) => acc + interestThisMonthCents(totals[v.id]!, v.apyBps, at), 0);
  expect(sum).toBeGreaterThan(0);
  expect(totalInterestThisMonthCents(s.vaults, totals, at)).toBe(sum);
});
