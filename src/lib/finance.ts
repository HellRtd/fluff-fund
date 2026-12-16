import { addDays, DAYS_PER_MONTH } from './dates';
import type { Cents } from './money';
import { monthPacing } from './pacing';
import type { AppState, DepositPlan, Goal, GoalModel, Model, Vault } from './types';

export const BUFFER_VAULT_ID = 'buffer';
export const ALLOCATION_STEP_CENTS = 100000;
export const QUICK_FUND_CENTS = [1000000, 5000000] as const;
export const MAX_ACTIVE_GOALS = 8;

const isFunded = (g: Goal) => g.savedCents >= g.targetCents;
const floorToStep = (c: Cents) => Math.floor(c / ALLOCATION_STEP_CENTS) * ALLOCATION_STEP_CENTS;

export function surplusCents(state: AppState, redirectedIds: readonly string[] = state.redirectedIds): Cents {
  const recurring = state.ledger
    .filter((i) => i.kind === 'recurring' && !redirectedIds.includes(i.id))
    .reduce((sum, i) => sum + i.amountCents, 0);
  const { netIncomeCents, fixedCostsCents, discretionaryBudgetCents } = state.profile;
  return netIncomeCents - fixedCostsCents - recurring - discretionaryBudgetCents;
}

export function safeToSpendCents(vaults: readonly Vault[]): Cents {
  return vaults.reduce((sum, v) => (v.sealed ? sum : sum + v.freeCashCents), 0);
}

export function vaultTotalsCents(state: AppState): Record<string, Cents> {
  const totals: Record<string, Cents> = {};
  for (const v of state.vaults) totals[v.id] = v.freeCashCents;
  for (const g of state.goals) totals[g.vaultId] = (totals[g.vaultId] ?? 0) + g.savedCents;
  return totals;
}

function impulseLump(state: AppState, redirectedIds: readonly string[]): Cents {
  return state.ledger
    .filter((i) => i.kind === 'impulse' && redirectedIds.includes(i.id))
    .reduce((sum, i) => sum + i.amountCents, 0);
}

function recurringRedirect(state: AppState, redirectedIds: readonly string[]): Cents {
  return state.ledger
    .filter((i) => i.kind === 'recurring' && redirectedIds.includes(i.id))
    .reduce((sum, i) => sum + i.amountCents, 0);
}

function build(state: AppState, now: Date, redirectedIds: readonly string[]): Model {
  const surplus = surplusCents(state, redirectedIds);
  const lump = impulseLump(state, redirectedIds);
  const allocated = state.goals.reduce((sum, g) => sum + (isFunded(g) ? 0 : g.allocationCents), 0);
  const leftover = surplus - allocated;
  const primary = state.goals.find((g) => g.id === state.primaryGoalId && !isFunded(g));
  const primaryId = primary ? primary.id : null;
  const rollover = state.autoSweep && primaryId ? monthPacing(state, now).rolloverCents : 0;

  const goals: GoalModel[] = state.goals.map((goal) => {
    const funded = isFunded(goal);
    const isPrimary = goal.id === primaryId;
    const effectiveAllocationCents = funded ? 0 : goal.allocationCents;
    const rateCents = funded ? 0 : effectiveAllocationCents + (isPrimary ? Math.max(0, leftover) : 0);
    const boostCents = isPrimary ? lump : 0;
    const rolloverCents = isPrimary ? rollover : 0;
    const remainingCents = Math.max(0, goal.targetCents - goal.savedCents);
    const toGo = Math.max(0, remainingCents - boostCents - rolloverCents);
    let etaDays: number;
    if (funded) etaDays = 0;
    else if (toGo === 0) etaDays = 0;
    else if (rateCents <= 0) etaDays = Infinity;
    else etaDays = Math.max(0, (toGo / rateCents) * DAYS_PER_MONTH);
    return {
      goal,
      funded,
      isPrimary,
      effectiveAllocationCents,
      rateCents,
      boostCents,
      rolloverCents,
      remainingCents,
      etaDays,
      etaDate: Number.isFinite(etaDays) ? addDays(now, Math.ceil(etaDays)) : null,
      progress: goal.targetCents > 0 ? Math.min(1, goal.savedCents / goal.targetCents) : 0,
    };
  });

  return {
    surplusCents: surplus,
    allocatedCents: allocated,
    leftoverCents: leftover,
    impulseLumpCents: lump,
    recurringRedirectCents: recurringRedirect(state, redirectedIds),
    primaryGoalId: primaryId,
    velocityCents: goals.reduce((sum, g) => sum + g.rateCents, 0),
    totalSavedCents: state.goals.reduce((sum, g) => sum + g.savedCents, 0),
    safeToSpendCents: safeToSpendCents(state.vaults),
    vaultTotals: vaultTotalsCents(state),
    goals,
  };
}

export function computeModel(state: AppState, now: Date): Model {
  return build(state, now, state.redirectedIds);
}

export function daysFaster(state: AppState, ledgerItemId: string, now: Date): number | null {
  if (!state.ledger.some((i) => i.id === ledgerItemId)) return null;
  const others = state.redirectedIds.filter((id) => id !== ledgerItemId);
  const without = build(state, now, others);
  const withItem = build(state, now, [...others, ledgerItemId]);
  const a = without.goals.find((g) => g.isPrimary);
  const b = withItem.goals.find((g) => g.isPrimary);
  if (!a || !b || !Number.isFinite(a.etaDays) || !Number.isFinite(b.etaDays)) return null;
  return Math.round(a.etaDays - b.etaDays);
}

export function planDeposit(state: AppState, goalId: string, requestedCents: Cents): DepositPlan | null {
  const goal = state.goals.find((g) => g.id === goalId);
  if (!goal) return null;
  const amount = Math.min(requestedCents, Math.max(0, goal.targetCents - goal.savedCents));
  if (amount <= 0 || amount > safeToSpendCents(state.vaults)) return null;

  const unsealed = state.vaults.filter((v) => !v.sealed);
  const order: Vault[] = [];
  const own = unsealed.find((v) => v.id === goal.vaultId);
  if (own) order.push(own);
  const buffer = unsealed.find((v) => v.id === BUFFER_VAULT_ID);
  if (buffer && !order.includes(buffer)) order.push(buffer);
  const rest = unsealed.filter((v) => !order.includes(v)).sort((a, b) => b.freeCashCents - a.freeCashCents);
  order.push(...rest);

  const draws: DepositPlan['draws'] = [];
  let left = amount;
  for (const v of order) {
    if (left <= 0) break;
    const take = Math.min(left, v.freeCashCents);
    if (take > 0) {
      draws.push({ vaultId: v.id, cents: take });
      left -= take;
    }
  }
  return { amountCents: amount, draws };
}

export function applyFundedRules(state: AppState): AppState {
  const goals = state.goals.map((g) => (isFunded(g) && g.allocationCents !== 0 ? { ...g, allocationCents: 0 } : g));
  const primary = goals.find((g) => g.id === state.primaryGoalId);
  const primaryGoalId = primary && isFunded(primary) ? null : state.primaryGoalId;
  return { ...state, goals, primaryGoalId };
}

export function applyDeposit(state: AppState, goalId: string, plan: DepositPlan): AppState {
  return applyFundedRules({
    ...state,
    goals: state.goals.map((g) => (g.id === goalId ? { ...g, savedCents: g.savedCents + plan.amountCents } : g)),
    vaults: state.vaults.map((v) => {
      const drawn = plan.draws.filter((d) => d.vaultId === v.id).reduce((sum, d) => sum + d.cents, 0);
      return drawn ? { ...v, freeCashCents: v.freeCashCents - drawn } : v;
    }),
  });
}

export function maxAllocationCents(state: AppState, goalId: string): Cents {
  const goal = state.goals.find((g) => g.id === goalId);
  if (!goal || isFunded(goal)) return 0;
  const surplus = surplusCents(state);
  const allocated = state.goals.reduce((sum, g) => sum + (isFunded(g) ? 0 : g.allocationCents), 0);
  return Math.max(0, goal.allocationCents + surplus - allocated);
}

export function clampAllocation(state: AppState, goalId: string, requestedCents: Cents): Cents {
  const max = floorToStep(maxAllocationCents(state, goalId));
  const rounded = Math.round(requestedCents / ALLOCATION_STEP_CENTS) * ALLOCATION_STEP_CENTS;
  return Math.min(max, Math.max(0, rounded));
}

export function trimAllocations(goals: readonly Goal[], surplus: Cents): Goal[] {
  const total = goals.reduce((sum, g) => sum + g.allocationCents, 0);
  if (total === 0 || total <= surplus) return goals.map((g) => ({ ...g }));
  const factor = Math.max(0, surplus) / total;
  return goals.map((g) => ({ ...g, allocationCents: floorToStep(g.allocationCents * factor) }));
}

export function interestThisMonthCents(totalCents: Cents, apyBps: number, now: Date): number {
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const seconds = (now.getTime() - start.getTime()) / 1000;
  return (totalCents * (apyBps / 10000) * seconds) / (365 * 86400);
}

/** Interest earned this month across every vault, from each vault's total and rate. */
export function totalInterestThisMonthCents(vaults: readonly Vault[], totals: Record<string, Cents>, now: Date): number {
  return vaults.reduce((sum, v) => sum + interestThisMonthCents(totals[v.id] ?? 0, v.apyBps, now), 0);
}

export function deriveShortName(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).join(' ').slice(0, 14).trim();
}
