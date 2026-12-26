import { MAX_ACTIVE_GOALS } from './finance';
import { formatMoney, type Cents } from './money';
import type { AppState, GoalEdit, NewGoalInput } from './types';

export const NAME_MAX_CHARS = 40;
export const TARGET_MAX_CENTS = 10000000000;

export type NewGoalErrors = Partial<Record<keyof NewGoalInput | 'form', string>>;

export interface NewGoalContext {
  safeToSpendCents: Cents;
  leftoverCents: Cents;
  activeGoalCount: number;
}

/** Rupee text ("95,000", "1 250.50") to integer cents. Anything else, including empty text, is NaN. */
export function parseRupeesToCents(text: string): Cents {
  const clean = text.replace(/[\s,]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return Number.NaN;
  return Math.round(Number(clean) * 100);
}

/** An amount with its cents only when it has some, so the figure on screen is the exact one. */
const exactMoney = (cents: Cents): string => formatMoney(cents, { decimals: cents % 100 === 0 ? 0 : 2 });

/** The text a price field opens with: "95,000.50". `parseRupeesToCents` reads it back to the same cents. */
export const centsToRupeeText = (cents: Cents): string => exactMoney(cents).replace(/^Rs\s/, '');

const GOAL_LIMIT = `You can hold ${MAX_ACTIVE_GOALS} goals at once. Purchase or delete one first.`;

function nameError(text: string): string | undefined {
  const name = text.trim();
  if (!name) return 'Give it a name.';
  return name.length > NAME_MAX_CHARS ? `Keep it under ${NAME_MAX_CHARS} characters.` : undefined;
}

const categoryError = (category: string): string | undefined => (category.trim() ? undefined : 'Pick a category or type your own.');

function targetError(cents: Cents): string | undefined {
  if (!(cents > 0)) return 'Enter a price above Rs 0.';
  return cents > TARGET_MAX_CENTS ? `Keep it under ${formatMoney(TARGET_MAX_CENTS)}.` : undefined;
}

export type GoalEditErrors = Partial<Record<keyof GoalEdit, string>>;

/**
 * Checks the fields an edit carries, by the new goal's rules and three of its own: the target stays at
 * or above the savings, a funded goal reopens only under the goal limit, and savings do not leave a
 * sealed vault.
 */
export function validateGoalEdit(edit: GoalEdit, goalId: string, state: AppState): GoalEditErrors {
  const errors: GoalEditErrors = {};
  const goal = state.goals.find((g) => g.id === goalId);
  if (!goal) return errors;
  const set = (key: keyof GoalEdit, error: string | undefined) => {
    if (error) errors[key] = error;
  };

  if (edit.name !== undefined) set('name', nameError(edit.name));
  if (edit.category !== undefined) set('category', categoryError(edit.category));

  if (edit.targetCents !== undefined) {
    const active = state.goals.filter((g) => g.savedCents < g.targetCents).length;
    const reopens = goal.savedCents >= goal.targetCents && edit.targetCents > goal.savedCents;
    set(
      'targetCents',
      targetError(edit.targetCents) ??
        (edit.targetCents < goal.savedCents
          ? `Enter ${exactMoney(goal.savedCents)} or more. That much is already saved.`
          : reopens && active >= MAX_ACTIVE_GOALS
            ? GOAL_LIMIT
            : undefined),
    );
  }

  if (edit.vaultId !== undefined && edit.vaultId !== goal.vaultId) {
    const from = state.vaults.find((v) => v.id === goal.vaultId);
    if (!state.vaults.some((v) => v.id === edit.vaultId)) errors.vaultId = 'Choose a vault.';
    else if (from?.sealed && goal.savedCents > 0)
      errors.vaultId = `Break the seal on ${from.name} first. It holds this goal’s savings.`;
  }
  return errors;
}

/** Each message says how to fix the field. An empty object means the input is valid. */
export function validateNewGoal(input: NewGoalInput, ctx: NewGoalContext): NewGoalErrors {
  const errors: NewGoalErrors = {};

  const name = nameError(input.name);
  if (name) errors.name = name;
  const category = categoryError(input.category);
  if (category) errors.category = category;
  const target = targetError(input.targetCents);
  if (target) errors.targetCents = target;

  if (!(input.startingCents >= 0)) errors.startingCents = 'Enter an amount in rupees, or 0.';
  else if (input.startingCents > input.targetCents) errors.startingCents = 'Can’t start above the target.';
  else if (input.startingCents > ctx.safeToSpendCents)
    errors.startingCents = `Only ${formatMoney(ctx.safeToSpendCents)} is safe to spend.`;

  const leftover = Math.max(0, ctx.leftoverCents);
  if (input.allocationCents > leftover) errors.allocationCents = `Only ${formatMoney(leftover)} of surplus is unassigned.`;

  if (ctx.activeGoalCount >= MAX_ACTIVE_GOALS) errors.form = GOAL_LIMIT;

  return errors;
}
