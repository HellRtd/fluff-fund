import { addDays } from './dates';
import type { AppState, Goal, LedgerItem, SavingsRule, Vault } from './types';

const goal = (
  id: string,
  name: string,
  shortName: string,
  category: string,
  targetCents: number,
  savedCents: number,
  allocationCents: number,
  vaultId: string,
  createdAt: string,
): Goal => ({ id, name, shortName, category, targetCents, savedCents, allocationCents, vaultId, createdAt });

const LEDGER: [string, string, string, LedgerItem['kind'], number, number][] = [
  ['daraz', 'Daraz', 'Noise-cancelling earbuds', 'impulse', 4200000, 2],
  ['netflix', 'Netflix', 'Premium plan', 'recurring', 299000, 3],
  ['pickme', 'PickMe Food', 'Late dinner', 'impulse', 465000, 4],
  ['gym', 'Fitness club', 'Monthly membership', 'recurring', 1850000, 5],
  ['odel', 'ODEL', 'Linen shirt', 'impulse', 1480000, 7],
  ['adobe', 'Adobe Creative Cloud', 'All apps', 'recurring', 1790000, 9],
  ['bar', 'Cocktail bar', 'Friday tab', 'impulse', 1120000, 11],
  ['youtube', 'YouTube Premium', 'Family plan', 'recurring', 189000, 12],
  ['icloud', 'iCloud+', '2 TB', 'recurring', 295000, 14],
  ['lounge', 'Airport lounge', 'Day pass', 'impulse', 990000, 16],
  ['coffee', 'Coffee subscription', 'Two bags', 'recurring', 680000, 17],
  ['wine', 'Wine club', 'Two bottles', 'recurring', 1240000, 18],
  ['apple', 'Apple reseller', 'MagSafe charger', 'impulse', 1650000, 20],
  ['spotify', 'Spotify', 'Premium', 'recurring', 74900, 21],
];

export const SEED_RULES: SavingsRule[] = [
  {
    id: 'skip-dining',
    kind: 'skip',
    merchant: 'PickMe Food',
    label: 'Skip a food delivery',
    amountCents: 150000,
    targetVaultId: null,
    enabled: true,
    sweptIds: [],
    movedCents: 0,
  },
  {
    id: 'roundup-impulse',
    kind: 'roundup',
    merchant: null,
    label: 'Round up impulse buys to Rs 500',
    amountCents: 50000,
    targetVaultId: 'money-market',
    enabled: true,
    sweptIds: [],
    movedCents: 0,
  },
];

/** Fresh copies, so no state shares the seed's arrays. */
export const seedRules = (): SavingsRule[] => SEED_RULES.map((r) => ({ ...r, sweptIds: [...r.sweptIds] }));

export function createSeedState(now: Date): AppState {
  const created = now.toISOString();
  const vaults: Vault[] = [
    { id: 'buffer', name: 'Everyday Buffer', kind: 'Savings account', apyBps: 300, freeCashCents: 28500000, sealed: false },
    { id: 'fixed-deposit', name: 'Fixed Deposit Reserve', kind: 'Fixed deposit', apyBps: 850, freeCashCents: 12000000, sealed: false },
    { id: 't-bills', name: 'Treasury Bill Ladder', kind: 'Treasury bills', apyBps: 790, freeCashCents: 40000000, sealed: true },
    { id: 'money-market', name: 'Money Market Fund', kind: 'Unit trust', apyBps: 875, freeCashCents: 7500000, sealed: false },
  ];
  return {
    version: 2,
    seededAt: created,
    profile: {
      netIncomeCents: 85000000,
      fixedCostsCents: 45200000,
      impulseMonthlyAverageCents: 9500000,
      discretionaryBudgetCents: 9500000,
      fixedBreakdown: [
        { label: 'Rent', cents: 18000000 },
        { label: 'Groceries', cents: 7200000 },
        { label: 'Domestic help', cents: 3500000 },
        { label: 'Transport & fuel', cents: 4200000 },
        { label: 'Insurance', cents: 2800000 },
        { label: 'Utilities', cents: 2400000 },
        { label: 'Phone & internet', cents: 1100000 },
        { label: 'Loan', cents: 6000000 },
      ],
    },
    goals: [
      goal('leica', 'Leica Q3 Camera', 'Leica Q3', 'Equipment', 215000000, 198500000, 4000000, 'fixed-deposit', created),
      goal('tokyo', 'Tokyo Sabbatical Fund', 'Tokyo', 'Travel', 320000000, 215000000, 6500000, 't-bills', created),
      goal('reserve', 'Emergency Liquidity Reserve', 'Reserve', 'Reserve', 360000000, 288000000, 6000000, 'fixed-deposit', created),
      goal('embody', 'Herman Miller Embody', 'Embody', 'Workspace', 78000000, 55200000, 2500000, 'fixed-deposit', created),
      goal('op1', 'Teenage Engineering OP-1 Field', 'OP-1', 'Studio', 72000000, 38000000, 1800000, 'money-market', created),
    ],
    vaults,
    ledger: LEDGER.map(([id, merchant, note, kind, amountCents, daysAgo]) => ({
      id,
      merchant,
      note,
      kind,
      amountCents,
      date: addDays(now, -daysAgo).toISOString(),
    })),
    primaryGoalId: 'leica',
    redirectedIds: [],
    autoSweep: false,
    rules: seedRules(),
  };
}
