import { ALLOCATION_STEP_CENTS, computeModel } from './finance';
import type { Cents } from './money';
import type { AppState, Model } from './types';

export interface AssignPreview {
  cents: Cents;
  /** Days the goal's date moves earlier. Infinity when the goal had no date before. */
  gainDays: number;
  /** Days the primary's date moves later. Infinity when the primary loses its date. */
  primaryDelayDays: number;
}

export interface TradeoffPlan {
  donorId: string;
  pullCents: Cents;
  gainDays: number;
  donorDelayDays: number;
  /** The donor's rate falls to Rs 0, so it has no date. */
  donorPaused: boolean;
}

const floorToStep = (c: Cents) => Math.floor(c / ALLOCATION_STEP_CENTS) * ALLOCATION_STEP_CENTS;
const isFunded = (g: { savedCents: Cents; targetCents: Cents }) => g.savedCents >= g.targetCents;

const eta = (m: Model, id: string) => m.goals.find((g) => g.goal.id === id)?.etaDays ?? Infinity;
/** Rounded days from `later` back to `earlier`; equal values (two Infinity) give 0. */
const delta = (later: number, earlier: number) => (later === earlier ? 0 : Math.round(later - earlier));

const withAllocation = (state: AppState, changes: Record<string, Cents>): AppState => ({
  ...state,
  goals: state.goals.map((g) => {
    const cents = changes[g.id];
    return cents === undefined ? g : { ...g, allocationCents: cents };
  }),
});

/** Primary first, then grid order. */
function priority(state: AppState): string[] {
  const ids = state.goals.map((g) => g.id);
  const p = state.primaryGoalId;
  return p && ids.includes(p) ? [p, ...ids.filter((id) => id !== p)] : ids;
}

/** Goals that can give at least Rs 1,000 to `goalId`: unfunded, not the primary, lowest priority first. */
export function tradeoffDonors(state: AppState, goalId: string): string[] {
  return priority(state)
    .reverse()
    .filter((id) => {
      if (id === goalId || id === state.primaryGoalId) return false;
      const g = state.goals.find((x) => x.id === id)!;
      return !isFunded(g) && floorToStep(g.allocationCents) > 0;
    });
}

/**
 * Pull up to `pullCents` a month from a donor into `goalId` (spec §11.3). Without `donorId`, the donor is the
 * lowest-priority candidate whose allocation exceeds the pull (it keeps a rate), else the lowest-priority
 * candidate, with the pull capped at its allocation. The pull is floored to Rs 1,000.
 */
export function planTradeoff(state: AppState, goalId: string, pullCents: Cents, now: Date, donorId?: string): TradeoffPlan | null {
  const goal = state.goals.find((g) => g.id === goalId);
  if (!goal || isFunded(goal)) return null;
  const donors = tradeoffDonors(state, goalId);
  const allocation = (id: string) => state.goals.find((g) => g.id === id)!.allocationCents;
  const chosen = donorId ?? donors.find((id) => allocation(id) > pullCents) ?? donors[0];
  if (!chosen || !donors.includes(chosen)) return null;
  const pull = floorToStep(Math.min(pullCents, allocation(chosen)));
  if (pull <= 0) return null;

  const before = computeModel(state, now);
  const after = computeModel(
    withAllocation(state, { [goalId]: goal.allocationCents + pull, [chosen]: allocation(chosen) - pull }),
    now,
  );
  const donorDelayDays = delta(eta(after, chosen), eta(before, chosen));
  return {
    donorId: chosen,
    pullCents: pull,
    gainDays: delta(eta(before, goalId), eta(after, goalId)),
    donorDelayDays,
    donorPaused: !Number.isFinite(donorDelayDays),
  };
}

/** The effect of giving all unassigned cash (the positive leftover) to `goalId`. Null when there is none. */
export function assignPreview(state: AppState, goalId: string, now: Date): AssignPreview | null {
  const goal = state.goals.find((g) => g.id === goalId);
  if (!goal || isFunded(goal)) return null;
  const before = computeModel(state, now);
  const cents = Math.max(0, before.leftoverCents);
  if (cents <= 0) return null;
  const after = computeModel(withAllocation(state, { [goalId]: goal.allocationCents + cents }), now);
  const primary = before.primaryGoalId;
  return {
    cents,
    gainDays: delta(eta(before, goalId), eta(after, goalId)),
    primaryDelayDays: primary && primary !== goalId ? delta(eta(after, primary), eta(before, primary)) : 0,
  };
}
