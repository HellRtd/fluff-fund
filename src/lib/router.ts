import { ALLOCATION_STEP_CENTS, surplusCents } from './finance';
import type { Cents } from './money';
import type { AppState } from './types';

export interface RouteSplits {
  incomeCents: Cents;
  essentialsCents: Cents;
  discretionaryCents: Cents;
  goalPoolCents: Cents;
}

/** Fixed costs plus every recurring item still paid (not redirected). */
function essentialsCents(state: AppState): Cents {
  const recurring = state.ledger
    .filter((i) => i.kind === 'recurring' && !state.redirectedIds.includes(i.id))
    .reduce((sum, i) => sum + i.amountCents, 0);
  return state.profile.fixedCostsCents + recurring;
}

/** Income split three ways: essentials, the discretionary budget, and the goal pool (the surplus). */
export function routeSplits(state: AppState): RouteSplits {
  return {
    incomeCents: state.profile.netIncomeCents,
    essentialsCents: essentialsCents(state),
    discretionaryCents: state.profile.discretionaryBudgetCents,
    goalPoolCents: surplusCents(state),
  };
}

/** The largest budget that still leaves the goal pool every allocation already promised. */
export function maxDiscretionaryCents(state: AppState): Cents {
  const promised = state.goals.reduce((sum, g) => sum + (g.savedCents >= g.targetCents ? 0 : g.allocationCents), 0);
  return Math.max(0, state.profile.netIncomeCents - essentialsCents(state) - promised);
}

/** The state with its budget lowered to `maxDiscretionaryCents` when it sits above it; the same object otherwise. */
export function withBudgetInLimit(state: AppState): AppState {
  const max = maxDiscretionaryCents(state);
  const budget = state.profile.discretionaryBudgetCents;
  return budget <= max ? state : { ...state, profile: { ...state.profile, discretionaryBudgetCents: max } };
}

/** Rounds to the Rs 1,000 step, then clamps to 0 and the maximum (which may sit between steps). */
export function clampDiscretionary(state: AppState, requestedCents: Cents): Cents {
  const rounded = Math.round(requestedCents / ALLOCATION_STEP_CENTS) * ALLOCATION_STEP_CENTS;
  return Math.min(maxDiscretionaryCents(state), Math.max(0, rounded));
}

/** One decimal: "11.2%". */
export function formatPercent(part: Cents, whole: Cents): string {
  return `${(whole > 0 ? (part / whole) * 100 : 0).toFixed(1)}%`;
}

/** Pulses on a path: 1 for an empty edge, 5 for one that carries everything. */
export function pulseCount(share: number): number {
  const s = Number.isFinite(share) ? Math.min(1, Math.max(0, share)) : 0;
  return 1 + Math.round(s * 4);
}

const n = (v: number) => String(Math.round(v * 100) / 100);

/** Cubic Bézier with both control points at the midpoint of `axis`, so the curve leaves and lands along that axis. */
export function bezierPath(x1: number, y1: number, x2: number, y2: number, axis: 'x' | 'y'): string {
  if (axis === 'x') {
    const mx = (x1 + x2) / 2;
    return `M ${n(x1)} ${n(y1)} C ${n(mx)} ${n(y1)}, ${n(mx)} ${n(y2)}, ${n(x2)} ${n(y2)}`;
  }
  const my = (y1 + y2) / 2;
  return `M ${n(x1)} ${n(y1)} C ${n(x1)} ${n(my)}, ${n(x2)} ${n(my)}, ${n(x2)} ${n(y2)}`;
}
