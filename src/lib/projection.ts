import { DAYS_PER_MONTH } from './dates';
import type { Model } from './types';

export interface ProjectionPoint {
  day: number;
  cents: number;
}

export interface ProjectionMarker {
  goalId: string;
  label: string;
  day: number;
  cents: number;
}

export interface Projection {
  horizonDays: number;
  points: ProjectionPoint[];
  markers: ProjectionMarker[];
}

const MIN_HORIZON = 6 * DAYS_PER_MONTH;
const MAX_HORIZON = 60 * DAYS_PER_MONTH;
const DEFAULT_HORIZON = 12 * DAYS_PER_MONTH;

/** P(t): every goal grows at today's rate until it reaches its target (spec §4). */
export function projectedTotalAt(model: Model, day: number): number {
  return model.goals.reduce(
    (sum, g) =>
      sum +
      Math.min(
        g.goal.targetCents,
        g.goal.savedCents + g.boostCents + g.rolloverCents + (g.rateCents * day) / DAYS_PER_MONTH,
      ),
    0,
  );
}

export function projectionSeries(model: Model, samples = 120): Projection {
  const pending = model.goals.filter((g) => !g.funded && Number.isFinite(g.etaDays));
  const horizonDays = pending.length
    ? Math.min(MAX_HORIZON, Math.max(MIN_HORIZON, Math.max(...pending.map((g) => g.etaDays)) * 1.1))
    : DEFAULT_HORIZON;

  const count = Math.max(2, samples);
  const points: ProjectionPoint[] = [];
  for (let i = 0; i < count; i++) {
    const day = (horizonDays * i) / (count - 1);
    points.push({ day, cents: projectedTotalAt(model, day) });
  }

  const markers = pending
    .filter((g) => g.etaDays <= horizonDays)
    .sort((a, b) => a.etaDays - b.etaDays)
    .map((g) => ({
      goalId: g.goal.id,
      label: g.goal.shortName,
      day: g.etaDays,
      cents: projectedTotalAt(model, g.etaDays),
    }));

  return { horizonDays, points, markers };
}

const round2 = (n: number) => String(Math.round(n * 100) / 100);

/** Fritsch–Carlson monotone cubic through the points, as an SVG path. */
export function monotonePath(points: readonly [number, number][]): string {
  const n = points.length;
  if (n === 0) return '';
  const [x0, y0] = points[0]!;
  if (n === 1) return `M${round2(x0)},${round2(y0)}`;

  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const [xa, ya] = points[i]!;
    const [xb, yb] = points[i + 1]!;
    m.push((yb - ya) / (xb - xa));
  }

  const t: number[] = new Array(n);
  t[0] = m[0]!;
  t[n - 1] = m[n - 2]!;
  for (let i = 1; i < n - 1; i++) {
    const a = m[i - 1]!;
    const b = m[i]!;
    t[i] = a * b <= 0 ? 0 : (a + b) / 2;
  }

  for (let i = 0; i < n - 1; i++) {
    const mi = m[i]!;
    if (mi === 0) {
      t[i] = 0;
      t[i + 1] = 0;
      continue;
    }
    const a = t[i]! / mi;
    const b = t[i + 1]! / mi;
    const s = a * a + b * b;
    if (s > 9) {
      const k = 3 / Math.sqrt(s);
      t[i] = k * a * mi;
      t[i + 1] = k * b * mi;
    }
  }

  let d = `M${round2(x0)},${round2(y0)}`;
  for (let i = 0; i < n - 1; i++) {
    const [xa, ya] = points[i]!;
    const [xb, yb] = points[i + 1]!;
    const h = (xb - xa) / 3;
    d +=
      ` C${round2(xa + h)},${round2(ya + t[i]! * h)}` +
      ` ${round2(xb - h)},${round2(yb - t[i + 1]! * h)}` +
      ` ${round2(xb)},${round2(yb)}`;
  }
  return d;
}
