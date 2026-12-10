import { expect, test } from 'vitest';
import { createSeedState } from './seed';
import { assignPreview, planTradeoff, tradeoffDonors } from './tradeoff';

const now = new Date(2026, 11, 10, 12);
const s = createSeedState(now);

const atMax = { ...s, goals: s.goals.map(g => g.id === 'leica' ? { ...g, allocationCents: 7000000 } : g) };
test('donors run lowest priority first', () => { expect(tradeoffDonors(atMax, 'leica')).toEqual(['op1', 'embody', 'reserve', 'tokyo']); });
test('default donor keeps a rate', () => {
  expect(planTradeoff(atMax, 'leica', 2500000, now)).toEqual({ donorId: 'reserve', pullCents: 2500000, gainDays: 19, donorDelayDays: 261, donorPaused: false });
});
test('a chosen small donor is capped and paused', () => {
  const p = planTradeoff(atMax, 'leica', 2500000, now, 'op1')!;
  expect(p.pullCents).toBe(1800000); expect(p.donorPaused).toBe(true);
});
test('no donor, no plan', () => {
  const lone = { ...s, goals: s.goals.map(g => g.id === 'leica' ? g : { ...g, allocationCents: 0 }) };
  expect(planTradeoff(lone, 'leica', 2500000, now)).toBeNull();
});
test('assignPreview', () => {
  expect(assignPreview(s, 'tokyo', now)).toEqual({ cents: 3082100, gainDays: 158, primaryDelayDays: 55 });
  expect(assignPreview(s, 'leica', now)).toEqual({ cents: 3082100, gainDays: 0, primaryDelayDays: 0 });
});
