import { describe, expect, test } from 'vitest';
import { applyDeposit, planDeposit } from './finance';
import { diffDocs, fromDocs, fundSummary, moneyDeltas, toDocs, type DocData, type FundDocs, type RawFund } from './fundDocs';
import { createSeedState } from './seed';
import { createGoal, purchaseGoal, removeGoal } from './transitions';
import type { NewGoalInput } from './types';

const seed = createSeedState(new Date(2026, 11, 10, 12));

function asRaw(docs: FundDocs, opts: { sortById?: boolean } = {}): RawFund {
  const list = (coll: Record<string, DocData>) => {
    const rows = Object.entries(coll).map(([id, d]) => ({ id, ...d }));
    return opts.sortById ? rows.sort((a, b) => (a.id < b.id ? -1 : 1)) : rows;
  };
  return { fund: docs.fund, goals: list(docs.goals), vaults: list(docs.vaults), ledger: list(docs.ledger), rules: list(docs.rules) };
}

const deposit = () => {
  const plan = planDeposit(seed, 'leica', 500_000)!;
  return applyDeposit(seed, 'leica', plan);
};

const newGoal: NewGoalInput = {
  name: 'Standing desk',
  category: 'Workspace',
  targetCents: 10_000_000,
  startingCents: 1_000_000,
  vaultId: 'fixed-deposit',
  allocationCents: 0,
  makePrimary: false,
};

describe('fromDocs', () => {
  test('toDocs then fromDocs returns the seed unchanged', () => expect(fromDocs(asRaw(toDocs(seed)))).toEqual(seed));

  test('fromDocs keeps the seed goal order when docs arrive sorted by id', () =>
    expect(fromDocs(asRaw(toDocs(seed), { sortById: true }))!.goals.map((g) => g.id)).toEqual([
      'leica',
      'tokyo',
      'reserve',
      'embody',
      'op1',
    ]));

  test('fromDocs puts items without a numeric order after numbered ones, by id', () => {
    const raw = asRaw(toDocs(seed));
    raw.goals = [
      { ...(raw.goals[0] as object), id: 'zed', order: 'x' },
      { ...(raw.goals[1] as object), id: 'abe', order: undefined },
      ...raw.goals.slice(2),
    ];
    const ids = fromDocs(raw)!.goals.map((g) => g.id);
    expect(ids.slice(-2)).toEqual(['abe', 'zed']);
    expect(ids).toHaveLength(5);
  });

  test('fromDocs returns null for a goal whose savedCents is a string', () => {
    const raw = asRaw(toDocs(seed));
    raw.goals = raw.goals.map((g, i) => (i === 0 ? { ...(g as object), savedCents: '100' } : g));
    expect(fromDocs(raw)).toBeNull();
  });

  test('fromDocs returns null when the fund doc is missing', () =>
    expect(fromDocs({ ...asRaw(toDocs(seed)), fund: undefined })).toBeNull());

  test('fromDocs ignores order, changeId, ownerUid, ownerName and changedBy', () => {
    const raw = asRaw(toDocs(seed));
    raw.fund = { ...(raw.fund as object), ownerUid: 'u1', ownerName: 'Heshan', changeId: 'c1', changedBy: 'u1', order: 9 };
    raw.goals = raw.goals.map((g) => ({ ...(g as object), changeId: 'c1' }));
    const state = fromDocs(raw)!;
    expect(state).toEqual(seed);
    for (const key of ['order', 'changeId', 'ownerUid', 'ownerName', 'changedBy']) {
      expect(state).not.toHaveProperty(key);
      expect(state.goals[0]).not.toHaveProperty(key);
    }
  });
});

describe('diffDocs', () => {
  test('a Rs 5,000 deposit to Leica updates savedCents and the fixed-deposit vault, with prev values', () => {
    const writes = diffDocs(seed, deposit());
    expect(writes).toEqual([
      { path: 'goals/leica', op: 'update', data: { savedCents: 199_000_000 }, prev: { savedCents: 198_500_000 } },
      { path: 'vaults/fixed-deposit', op: 'update', data: { freeCashCents: 11_500_000 }, prev: { freeCashCents: 12_000_000 } },
    ]);
  });

  test('deleting Leica deletes the goal, updates its vault and clears primaryGoalId on the fund doc', () => {
    const writes = diffDocs(seed, removeGoal(seed, 'leica')!);
    const leica = seed.goals.find((g) => g.id === 'leica')!;
    expect(writes).toContainEqual({ path: 'goals/leica', op: 'delete', prev: { ...leica, order: 0 } });
    ['tokyo', 'reserve', 'embody', 'op1'].forEach((id, i) =>
      expect(writes).toContainEqual({ path: `goals/${id}`, op: 'update', data: { order: i }, prev: { order: i + 1 } }),
    );
    expect(writes).toContainEqual({
      path: 'vaults/fixed-deposit',
      op: 'update',
      data: { freeCashCents: 12_000_000 + 198_500_000 },
      prev: { freeCashCents: 12_000_000 },
    });
    expect(writes).toContainEqual({ path: 'fund', op: 'update', data: { primaryGoalId: null }, prev: { primaryGoalId: 'leica' } });
    expect(writes).toHaveLength(7);
  });

  test('a new sixth goal sets its doc with order 5', () => {
    const { state, id } = createGoal(seed, newGoal, new Date(2026, 11, 11))!;
    const set = diffDocs(seed, state).find((w) => w.path === `goals/${id}`)!;
    expect(set.op).toBe('set');
    expect(set.data).toMatchObject({ id, name: 'Standing desk', savedCents: 1_000_000, order: 5 });
  });

  test('diffDocs after deleting Leica and adding a goal gives the new goal order 4 and renumbers the rest', () => {
    const { state, id } = createGoal(removeGoal(seed, 'leica')!, newGoal, new Date(2026, 11, 11))!;
    const writes = diffDocs(seed, state);
    expect(writes.find((w) => w.path === `goals/${id}`)!.data).toMatchObject({ order: 4 });
    expect(writes.find((w) => w.path === 'goals/op1')).toEqual({
      path: 'goals/op1',
      op: 'update',
      data: { order: 3 },
      prev: { order: 4 },
    });
  });

  test('diffDocs writes applied to toDocs(before) read back through fromDocs in the order of after', () => {
    const { state: after } = createGoal(removeGoal(seed, 'leica')!, newGoal, new Date(2026, 11, 11))!;
    const docs = toDocs(seed);
    for (const w of diffDocs(seed, after)) {
      if (w.path === 'fund') {
        docs.fund = { ...docs.fund, ...w.data };
        continue;
      }
      const [coll, id] = w.path.split('/') as ['goals' | 'vaults' | 'ledger' | 'rules', string];
      if (w.op === 'delete') delete docs[coll][id];
      else docs[coll][id] = { ...docs[coll][id], ...w.data };
    }
    expect(fromDocs(asRaw(docs, { sortById: true }))!.goals.map((g) => g.id)).toEqual(after.goals.map((g) => g.id));
  });

  test('returns [] for equal states', () => {
    expect(diffDocs(seed, seed)).toEqual([]);
    expect(diffDocs(seed, structuredClone(seed))).toEqual([]);
  });

  test('a profile change is one whole-field update on the fund doc', () => {
    const next = { ...seed, profile: { ...seed.profile, discretionaryBudgetCents: 1 } };
    expect(diffDocs(seed, next)).toEqual([
      { path: 'fund', op: 'update', data: { profile: next.profile }, prev: { profile: seed.profile } },
    ]);
  });
});

describe('moneyDeltas', () => {
  const sum = (d: Record<string, number>) => Object.values(d).reduce((a, b) => a + b, 0);

  test('sums to 0 for a deposit, a delete and a new goal with starting cents', () => {
    const deposited = moneyDeltas(seed, deposit());
    expect(deposited).toEqual({ 'goals/leica': 500_000, 'vaults/fixed-deposit': -500_000 });
    expect(sum(deposited)).toBe(0);

    const deleted = moneyDeltas(seed, removeGoal(seed, 'leica')!);
    expect(deleted).toEqual({ 'goals/leica': -198_500_000, 'vaults/fixed-deposit': 198_500_000 });
    expect(sum(deleted)).toBe(0);

    const { state, id } = createGoal(seed, newGoal, new Date(2026, 11, 11))!;
    const created = moneyDeltas(seed, state);
    expect(created[`goals/${id}`]).toBe(1_000_000);
    expect(sum(created)).toBe(0);
  });

  test('markPurchased on Leica is { "goals/leica": -198500000 }', () =>
    expect(moneyDeltas(seed, purchaseGoal(seed, 'leica')!)).toEqual({ 'goals/leica': -198_500_000 }));

  test('equal states have no deltas', () => expect(moneyDeltas(seed, seed)).toEqual({}));
});

test('fundSummary of the seed is 5 goals and Rs 7,947,000 saved', () =>
  expect(fundSummary(seed)).toEqual({ goals: 5, savedCents: 794_700_000 }));
