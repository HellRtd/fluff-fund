import { expect, test } from 'vitest';
import { pendingRoundUp, planTrigger, roundUpCents, validateRule } from './rules';
import { createSeedState } from './seed';

const now = new Date(2026, 11, 10, 12);
const s = createSeedState(now);

test('roundUpCents', () => { expect([roundUpCents(465000, 50000), roundUpCents(1480000, 50000), roundUpCents(4200000, 50000)]).toEqual([35000, 20000, 0]); });
test('seed round-ups this month', () => { expect(pendingRoundUp(s, 'roundup-impulse', now)).toEqual({ cents: 55000, itemIds: ['pickme', 'odel'] }); });
test('skip rule deposits Rs 1,500 into the primary', () => {
  const n = planTrigger(s, 'skip-dining', now)!;
  expect(n.goals.find(g => g.id === 'leica')!.savedCents).toBe(198650000);
  expect(n.vaults.find(v => v.id === 'fixed-deposit')!.freeCashCents).toBe(11850000);
  expect(n.rules.find(r => r.id === 'skip-dining')!.movedCents).toBe(150000);
});
test('round-up sweeps the buffer into the vault once', () => {
  const n = planTrigger(s, 'roundup-impulse', now)!;
  expect(n.vaults.find(v => v.id === 'buffer')!.freeCashCents).toBe(28445000);
  expect(n.vaults.find(v => v.id === 'money-market')!.freeCashCents).toBe(7555000);
  expect(n.rules.find(r => r.id === 'roundup-impulse')!.sweptIds).toEqual(['pickme', 'odel']);
  expect(planTrigger(n, 'roundup-impulse', now)).toBeNull();
});
test('no primary, no skip', () => { expect(planTrigger({ ...s, primaryGoalId: null }, 'skip-dining', now)).toBeNull(); });
test('disabled rules do not run', () => {
  expect(planTrigger({ ...s, rules: s.rules.map(r => ({ ...r, enabled: false })) }, 'skip-dining', now)).toBeNull();
});
test('validateRule', () => {
  const ok = { kind: 'skip' as const, merchant: 'Cocktail bar', amountCents: 150000, targetVaultId: null, label: 'Skip a bar tab' };
  expect(validateRule(ok, s)).toEqual({});
  expect(validateRule({ ...ok, amountCents: 5000 }, s).amountCents).toBe('Enter at least Rs 100.');
  expect(validateRule({ ...ok, amountCents: 5000001 }, s).amountCents).toBe('Enter Rs 50,000 or less.');
  expect(validateRule({ ...ok, merchant: null }, s).merchant).toBe('Choose a merchant for a skip rule.');
});
