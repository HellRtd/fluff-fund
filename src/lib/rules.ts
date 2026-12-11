import { applyDeposit, BUFFER_VAULT_ID, planDeposit } from './finance';
import type { Cents } from './money';
import type { AppState, LedgerItem, SavingsRule } from './types';

export const MAX_RULES = 8;
export const RULE_LABEL_MAX_CHARS = 40;
export const SKIP_MIN_CENTS = 10000;
export const SKIP_MAX_CENTS = 5000000;
/** Round-up units: Rs 100, Rs 500, Rs 1,000. */
export const ROUNDUP_UNITS: readonly Cents[] = [10000, 50000, 100000];

export interface NewRuleInput {
  kind: 'skip' | 'roundup';
  merchant: string | null;
  amountCents: Cents;
  targetVaultId: string | null;
  label: string;
}

export type NewRuleErrors = Partial<Record<keyof NewRuleInput | 'form', string>>;

/** A null merchant matches every impulse purchase; otherwise the merchant must match. */
export function ruleMatches(rule: SavingsRule, item: LedgerItem): boolean {
  return rule.merchant === null ? item.kind === 'impulse' : item.merchant === rule.merchant;
}

/** Rs 4,650 to the next Rs 500 is Rs 350. An amount on the unit adds nothing. */
export function roundUpCents(amountCents: Cents, unitCents: Cents): Cents {
  return (unitCents - (amountCents % unitCents)) % unitCents;
}

/** Round-ups of matching impulse items dated this month, minus the swept ones. Items that add Rs 0 are left out. */
export function pendingRoundUp(state: AppState, ruleId: string, now: Date): { cents: Cents; itemIds: string[] } {
  const rule = state.rules.find((r) => r.id === ruleId);
  if (!rule || rule.kind !== 'roundup') return { cents: 0, itemIds: [] };
  let cents = 0;
  const itemIds: string[] = [];
  for (const item of state.ledger) {
    if (item.kind !== 'impulse' || !ruleMatches(rule, item) || rule.sweptIds.includes(item.id)) continue;
    const d = new Date(item.date);
    if (d.getFullYear() !== now.getFullYear() || d.getMonth() !== now.getMonth()) continue;
    const add = roundUpCents(item.amountCents, rule.amountCents);
    if (add <= 0) continue;
    cents += add;
    itemIds.push(item.id);
  }
  return { cents, itemIds };
}

/** The next state after the rule runs, or null when it cannot run. */
export function planTrigger(state: AppState, ruleId: string, now: Date): AppState | null {
  const rule = state.rules.find((r) => r.id === ruleId);
  if (!rule || !rule.enabled) return null;
  const withMoved = (s: AppState, moved: Cents, extra: Partial<SavingsRule> = {}): AppState => ({
    ...s,
    rules: s.rules.map((r) => (r.id === ruleId ? { ...r, ...extra, movedCents: r.movedCents + moved } : r)),
  });

  if (rule.kind === 'skip') {
    if (!state.primaryGoalId) return null;
    const plan = planDeposit(state, state.primaryGoalId, rule.amountCents);
    if (!plan) return null;
    return withMoved(applyDeposit(state, state.primaryGoalId, plan), plan.amountCents);
  }

  const { cents, itemIds } = pendingRoundUp(state, ruleId, now);
  const buffer = state.vaults.find((v) => v.id === BUFFER_VAULT_ID);
  const target = state.vaults.find((v) => v.id === rule.targetVaultId);
  if (cents <= 0 || !buffer || buffer.sealed || buffer.freeCashCents < cents) return null;
  if (!target || target.id === buffer.id) return null;
  return withMoved(
    {
      ...state,
      vaults: state.vaults.map((v) =>
        v.id === buffer.id
          ? { ...v, freeCashCents: v.freeCashCents - cents }
          : v.id === target.id
            ? { ...v, freeCashCents: v.freeCashCents + cents }
            : v,
      ),
    },
    cents,
    { sweptIds: [...rule.sweptIds, ...itemIds] },
  );
}

/** Each message says how to fix the field. An empty object means the input is valid. */
export function validateRule(input: NewRuleInput, state: AppState): NewRuleErrors {
  const errors: NewRuleErrors = {};

  if (input.kind === 'skip') {
    if (input.merchant === null) errors.merchant = 'Choose a merchant for a skip rule.';
    if (!Number.isSafeInteger(input.amountCents)) errors.amountCents = 'Enter an amount in rupees.';
    else if (input.amountCents < SKIP_MIN_CENTS) errors.amountCents = 'Enter at least Rs 100.';
    else if (input.amountCents > SKIP_MAX_CENTS) errors.amountCents = 'Enter Rs 50,000 or less.';
  } else {
    if (!ROUNDUP_UNITS.includes(input.amountCents)) errors.amountCents = 'Choose Rs 100, Rs 500 or Rs 1,000.';
    const target = state.vaults.find((v) => v.id === input.targetVaultId);
    if (!target) errors.targetVaultId = 'Choose a vault to sweep into.';
    else if (target.id === BUFFER_VAULT_ID) errors.targetVaultId = 'Choose a vault other than the Everyday Buffer.';
  }
  if (
    input.merchant !== null &&
    !state.ledger.some((i) => i.kind === 'impulse' && i.merchant === input.merchant)
  )
    errors.merchant = 'Choose a merchant from your impulse purchases.';

  const label = input.label.trim();
  if (!label) errors.label = 'Give the rule a label.';
  else if (label.length > RULE_LABEL_MAX_CHARS) errors.label = `Keep it under ${RULE_LABEL_MAX_CHARS} characters.`;

  if (state.rules.length >= MAX_RULES) errors.form = `You can hold ${MAX_RULES} rules at once. Delete one first.`;
  return errors;
}
