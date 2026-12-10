import { MAX_ACTIVE_GOALS } from './finance';
import { formatMoney, type Cents } from './money';
import type { NewGoalInput } from './types';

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

/** Each message says how to fix the field. An empty object means the input is valid. */
export function validateNewGoal(input: NewGoalInput, ctx: NewGoalContext): NewGoalErrors {
  const errors: NewGoalErrors = {};

  const name = input.name.trim();
  if (!name) errors.name = 'Give it a name.';
  else if (name.length > NAME_MAX_CHARS) errors.name = `Keep it under ${NAME_MAX_CHARS} characters.`;

  if (!input.category.trim()) errors.category = 'Pick a category or type your own.';

  if (!(input.targetCents > 0)) errors.targetCents = 'Enter a price above Rs 0.';
  else if (input.targetCents > TARGET_MAX_CENTS) errors.targetCents = `Keep it under ${formatMoney(TARGET_MAX_CENTS)}.`;

  if (!(input.startingCents >= 0)) errors.startingCents = 'Enter an amount in rupees, or 0.';
  else if (input.startingCents > input.targetCents) errors.startingCents = 'Can’t start above the target.';
  else if (input.startingCents > ctx.safeToSpendCents)
    errors.startingCents = `Only ${formatMoney(ctx.safeToSpendCents)} is safe to spend.`;

  const leftover = Math.max(0, ctx.leftoverCents);
  if (input.allocationCents > leftover) errors.allocationCents = `Only ${formatMoney(leftover)} of surplus is unassigned.`;

  if (ctx.activeGoalCount >= MAX_ACTIVE_GOALS)
    errors.form = `You can hold ${MAX_ACTIVE_GOALS} goals at once. Purchase or delete one first.`;

  return errors;
}
