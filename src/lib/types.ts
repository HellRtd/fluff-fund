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
  fixedBreakdown: { label: string; cents: Cents }[];
}

export interface AppState {
  version: 1;
  seededAt: string;
  profile: Profile;
  goals: Goal[];
  vaults: Vault[];
  ledger: LedgerItem[];
  primaryGoalId: string | null;
  redirectedIds: string[];
}

export interface GoalModel {
  goal: Goal;
  funded: boolean;
  isPrimary: boolean;
  effectiveAllocationCents: Cents;
  rateCents: Cents;
  boostCents: Cents;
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

export interface NewGoalInput {
  name: string;
  category: string;
  targetCents: Cents;
  startingCents: Cents;
  vaultId: string;
  allocationCents: Cents;
  makePrimary: boolean;
}
