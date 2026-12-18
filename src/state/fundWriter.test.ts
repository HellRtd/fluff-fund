import { describe, expect, test } from 'vitest';
import { applyDeposit, planDeposit } from '../lib/finance';
import { createSeedState } from '../lib/seed';
import { nullWriter, type ChangeMeta, type TransactPlan } from './fundWriter';

const seed = createSeedState(new Date(2026, 11, 10, 12));
const meta: ChangeMeta = { area: 'deposits', kind: 'move', text: 'added Rs 5,000 to Leica Q3.', subject: 'quickFund:leica' };
const quickFund =
  (cents: number): TransactPlan =>
  (current) => {
    const plan = planDeposit(current, 'leica', cents);
    return plan ? { state: applyDeposit(current, 'leica', plan), meta } : null;
  };

describe('nullWriter', () => {
  test('commit and flush resolve ok', async () => {
    expect(await nullWriter.commit(seed, seed, meta)).toEqual({ ok: true });
    await expect(nullWriter.flush()).resolves.toBeUndefined();
  });

  test('transact runs the plan on the local state', async () => {
    const result = await nullWriter.transact(quickFund(500000), seed);
    expect(result).toEqual({ ok: true, state: applyDeposit(seed, 'leica', planDeposit(seed, 'leica', 500000)!), meta });
  });

  test("transact returns 'refused' when the plan refuses", async () => {
    const drained = { ...seed, vaults: seed.vaults.map((v) => ({ ...v, freeCashCents: 0 })) };
    expect(await nullWriter.transact(quickFund(500000), drained)).toEqual({ ok: false, reason: 'refused' });
  });
});
