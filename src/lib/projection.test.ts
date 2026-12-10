import { expect, test } from 'vitest';
import { computeModel } from './finance';
import { monotonePath, projectedTotalAt, projectionSeries } from './projection';
import { createSeedState } from './seed';

const now = new Date(2026, 11, 10, 12);
const seed = createSeedState(now);

test('series starts at total saved and has fixed sample count', () => { const p = projectionSeries(computeModel(seed, now));
  expect(p.points).toHaveLength(120); expect(p.points[0]!.cents).toBe(794700000); expect(p.horizonDays).toBeCloseTo(632.41, 1); });
test('markers sit on the curve at each ETA', () => { const m = computeModel(seed, now); const p = projectionSeries(m);
  expect(p.markers.map(k => k.label)).toEqual(['Leica Q3', 'Embody', 'Reserve', 'Tokyo', 'OP-1']);
  for (const k of p.markers) expect(k.cents).toBeCloseTo(projectedTotalAt(m, k.day), 6); });
test('flat projection when no goal has a rate', () => { const z = { ...seed, primaryGoalId: null, goals: seed.goals.map(g => ({ ...g, allocationCents: 0 })) };
  const p = projectionSeries(computeModel(z, now)); expect(p.horizonDays).toBeCloseTo(12 * 30.436875, 6);
  expect(new Set(p.points.map(q => q.cents)).size).toBe(1); expect(p.markers).toEqual([]); });
test('monotonePath never overshoots between points', () => { const d = monotonePath([[0, 0], [1, 10], [2, 10], [3, 20]]);
  const ys = [...d.matchAll(/-?\d+\.?\d*,(-?\d+\.?\d*)/g)].map(x => Number(x[1])); expect(Math.min(...ys)).toBeGreaterThanOrEqual(0); expect(Math.max(...ys)).toBeLessThanOrEqual(20);
  expect(d.startsWith('M0,0')).toBe(true); expect(d.endsWith('3,20')).toBe(true); });
