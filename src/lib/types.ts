import type { Cents } from './money';

export interface Goal {
  id: string;
  name: string;
  shortName: string;
  category: string;
  targetCents: Cents;
  savedCents: Cents;
  allocationCents: Cents;
  vaultId: string;
  createdAt: string;
}

export interface Vault {
  id: string;
  name: string;
  kind: string;
  apyBps: number;
  freeCashCents: Cents;
  sealed: boolean;
}

export interface LedgerItem {
  id: string;
  merchant: string;
  note: string;
  kind: 'recurring' | 'impulse';
  amountCents: Cents;
  date: string;
}

export interface Profile {
  netIncomeCents: Cents;
  fixedCostsCents: Cents;
  impulseMonthlyAverageCents: Cents;
  /** The planned monthly discretionary spend. The surplus subtracts this in place of the historical average. */
  discretionaryBudgetCents: Cents;
  fixedBreakdown: { label: string; cents: Cents }[];
}

export interface SavingsRule {
  id: string;
  kind: 'skip' | 'roundup';
  merchant: string | null;      // ledger merchant it attaches to; null = every impulse purchase
  label: string;                // sentence case, ≤ 40 chars
  amountCents: Cents;           // skip: the amount moved per trigger; roundup: the rounding unit
  targetVaultId: string | null; // null = the primary goal; else a vault id
  enabled: boolean;
  sweptIds: string[];           // roundup: ledger ids already swept
  movedCents: Cents;            // lifetime total this rule moved
}

export interface AppState {
  version: 2;
  seededAt: string;
  profile: Profile;
  goals: Goal[];
  vaults: Vault[];
  ledger: LedgerItem[];
  primaryGoalId: string | null;
  redirectedIds: string[];
  autoSweep: boolean;
  rules: SavingsRule[];
}

export interface GoalModel {
  goal: Goal;
  funded: boolean;
  isPrimary: boolean;
  effectiveAllocationCents: Cents;
  rateCents: Cents;
  boostCents: Cents;
  /** Projected month-end sweep of the unspent buffer: the primary's only, while auto-sweep is on. Never a deposit. */
  rolloverCents: Cents;
  remainingCents: Cents;
  etaDays: number;
  etaDate: Date | null;
  progress: number;
}

export interface Model {
  surplusCents: Cents;
  allocatedCents: Cents;
  leftoverCents: Cents;
  impulseLumpCents: Cents;
  recurringRedirectCents: Cents;
  primaryGoalId: string | null;
  velocityCents: Cents;
  totalSavedCents: Cents;
  safeToSpendCents: Cents;
  vaultTotals: Record<string, Cents>;
  goals: GoalModel[];
}

export interface DepositPlan {
  amountCents: Cents;
  draws: { vaultId: string; cents: Cents }[];
}

/** The fields a person edits on a goal. An edit carries only the ones that changed. */
export type GoalEdit = Partial<Pick<Goal, 'name' | 'category' | 'targetCents' | 'vaultId'>>;

export interface NewGoalInput {
  name: string;
  category: string;
  targetCents: Cents;
  startingCents: Cents;
  vaultId: string;
  allocationCents: Cents;
  makePrimary: boolean;
}
