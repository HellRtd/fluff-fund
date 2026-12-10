import { expect, test } from 'vitest';
import { computeModel } from './finance';
import { monthPacing } from './pacing';
import { createSeedState } from './seed';

const now = new Date(2026, 11, 10, 12);
const s = createSeedState(now);

test('seed on 10 Dec runs over pace', () => {
  const p = monthPacing(s, now);
  expect([p.dayOfMonth, p.daysInMonth, p.budgetCents, p.spentCents, p.paceCents]).toEqual([10, 31, 9500000, 6145000, 3064516]);
  expect(p.overPaceCents).toBe(3080484); expect(p.rolloverCents).toBe(0);
});
test('under pace projects a rollover', () => {
  const june = new Date(2026, 5, 15, 12);
  const t = { ...createSeedState(june), ledger: [{ id: 'x', merchant: 'M', note: '', kind: 'impulse' as const, amountCents: 1000000, date: new Date(2026, 5, 3, 12).toISOString() }] };
  const p = monthPacing(t, june);
  expect(p.paceCents).toBe(4750000); expect(p.projectedSpendCents).toBe(5750000); expect(p.rolloverCents).toBe(3750000);
});
test('auto-sweep boosts only the primary', () => {
  const quiet = { ...s, autoSweep: true, ledger: s.ledger.filter(i => !(i.kind === 'impulse' && ['daraz', 'pickme', 'odel'].includes(i.id))) };
  const m = computeModel(quiet, now);
  const leica = m.goals.find(g => g.goal.id === 'leica')!;
  expect(leica.rolloverCents).toBe(3064516); expect(leica.etaDays).toBeCloseTo(57.742, 2);
  expect(m.goals.filter(g => g.goal.id !== 'leica').every(g => g.rolloverCents === 0)).toBe(true);
  expect(computeModel({ ...quiet, autoSweep: false }, now).goals.find(g => g.goal.id === 'leica')!.rolloverCents).toBe(0);
});
