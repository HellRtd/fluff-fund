import { expect, test } from 'vitest';
import { computeModel } from './finance';
import { bezierPath, clampDiscretionary, formatPercent, maxDiscretionaryCents, pulseCount, routeSplits } from './router';
import { createSeedState } from './seed';

const now = new Date(2026, 11, 10, 12);
const s = createSeedState(now);

test('seed splits', () => {
  expect(routeSplits(s)).toEqual({ incomeCents: 85000000, essentialsCents: 51617900, discretionaryCents: 9500000, goalPoolCents: 23882100 });
  expect([formatPercent(51617900, 85000000), formatPercent(9500000, 85000000), formatPercent(23882100, 85000000)]).toEqual(['60.7%', '11.2%', '28.1%']);
  expect(maxDiscretionaryCents(s)).toBe(12582100);
});
test('clampDiscretionary rounds to Rs 1,000 and stops at the promised allocations', () => {
  expect(clampDiscretionary(s, 10450000)).toBe(10500000);
  expect(clampDiscretionary(s, 99000000)).toBe(12582100);
  expect(clampDiscretionary(s, -5)).toBe(0);
});
test('a bigger buffer shrinks the leftover and slows the primary', () => {
  const t = { ...s, profile: { ...s.profile, discretionaryBudgetCents: 10500000 } };
  const m = computeModel(t, now);
  expect(m.leftoverCents).toBe(2082100);
  expect(m.goals.find(g => g.goal.id === 'leica')!.etaDays).toBeCloseTo(82.572, 2);
});
test('redirecting a recurring item moves it from essentials to the pool', () => {
  const r = routeSplits({ ...s, redirectedIds: ['gym'] });
  expect(r.essentialsCents).toBe(49767900); expect(r.goalPoolCents).toBe(25732100);
});
test('pulseCount', () => { expect([pulseCount(0), pulseCount(0.3), pulseCount(1), pulseCount(4)]).toEqual([1, 2, 5, 5]); });
test('bezierPath', () => {
  expect(bezierPath(0, 0, 100, 40, 'x')).toBe('M 0 0 C 50 0, 50 40, 100 40');
  expect(bezierPath(0, 0, 40, 100, 'y')).toBe('M 0 0 C 0 50, 40 50, 40 100');
});
