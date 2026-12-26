// Pure state transitions for the store's actions that decide something (architecture P2).
// Each returns the next AppState, or null when the change is not allowed. The store settles
// the result (funded rules, buffer limit) and adds the toast or announcement.
import {
  applyDeposit,
  applyFundedRules,
  clampAllocation,
  computeModel,
  deriveShortName,
  MAX_ACTIVE_GOALS,
  planDeposit,
  surplusCents,
  trimAllocations,
} from './finance';
import type { Cents } from './money';
import { MAX_RULES, validateRule, type NewRuleInput } from './rules';
import { tradeoffDonors } from './tradeoff';
import type { AppState, Goal, GoalEdit, Model, NewGoalInput } from './types';
import { validateGoalEdit } from './validation';

const isFunded = (g: Goal) => g.savedCents >= g.targetCents;

export function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'goal';
}

function nextFree(taken: ReadonlySet<string>, base: string): string {
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

export function uniqueGoalId(goals: readonly Goal[], name: string): string {
  return nextFree(new Set(goals.map((g) => g.id)), slugify(name));
}

export function uniqueRuleId(taken: ReadonlySet<string>, label: string): string {
  return nextFree(taken, `rule-${slugify(label)}`);
}

/** Null, or the current primary, clears it. An unknown or funded goal is refused. */
export function setPrimaryGoal(state: AppState, goalId: string | null): AppState | null {
  if (goalId === null || goalId === state.primaryGoalId) return { ...state, primaryGoalId: null };
  const goal = state.goals.find((g) => g.id === goalId);
  if (!goal || isFunded(goal)) return null;
  return { ...state, primaryGoalId: goalId };
}

/** Deletes the goal and returns its saved money to the goal's vault. */
export function removeGoal(state: AppState, goalId: string): AppState | null {
  const goal = state.goals.find((g) => g.id === goalId);
  if (!goal) return null;
  return {
    ...state,
    goals: state.goals.filter((g) => g.id !== goalId),
    vaults: state.vaults.map((v) =>
      v.id === goal.vaultId ? { ...v, freeCashCents: v.freeCashCents + goal.savedCents } : v,
    ),
    primaryGoalId: state.primaryGoalId === goalId ? null : state.primaryGoalId,
  };
}

/**
 * Changes a goal's name, category, target or vault. Its id, savings and allocation stay, and the short
 * name follows a new name. Null for an unknown goal, an invalid field, or an edit that changes nothing.
 */
export function editGoal(state: AppState, goalId: string, edit: GoalEdit): AppState | null {
  const goal = state.goals.find((g) => g.id === goalId);
  if (!goal || Object.keys(validateGoalEdit(edit, goalId, state)).length > 0) return null;
  const name = edit.name?.trim() ?? goal.name;
  const next: Goal = {
    ...goal,
    name,
    shortName: name === goal.name ? goal.shortName : deriveShortName(name),
    category: edit.category?.trim() ?? goal.category,
    targetCents: edit.targetCents ?? goal.targetCents,
    vaultId: edit.vaultId ?? goal.vaultId,
  };
  if ((Object.keys(next) as (keyof Goal)[]).every((key) => next[key] === goal[key])) return null;
  return { ...state, goals: state.goals.map((g) => (g.id === goalId ? next : g)) };
}

/** The money was spent on the purchase, so the goal leaves with its savings. */
export function purchaseGoal(state: AppState, goalId: string): AppState | null {
  if (!state.goals.some((g) => g.id === goalId)) return null;
  return {
    ...state,
    goals: state.goals.filter((g) => g.id !== goalId),
    primaryGoalId: state.primaryGoalId === goalId ? null : state.primaryGoalId,
  };
}

/**
 * Redirecting needs a primary goal. An un-redirect that leaves the surplus below the allocations
 * trims them to fit; with nothing allocated, the store's settle step lowers the buffer instead.
 */
export function toggleRedirectItem(state: AppState, itemId: string): { state: AppState; trimmed: boolean } | null {
  if (!state.ledger.some((i) => i.id === itemId)) return null;
  if (!state.redirectedIds.includes(itemId)) {
    if (!state.primaryGoalId) return null;
    return { state: { ...state, redirectedIds: [...state.redirectedIds, itemId] }, trimmed: false };
  }
  const redirectedIds = state.redirectedIds.filter((x) => x !== itemId);
  const surplus = surplusCents(state, redirectedIds);
  const allocated = state.goals.reduce((sum, g) => sum + g.allocationCents, 0);
  if (allocated > 0 && surplus < allocated) {
    return { state: { ...state, redirectedIds, goals: trimAllocations(state.goals, surplus) }, trimmed: true };
  }
  return { state: { ...state, redirectedIds }, trimmed: false };
}

/** Adds a goal, deposits its starting money, clamps its allocation, and makes it primary if asked and unfunded. */
export function createGoal(state: AppState, input: NewGoalInput, now: Date): { state: AppState; id: string } | null {
  if (state.goals.filter((g) => !isFunded(g)).length >= MAX_ACTIVE_GOALS) return null;
  const id = uniqueGoalId(state.goals, input.name);
  const goal: Goal = {
    id,
    name: input.name,
    shortName: deriveShortName(input.name),
    category: input.category,
    targetCents: input.targetCents,
    savedCents: 0,
    allocationCents: 0,
    vaultId: input.vaultId,
    createdAt: now.toISOString(),
  };
  let next: AppState = { ...state, goals: [...state.goals, goal] };
  const plan = input.startingCents > 0 ? planDeposit(next, id, input.startingCents) : null;
  if (plan) next = applyDeposit(next, id, plan);
  next = applyFundedRules(next);
  const allocation = clampAllocation(next, id, input.allocationCents);
  next = { ...next, goals: next.goals.map((g) => (g.id === id ? { ...g, allocationCents: allocation } : g)) };
  const created = next.goals.find((g) => g.id === id)!;
  if (input.makePrimary && !isFunded(created)) next = { ...next, primaryGoalId: id };
  return { state: next, id };
}

/**
 * Adds the exact positive leftover to an unfunded goal's allocation, off the Rs 1,000 grid. The store passes the
 * model the page already shows, so the leftover assigned is the one on screen and no second model runs (P3).
 */
export function assignUnassignedTo(
  state: AppState,
  goalId: string,
  now: Date,
  model: Model = computeModel(state, now),
): { state: AppState; cents: Cents } | null {
  const goal = state.goals.find((g) => g.id === goalId);
  if (!goal || isFunded(goal)) return null;
  const cents = Math.max(0, model.leftoverCents);
  if (cents <= 0) return null;
  return {
    state: { ...state, goals: state.goals.map((g) => (g.id === goalId ? { ...g, allocationCents: g.allocationCents + cents } : g)) },
    cents,
  };
}

/** Moves `pullCents` a month from a listed donor to an unfunded goal. No snap. */
export function moveAllocation(state: AppState, goalId: string, donorId: string, pullCents: Cents): AppState | null {
  const goal = state.goals.find((g) => g.id === goalId);
  const donor = state.goals.find((g) => g.id === donorId);
  if (!goal || !donor || isFunded(goal)) return null;
  if (!tradeoffDonors(state, goalId).includes(donorId)) return null;
  if (!Number.isSafeInteger(pullCents) || pullCents <= 0 || pullCents > donor.allocationCents) return null;
  const moved = (g: Goal) =>
    g.id === goalId
      ? { ...g, allocationCents: g.allocationCents + pullCents }
      : g.id === donorId
        ? { ...g, allocationCents: g.allocationCents - pullCents }
        : g;
  return { ...state, goals: state.goals.map(moved) };
}

/** Null when the input is invalid or the rule limit is reached. */
export function createRule(state: AppState, input: NewRuleInput): { state: AppState; id: string } | null {
  if (state.rules.length >= MAX_RULES || Object.keys(validateRule(input, state)).length > 0) return null;
  const id = uniqueRuleId(new Set(state.rules.map((r) => r.id)), input.label);
  return {
    state: {
      ...state,
      rules: [
        ...state.rules,
        {
          id,
          kind: input.kind,
          merchant: input.merchant,
          label: input.label.trim(),
          amountCents: input.amountCents,
          targetVaultId: input.kind === 'skip' ? null : input.targetVaultId,
          enabled: true,
          sweptIds: [],
          movedCents: 0,
        },
      ],
    },
    id,
  };
}
