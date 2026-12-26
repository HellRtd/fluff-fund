// firestore.rules against the Firestore emulator: who reads, which switch opens which fields, and that
// money adds up. Run with `npm run test:emulator`.
import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc, type Firestore } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { AREAS, DEFAULT_SWITCHES, type Area, type Switches } from '../../src/lib/access';
import { applyDeposit, planDeposit } from '../../src/lib/finance';
import { planTrigger } from '../../src/lib/rules';
import { createSeedState } from '../../src/lib/seed';
import { MAX_STORED_CENTS } from '../../src/lib/storage';
import {
  createGoal,
  createRule,
  editGoal,
  purchaseGoal,
  removeGoal,
  setPrimaryGoal,
  toggleRedirectItem,
} from '../../src/lib/transitions';
import type { AppState, Goal, Vault } from '../../src/lib/types';
import {
  batchFor,
  FUND,
  fundBatch,
  MEMBER,
  memberDoc,
  OUTSIDER,
  OWNER,
  peopleBatch,
  SEED_CHANGE_ID,
  seedFund,
  seedState,
  setMemberSwitches,
  signIn,
  startEnvironment,
  writeAt,
  type Ctx,
  type Meta,
  type PlannedWrite,
} from './helpers';

const NOW = new Date(2026, 11, 10, 12);
const COLLECTION_NAMES = ['goals', 'vaults', 'ledger', 'rules', 'members', 'invites', 'changes'];
const DEPOSIT: Meta = { area: 'deposits', kind: 'move', text: 'added Rs 5,000 to Leica Q3.' };
const ALL_ON: Switches = { deposits: true, goals: true, vaults: true, rules: true, backups: true };
const NONE: Switches = { deposits: false, goals: false, vaults: false, rules: false, backups: false };
const GOALS_OFF: Switches = { ...DEFAULT_SWITCHES, goals: false };

let env: RulesTestEnvironment;
let owner: Ctx;
let member: Ctx;
let outsider: Ctx;
let seed: AppState;

beforeAll(async () => {
  env = await startEnvironment();
});
afterAll(async () => {
  await env.cleanup();
});
beforeEach(async () => {
  seed = seedState();
  await seedFund(env);
  owner = signIn(env, OWNER);
  member = signIn(env, MEMBER);
  outsider = signIn(env, OUTSIDER);
});

function deposit(state: AppState, goalId: string, cents: number): AppState {
  const plan = planDeposit(state, goalId, cents);
  if (!plan) throw new Error(`No deposit plan for ${goalId}.`);
  return applyDeposit(state, goalId, plan);
}
const withGoal = (s: AppState, id: string, patch: Partial<Goal>): AppState => ({
  ...s,
  goals: s.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)),
});
const withVault = (s: AppState, id: string, patch: Partial<Vault>): AppState => ({
  ...s,
  vaults: s.vaults.map((v) => (v.id === id ? { ...v, ...patch } : v)),
});
const goal = (s: AppState, id: string) => s.goals.find((g) => g.id === id)!;
const vault = (s: AppState, id: string) => s.vaults.find((v) => v.id === id)!;
const must = <T>(v: T | null): T => {
  if (v === null) throw new Error('The transition refused.');
  return v;
};

/** Leica up by `cents`, drawn from `vaultId` as written, whatever the vault holds. */
function forgedDeposit(s: AppState, vaultId: string, cents: number): AppState {
  const raised = withGoal(s, 'leica', { savedCents: goal(s, 'leica').savedCents + cents });
  return withVault(raised, vaultId, { freeCashCents: vault(s, vaultId).freeCashCents - cents });
}

describe('reading', () => {
  test('an outsider cannot read funds/main or any subcollection', async () => {
    await assertFails(getDoc(doc(outsider.db, FUND)));
    for (const name of COLLECTION_NAMES) await assertFails(getDocs(collection(outsider.db, `${FUND}/${name}`)));
  });

  test('the member reads every collection', async () => {
    await assertSucceeds(getDoc(doc(member.db, FUND)));
    for (const name of COLLECTION_NAMES) await assertSucceeds(getDocs(collection(member.db, `${FUND}/${name}`)));
  });
});

describe('the change record', () => {
  test('the owner creates funds/main with a replace change; the member cannot', async () => {
    await seedFund(env, { state: null, member: ALL_ON });
    const create: Meta = { area: 'backups', kind: 'replace', text: 'created the shared fund.' };
    await assertFails(batchFor(member, null, seed, create).commit());
    await assertSucceeds(batchFor(owner, null, seed, create).commit());
    const fund = await getDoc(doc(member.db, FUND));
    expect(fund.get('ownerUid')).toBe(OWNER.uid);
  });

  test('a write without a new change record is refused', async () => {
    const after = deposit(seed, 'leica', 500000);
    const missing = batchFor(member, seed, after, DEPOSIT);
    missing.change = null;
    await assertFails(missing.commit());

    // The seed's record is the owner's, so only its older `at` tells it from a new one.
    for (const who of [member, owner]) {
      const reused = batchFor(who, seed, after, DEPOSIT);
      reused.change = null;
      for (const w of reused.writes) if (w.data && 'changeId' in w.data) w.data.changeId = SEED_CHANGE_ID;
      await assertFails(reused.commit());
    }

    const goalOnly = batchFor(member, seed, after, DEPOSIT);
    goalOnly.writes = goalOnly.writes.filter((w) => w.path !== FUND);
    goalOnly.change = null;
    await assertFails(goalOnly.commit());
  });

  test('a change record cannot be updated or deleted, by the owner or the member', async () => {
    for (const who of [owner, member]) {
      const ref = doc(who.db, `${FUND}/changes/${SEED_CHANGE_ID}`);
      await assertFails(updateDoc(ref, { text: 'changed the record.' }));
      await assertFails(deleteDoc(ref));
    }
  });

  test('a change record with no fund stamp in its batch is refused', async () => {
    const stray = fundBatch(member, [], { area: 'goals', kind: 'edit', text: 'changed the fund.' });
    stray.writes = [];
    await assertFails(stray.commit());
  });

  test('a change record whose `by` is another uid is refused', async () => {
    const batch = batchFor(member, seed, deposit(seed, 'leica', 500000), DEPOSIT);
    batch.change!.by = OWNER.uid;
    await assertFails(batch.commit());
  });
});

describe('deposits', () => {
  test('the member deposits Rs 5,000 to Leica from fixed-deposit with Deposits on', async () => {
    expect(planDeposit(seed, 'leica', 500000)!.draws).toEqual([{ vaultId: 'fixed-deposit', cents: 500000 }]);
    const batch = batchFor(member, seed, deposit(seed, 'leica', 500000), DEPOSIT);
    expect(batch.change!.deltas).toEqual({ 'goals/leica': 500000, 'vaults/fixed-deposit': -500000 });
    await assertSucceeds(batch.commit());
    const leica = await getDoc(doc(member.db, `${FUND}/goals/leica`));
    expect(leica.get('savedCents')).toBe(199000000);
  });

  test('the same deposit with Deposits off is refused', async () => {
    await setMemberSwitches(env, { deposits: false });
    await assertFails(batchFor(member, seed, deposit(seed, 'leica', 500000), DEPOSIT).commit());
  });

  test('a deposit that raises savedCents with no vault fall is refused', async () => {
    const raised = withGoal(seed, 'leica', { savedCents: 199000000 });
    await assertFails(batchFor(member, seed, raised, DEPOSIT).commit());

    // The record claims a vault fall that no vault write makes.
    const claimed = batchFor(member, seed, raised, DEPOSIT);
    claimed.change!.deltas = { 'goals/leica': 500000, 'vaults/fixed-deposit': -500000 };
    await assertFails(claimed.commit());
  });

  test('a deposit that draws from the sealed t-bills vault is refused', async () => {
    expect(vault(seed, 't-bills').sealed).toBe(true);
    await assertFails(batchFor(member, seed, forgedDeposit(seed, 't-bills', 500000), DEPOSIT).commit());
  });

  test('a deposit that leaves a vault below Rs 0 is refused', async () => {
    const after = forgedDeposit(seed, 'fixed-deposit', 15000000);
    expect(vault(after, 'fixed-deposit').freeCashCents).toBe(-3000000);
    await assertFails(batchFor(member, seed, after, DEPOSIT).commit());
  });

  test("a deposit past the goal's target is refused", async () => {
    const after = forgedDeposit(seed, 'buffer', 16500001);
    expect(goal(after, 'leica').savedCents).toBe(goal(after, 'leica').targetCents + 1);
    await assertFails(batchFor(member, seed, after, DEPOSIT).commit());
  });

  test("a deposit or a new goal drawn from all four vaults, and its Undo, stay inside Firestore's read limits", async () => {
    const open = withVault(seed, 't-bills', { sealed: false });
    await seedFund(env, { state: open });
    const funded = deposit(open, 'tokyo', 88000000);
    const batch = batchFor(member, open, funded, DEPOSIT);
    expect(Object.keys(batch.change!.deltas)).toHaveLength(5);
    await assertSucceeds(batch.commit());
    await assertSucceeds(batchFor(member, funded, open, DEPOSIT, batch.changeId).commit());

    // The Undo of a new goal deletes it: its change record reads 9 documents, the most of any action.
    const input = { name: 'Studio', category: 'Studio', targetCents: 100000000, startingCents: 88000000, vaultId: 'money-market', allocationCents: 0, makePrimary: false };
    const added = must(createGoal(open, input, NOW)).state;
    const meta: Meta = { area: 'goals', kind: 'move', text: 'added the goal Studio.' };
    const create = batchFor(member, open, added, meta);
    expect(Object.keys(create.change!.deltas)).toHaveLength(5);
    await assertSucceeds(create.commit());
    await assertSucceeds(batchFor(member, added, open, meta, create.changeId).commit());
  });

  test('under Deposits the member only draws vaults and raises goals', async () => {
    const vaultToVault = withVault(withVault(seed, 'buffer', { freeCashCents: 28000000 }), 'money-market', { freeCashCents: 8000000 });
    await assertFails(batchFor(member, seed, vaultToVault, DEPOSIT).commit());
    const goalToGoal = withGoal(withGoal(seed, 'leica', { savedCents: 199000000 }), 'tokyo', { savedCents: 214500000 });
    await assertFails(batchFor(member, seed, goalToGoal, DEPOSIT).commit());
    const back = forgedDeposit(seed, 'fixed-deposit', -500000);
    await assertFails(batchFor(member, seed, back, DEPOSIT).commit());
    await assertSucceeds(batchFor(owner, seed, back, DEPOSIT).commit());
  });

  test("the member with Deposits on clears a funded goal's allocation and the primary goal in the deposit batch", async () => {
    const funded = deposit(seed, 'leica', 16500000);
    expect(goal(funded, 'leica')).toMatchObject({ savedCents: 215000000, allocationCents: 0 });
    expect(funded.primaryGoalId).toBeNull();

    const unfundedCleared = withGoal(funded, 'tokyo', { allocationCents: 0 });
    await assertFails(batchFor(member, seed, unfundedCleared, DEPOSIT).commit());
    const primaryMoved = { ...funded, primaryGoalId: 'tokyo' };
    await assertFails(batchFor(member, seed, primaryMoved, DEPOSIT).commit());

    await assertSucceeds(batchFor(member, seed, funded, DEPOSIT).commit());
  });
});

describe('the switches', () => {
  test('the member with Goals off cannot change `allocationCents`', async () => {
    await setMemberSwitches(env, { goals: false });
    const after = withGoal(seed, 'leica', { allocationCents: 5000000 });
    await assertFails(batchFor(member, seed, after, { area: 'goals', kind: 'edit', text: 'set Leica Q3 to Rs 50,000 a month.' }).commit());
    await assertFails(batchFor(member, seed, after, { ...DEPOSIT, kind: 'edit' }).commit());
  });

  test('the member with Goals on changes only the spending budget in the profile', async () => {
    const meta: Meta = { area: 'goals', kind: 'edit', text: 'set the spending budget to Rs 90,000 a month.' };
    const income = { ...seed, profile: { ...seed.profile, netIncomeCents: 90000000 } };
    await assertFails(batchFor(member, seed, income, meta).commit());
    const budget = { ...seed, profile: { ...seed.profile, discretionaryBudgetCents: 9000000 } };
    await assertSucceeds(batchFor(member, seed, budget, meta).commit());
  });

  test('the member with Goals on cannot write cents above MAX_STORED_CENTS, and may write the bound', async () => {
    const meta: Meta = { area: 'goals', kind: 'edit', text: 'set Leica Q3 to Rs 10,000,000,000.' };
    const over = MAX_STORED_CENTS + 1;
    await assertFails(batchFor(member, seed, withGoal(seed, 'leica', { targetCents: over }), meta).commit());
    await assertFails(batchFor(member, seed, withGoal(seed, 'leica', { allocationCents: over }), meta).commit());
    const budget = { ...seed, profile: { ...seed.profile, discretionaryBudgetCents: over } };
    await assertFails(batchFor(member, seed, budget, meta).commit());
    await assertSucceeds(batchFor(member, seed, withGoal(seed, 'leica', { targetCents: MAX_STORED_CENTS }), meta).commit());
  });

  test('the member seals a vault with Vaults on, and is refused with it off', async () => {
    const sealed = withVault(seed, 'money-market', { sealed: true });
    const meta: Meta = { area: 'vaults', kind: 'edit', text: 'sealed Money Market Fund.' };
    await assertFails(batchFor(member, seed, sealed, meta).commit());
    await assertFails(batchFor(member, seed, sealed, { ...meta, area: 'goals' }).commit());
    await setMemberSwitches(env, { vaults: true });
    await assertSucceeds(batchFor(member, seed, sealed, meta).commit());
  });

  test('the member with Savings rules off cannot add a rule', async () => {
    const input = { kind: 'skip' as const, merchant: 'Daraz', amountCents: 120000, targetVaultId: null, label: 'Skip coffee' };
    const after = must(createRule(seed, input)).state;
    const meta: Meta = { area: 'rules', kind: 'edit', text: 'added the rule Skip coffee.' };
    await assertFails(batchFor(member, seed, after, meta).commit());
    await assertFails(batchFor(member, seed, after, { ...meta, area: 'goals' }).commit());
    await setMemberSwitches(env, { rules: true });
    await assertSucceeds(batchFor(member, seed, after, meta).commit());
  });

  test('a round-up under Savings rules moves cash from the buffer to its target vault', async () => {
    await setMemberSwitches(env, { rules: true });
    const swept = must(planTrigger(seed, 'roundup-impulse', NOW));
    const meta: Meta = { area: 'rules', kind: 'move', text: 'ran Round up impulse buys to Rs 500: Rs 550 moved to Money Market Fund.' };
    // A vault rises only by what another vault gives: a goal's fall cannot pay for it.
    const fromGoal = withVault(withGoal(seed, 'tokyo', { savedCents: 214945000 }), 'money-market', { freeCashCents: 7555000 });
    await assertFails(batchFor(member, seed, fromGoal, meta).commit());
    const batch = batchFor(member, seed, swept, meta);
    expect(batch.change!.deltas).toEqual({ 'vaults/buffer': -55000, 'vaults/money-market': 55000 });
    await assertSucceeds(batch.commit());
    expect((await getDoc(doc(member.db, `${FUND}/vaults/buffer`))).get('freeCashCents')).toBe(28445000);
    expect((await getDoc(doc(member.db, `${FUND}/vaults/money-market`))).get('freeCashCents')).toBe(7555000);
  });

  test('the member writes the ledger only through a Backups replace', async () => {
    await setMemberSwitches(env, { ...ALL_ON, backups: false });
    const after: AppState = { ...seed, ledger: seed.ledger.map((i) => (i.id === 'daraz' ? { ...i, note: 'Two pairs' } : i)) };
    const restore: Meta = { area: 'backups', kind: 'replace', text: 'restored a backup.' };
    for (const area of ['deposits', 'goals', 'vaults', 'rules'] as const) {
      await assertFails(batchFor(member, seed, after, { area, kind: 'edit', text: 'changed a purchase.' }).commit());
    }
    await assertFails(batchFor(member, seed, after, restore).commit());
    await setMemberSwitches(env, { backups: true });
    await assertSucceeds(batchFor(member, seed, after, restore).commit());
    await assertSucceeds(batchFor(owner, after, seed, restore).commit());
  });

  test('the member with Backups on runs a `replace`; with it off it is refused', async () => {
    const reset = createSeedState(new Date(2026, 11, 18, 12));
    const meta: Meta = { area: 'backups', kind: 'replace', text: 'reset the fund to demo data.' };
    const batch = batchFor(member, seed, reset, meta);
    expect(batch.writes.length).toBe(20);
    await assertFails(batch.commit());

    // A replace skips the money checks, so it must not pass under another switch.
    await setMemberSwitches(env, { ...ALL_ON, backups: false });
    const raised = withGoal(seed, 'leica', { savedCents: 199000000 });
    await assertFails(batchFor(member, seed, raised, { ...meta, area: 'goals' }).commit());

    await setMemberSwitches(env, { backups: true });
    await assertSucceeds(batchFor(member, seed, reset, meta).commit());
  });

  test('a `spend` deletes Leica with a delta of minus 198,500,000 cents', async () => {
    const after = must(purchaseGoal(seed, 'leica'));
    const meta: Meta = { area: 'goals', kind: 'spend', text: 'marked Leica Q3 purchased.' };
    const forged = batchFor(member, seed, after, meta);
    forged.change!.deltas = { 'goals/leica': -100 };
    await assertFails(forged.commit());
    // A spend takes a whole goal; it never trims one.
    await assertFails(batchFor(member, seed, withGoal(seed, 'leica', { savedCents: 198499900 }), meta).commit());

    const batch = batchFor(member, seed, after, meta);
    expect(batch.change!.deltas).toEqual({ 'goals/leica': -198500000 });
    expect(writeAt(batch, 'goals/tokyo').data).toEqual({ order: 0 });
    await assertSucceeds(batch.commit());
  });
});

describe('undo', () => {
  const UNDO_DEPOSIT: Meta = { ...DEPOSIT, text: 'undid a change (added Rs 5,000 to Leica Q3.).' };
  const PURCHASE: Meta = { area: 'goals', kind: 'spend', text: 'marked Leica Q3 purchased.' };
  const UNDO_PURCHASE: Meta = { ...PURCHASE, text: 'undid a change (marked Leica Q3 purchased.).' };

  /** Commits the member's Rs 5,000 deposit to Leica. */
  async function depositFive(): Promise<{ state: AppState; id: string }> {
    const state = deposit(seed, 'leica', 500000);
    const batch = batchFor(member, seed, state, DEPOSIT);
    await assertSucceeds(batch.commit());
    return { state, id: batch.changeId };
  }

  /** Commits the member's purchase of Leica. */
  async function buyLeica(): Promise<{ state: AppState; id: string }> {
    const state = must(purchaseGoal(seed, 'leica'));
    const batch = batchFor(member, seed, state, PURCHASE);
    await assertSucceeds(batch.commit());
    return { state, id: batch.changeId };
  }

  test('the member undoes their own Rs 5,000 deposit to Leica, and the cents return to fixed-deposit', async () => {
    const done = await depositFive();
    const undo = batchFor(member, done.state, seed, UNDO_DEPOSIT, done.id);
    expect(undo.changeId).toBe(`undo-${done.id}`);
    expect(undo.change!.deltas).toEqual({ 'goals/leica': -500000, 'vaults/fixed-deposit': 500000 });
    await assertSucceeds(undo.commit());
    expect((await getDoc(doc(member.db, `${FUND}/vaults/fixed-deposit`))).get('freeCashCents')).toBe(12000000);
    expect((await getDoc(doc(member.db, `${FUND}/goals/leica`))).get('savedCents')).toBe(198500000);
  });

  test('the same reverse move without an Undo record is refused', async () => {
    const done = await depositFive();
    await assertFails(batchFor(member, done.state, seed, UNDO_DEPOSIT).commit());
    // `undoes` on a record whose id lacks the undo- prefix is refused too.
    const named = batchFor(member, done.state, seed, UNDO_DEPOSIT);
    named.change!.undoes = done.id;
    await assertFails(named.commit());
  });

  test('a second Undo of the same deposit is refused', async () => {
    const done = await depositFive();
    await assertSucceeds(batchFor(member, done.state, seed, UNDO_DEPOSIT, done.id).commit());
    const again = forgedDeposit(seed, 'fixed-deposit', -500000);
    await assertFails(batchFor(member, seed, again, UNDO_DEPOSIT, done.id).commit());
    // Under another record id, the Undo is refused too: the id must be undo-{the original's id}.
    const renamed = batchFor(member, seed, again, UNDO_DEPOSIT, 'another-id');
    renamed.change!.undoes = done.id;
    await assertFails(renamed.commit());
  });

  test("an Undo whose deltas differ from minus the original's is refused", async () => {
    const done = await depositFive();
    const partial = forgedDeposit(done.state, 'fixed-deposit', -400000);
    await assertFails(batchFor(member, done.state, partial, UNDO_DEPOSIT, done.id).commit());
    const elsewhere = forgedDeposit(done.state, 'buffer', -500000);
    await assertFails(batchFor(member, done.state, elsewhere, UNDO_DEPOSIT, done.id).commit());
  });

  test('the member undoes a deposit that funded Leica, restoring its allocation and the primary goal', async () => {
    const funded = deposit(seed, 'leica', 16500000);
    const batch = batchFor(member, seed, funded, DEPOSIT);
    await assertSucceeds(batch.commit());
    await assertFails(batchFor(member, funded, seed, UNDO_DEPOSIT).commit());
    await assertSucceeds(batchFor(member, funded, seed, UNDO_DEPOSIT, batch.changeId).commit());
    expect((await getDoc(doc(member.db, FUND))).get('primaryGoalId')).toBe('leica');
    expect((await getDoc(doc(member.db, `${FUND}/goals/leica`))).get('allocationCents')).toBe(4000000);
  });

  /** Puts the member's empty Deposits move in place with the rules off, as the rules now refuse it. */
  async function plantEmptyMove(id: string): Promise<void> {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as unknown as Firestore;
      await setDoc(doc(db, `${FUND}/changes/${id}`), { by: MEMBER.uid, at: serverTimestamp(), area: 'deposits', kind: 'move', text: 'moved Rs 0.', deltas: {} });
    });
  }

  test('an empty move under Deposits or Savings rules is refused; Goals deletes a goal with Rs 0 as an empty move', async () => {
    await setMemberSwitches(env, { ...GOALS_OFF, rules: true });
    await assertFails(batchFor(member, seed, seed, DEPOSIT).commit());
    await assertFails(batchFor(member, seed, seed, { area: 'rules', kind: 'move', text: 'ran Skip coffee: Rs 0 moved.' }).commit());

    await setMemberSwitches(env, {});
    const bike = { name: 'Bike', category: 'Travel', targetCents: 100000, startingCents: 0, vaultId: 'buffer', allocationCents: 0, makePrimary: false };
    const added = must(createGoal(seed, bike, NOW));
    await assertSucceeds(batchFor(member, seed, added.state, { area: 'goals', kind: 'edit', text: 'added the goal Bike.' }).commit());
    const removed = must(removeGoal(added.state, added.id));
    const del = batchFor(member, added.state, removed, { area: 'goals', kind: 'move', text: 'deleted Bike.' });
    expect(del.change!.deltas).toEqual({});
    await assertSucceeds(del.commit());
  });

  test("with Goals off, an Undo sets no allocation and no primary goal on a goal its deltas leave alone", async () => {
    // Leica is funded with no allocation and nothing is primary.
    const state = { ...withGoal(seed, 'leica', { savedCents: 215000000, allocationCents: 0 }), primaryGoalId: null };
    await seedFund(env, { state, member: GOALS_OFF });
    for (const id of ['empty-a', 'empty-b']) await plantEmptyMove(id);
    await assertFails(batchFor(member, state, withGoal(state, 'tokyo', { allocationCents: 99900000 }), UNDO_DEPOSIT, 'empty-a').commit());
    await assertFails(batchFor(member, state, { ...state, primaryGoalId: 'tokyo' }, UNDO_DEPOSIT, 'empty-b').commit());

    // The Undo of a Tokyo deposit cannot give Leica an allocation: Leica's savings do not fall.
    const toTokyo = deposit(state, 'tokyo', 500000);
    const tokyo = batchFor(member, state, toTokyo, DEPOSIT);
    await assertSucceeds(tokyo.commit());
    await assertFails(batchFor(member, toTokyo, withGoal(state, 'leica', { allocationCents: 4000000 }), UNDO_DEPOSIT, tokyo.changeId).commit());
    await assertSucceeds(batchFor(member, toTokyo, state, UNDO_DEPOSIT, tokyo.changeId).commit());
  });

  test('an Undo sets an allocation only from 0 on a goal it takes back below target, and a primary goal only from none to a goal in its deltas', async () => {
    // Leica stays below target, so its Undo cannot raise its allocation, even from 0.
    const unallocated = withGoal(seed, 'leica', { allocationCents: 0 });
    await seedFund(env, { state: unallocated, member: GOALS_OFF });
    const small = deposit(unallocated, 'leica', 500000);
    const batch = batchFor(member, unallocated, small, DEPOSIT);
    await assertSucceeds(batch.commit());
    await assertFails(batchFor(member, small, seed, UNDO_DEPOSIT, batch.changeId).commit());

    // A deposit that funds Leica but keeps its allocation: the Undo cannot change it, as it is not 0.
    await seedFund(env, { member: GOALS_OFF });
    const kept = withGoal(deposit(seed, 'leica', 16500000), 'leica', { allocationCents: 4000000 });
    const funding = batchFor(member, seed, kept, DEPOSIT);
    await assertSucceeds(funding.commit());
    await assertFails(batchFor(member, kept, withGoal(seed, 'leica', { allocationCents: 9000000 }), UNDO_DEPOSIT, funding.changeId).commit());
    await assertSucceeds(batchFor(member, kept, seed, UNDO_DEPOSIT, funding.changeId).commit());

    // The primary goal changes only from none: here Leica is primary and Tokyo is in the deltas.
    await seedFund(env, { member: GOALS_OFF });
    const toTokyo = deposit(seed, 'tokyo', 500000);
    const tokyo = batchFor(member, seed, toTokyo, DEPOSIT);
    await assertSucceeds(tokyo.commit());
    await assertFails(batchFor(member, toTokyo, { ...seed, primaryGoalId: 'tokyo' }, UNDO_DEPOSIT, tokyo.changeId).commit());

    // From none, only to a goal in the deltas: Tokyo is not in a Leica deposit's.
    const noPrimary = { ...seed, primaryGoalId: null };
    await seedFund(env, { state: noPrimary, member: GOALS_OFF });
    const five = deposit(noPrimary, 'leica', 500000);
    const leica = batchFor(member, noPrimary, five, DEPOSIT);
    await assertSucceeds(leica.commit());
    await assertFails(batchFor(member, five, { ...noPrimary, primaryGoalId: 'tokyo' }, UNDO_DEPOSIT, leica.changeId).commit());
    await assertSucceeds(batchFor(member, five, noPrimary, UNDO_DEPOSIT, leica.changeId).commit());
  });

  test('the member with Savings rules on undoes a skip rule run; the reverse without an Undo is refused', async () => {
    await setMemberSwitches(env, { rules: true });
    const ran = must(planTrigger(seed, 'skip-dining', NOW));
    const meta: Meta = { area: 'rules', kind: 'move', text: 'ran Skip a food delivery: Rs 1,500 moved to Leica Q3.' };
    const batch = batchFor(member, seed, ran, meta);
    await assertSucceeds(batch.commit());
    await assertFails(batchFor(member, ran, seed, meta).commit());
    await assertSucceeds(batchFor(member, ran, seed, meta, batch.changeId).commit());
  });

  test('the member with Goals on undoes a purchase of Leica, recreating it with its savedCents', async () => {
    const bought = await buyLeica();
    const undo = batchFor(member, bought.state, seed, UNDO_PURCHASE, bought.id);
    expect(undo.change!.deltas).toEqual({ 'goals/leica': 198500000 });
    await assertSucceeds(undo.commit());
    const leica = await getDoc(doc(member.db, `${FUND}/goals/leica`));
    expect(leica.get('savedCents')).toBe(198500000);
    expect(leica.get('order')).toBe(0);
  });

  test("the member cannot undo the owner's deposit", async () => {
    const state = deposit(seed, 'leica', 500000);
    const batch = batchFor(owner, seed, state, DEPOSIT);
    await assertSucceeds(batch.commit());
    await assertFails(batchFor(member, state, seed, UNDO_DEPOSIT, batch.changeId).commit());
    await assertSucceeds(batchFor(owner, state, seed, UNDO_DEPOSIT, batch.changeId).commit());
  });

  test("the owner cannot undo the member's deposit", async () => {
    const done = await depositFive();
    await assertFails(batchFor(owner, done.state, seed, UNDO_DEPOSIT, done.id).commit());
    await assertSucceeds(batchFor(member, done.state, seed, UNDO_DEPOSIT, done.id).commit());
  });

  test('a spend recreate without an Undo record is refused', async () => {
    const bought = await buyLeica();
    await assertFails(batchFor(member, bought.state, seed, UNDO_PURCHASE).commit());
    await assertFails(batchFor(owner, bought.state, seed, UNDO_PURCHASE).commit());
  });

  test('an Undo that names a different area or kind than the original is refused', async () => {
    const done = await depositFive();
    // Goals is on and would allow this reverse move; only the area differs from the deposit's.
    await assertFails(batchFor(member, done.state, seed, { ...UNDO_DEPOSIT, area: 'goals' }, done.id).commit());

    const raised = withGoal(seed, 'leica', { allocationCents: 5000000 });
    const edit = batchFor(member, seed, raised, { area: 'goals', kind: 'edit', text: 'set Leica Q3 to Rs 50,000 a month.' });
    await assertSucceeds(edit.commit());
    const asMove: Meta = { area: 'goals', kind: 'move', text: 'undid a change (set Leica Q3 to Rs 50,000 a month.).' };
    await assertFails(batchFor(member, raised, seed, asMove, edit.changeId).commit());
    // Only a move or a spend has an Undo record; an edit's reversal is a plain edit.
    await assertFails(batchFor(member, raised, seed, { ...asMove, kind: 'edit' }, edit.changeId).commit());
  });
});

describe('people', () => {
  const invited: Switches = { ...DEFAULT_SWITCHES, vaults: true };
  const join = (switches: Switches) =>
    peopleBatch(
      outsider,
      [
        { path: `${FUND}/members/${OUTSIDER.uid}`, op: 'set', data: memberDoc(OUTSIDER, switches) },
        { path: `${FUND}/invites/${OUTSIDER.email}`, op: 'delete' },
      ],
      'joined the fund.',
    );

  test("an invited user joins with the invite's switches; a join with other switches is refused", async () => {
    await seedFund(env, { invites: { [OUTSIDER.email]: invited } });
    await assertSucceeds(getDoc(doc(outsider.db, `${FUND}/invites/${OUTSIDER.email}`)));
    await assertFails(join(DEFAULT_SWITCHES).commit());
    await assertSucceeds(join(invited).commit());
    await assertSucceeds(getDoc(doc(outsider.db, FUND)));
  });

  test('an account with an unverified email cannot join on its invite', async () => {
    await seedFund(env, { invites: { [OUTSIDER.email]: invited } });
    const db = env.authenticatedContext(OUTSIDER.uid, { email: OUTSIDER.email, email_verified: false }).firestore();
    const unverified: Ctx = { uid: OUTSIDER.uid, db: db as unknown as Ctx['db'] };
    await assertFails(getDoc(doc(unverified.db, `${FUND}/invites/${OUTSIDER.email}`)));
    const batch = peopleBatch(
      unverified,
      [
        { path: `${FUND}/members/${OUTSIDER.uid}`, op: 'set', data: memberDoc(OUTSIDER, invited) },
        { path: `${FUND}/invites/${OUTSIDER.email}`, op: 'delete' },
      ],
      'joined the fund.',
    );
    await assertFails(batch.commit());
  });

  test('an uninvited user cannot create a member doc', async () => {
    await assertFails(join(DEFAULT_SWITCHES).commit());
    // It may look up its own invite, and finds none. Another address's invite stays closed.
    const own = await assertSucceeds(getDoc(doc(outsider.db, `${FUND}/invites/${OUTSIDER.email}`)));
    expect(own.exists()).toBe(false);
    await assertFails(getDoc(doc(outsider.db, `${FUND}/invites/${MEMBER.email}`)));
  });

  test('the member cannot invite or change switches; the owner can', async () => {
    const invite = (): PlannedWrite => ({
      path: `${FUND}/invites/${OUTSIDER.email}`,
      op: 'set',
      data: { email: OUTSIDER.email, switches: DEFAULT_SWITCHES, invitedAt: serverTimestamp() },
    });
    const switches = (): PlannedWrite => ({ path: `${FUND}/members/${MEMBER.uid}`, op: 'update', data: { switches: ALL_ON } });
    // Under people, and under Goals, which the member holds.
    const asGoals: Meta = { area: 'goals', kind: 'edit', text: 'changed the switches.' };
    await assertFails(peopleBatch(member, [invite()], `invited ${OUTSIDER.email}.`).commit());
    await assertFails(fundBatch(member, [invite()], asGoals).commit());
    await assertFails(peopleBatch(member, [switches()], 'changed the switches.').commit());
    await assertFails(fundBatch(member, [switches()], asGoals).commit());
    await assertSucceeds(peopleBatch(owner, [invite()], `invited ${OUTSIDER.email}.`).commit());
    await assertSucceeds(peopleBatch(owner, [switches()], 'changed the switches.').commit());
  });

  test("after the owner deletes the member doc, the member's next read is refused", async () => {
    await assertSucceeds(getDoc(doc(member.db, FUND)));
    const remove = peopleBatch(owner, [{ path: `${FUND}/members/${MEMBER.uid}`, op: 'delete' }], 'removed Member.');
    await assertSucceeds(remove.commit());
    await assertFails(getDoc(doc(member.db, FUND)));
    await assertFails(getDocs(collection(member.db, `${FUND}/goals`)));
  });
});

describe('the owner', () => {
  test('the owner is bound by the same money checks', async () => {
    await assertFails(batchFor(owner, seed, withGoal(seed, 'leica', { savedCents: 199000000 }), DEPOSIT).commit());
    await assertFails(batchFor(owner, seed, forgedDeposit(seed, 't-bills', 500000), DEPOSIT).commit());
    await assertFails(batchFor(owner, seed, forgedDeposit(seed, 'fixed-deposit', 15000000), DEPOSIT).commit());
    await assertFails(batchFor(owner, seed, forgedDeposit(seed, 'buffer', 16500001), DEPOSIT).commit());
    await assertSucceeds(batchFor(owner, seed, deposit(seed, 'leica', 500000), DEPOSIT).commit());
  });
});

describe('each store action passes with its switch on', () => {
  const only = (area: Area): Switches => Object.fromEntries(AREAS.map((a) => [a, a === area])) as Switches;
  const cases: { action: string; area: Area; kind: Meta['kind']; after: (s: AppState) => AppState }[] = [
    { action: 'quickFund', area: 'deposits', kind: 'move', after: (s) => deposit(s, 'op1', 1000000) },
    {
      action: 'addGoal with starting cents',
      area: 'goals',
      kind: 'move',
      after: (s) =>
        must(
          createGoal(
            s,
            { name: 'Studio monitors', category: 'Studio', targetCents: 30000000, startingCents: 1000000, vaultId: 'money-market', allocationCents: 1000000, makePrimary: false },
            NOW,
          ),
        ).state,
    },
    {
      action: 'editGoal',
      area: 'goals',
      kind: 'edit',
      after: (s) => must(editGoal(s, 'leica', { name: 'Leica M11', category: 'Studio', targetCents: 250000000, vaultId: 'money-market' })),
    },
    { action: 'deleteGoal', area: 'goals', kind: 'move', after: (s) => must(removeGoal(s, 'leica')) },
    { action: 'setPrimary', area: 'goals', kind: 'edit', after: (s) => must(setPrimaryGoal(s, 'tokyo')) },
    { action: 'setAllocation', area: 'goals', kind: 'edit', after: (s) => withGoal(s, 'leica', { allocationCents: 5000000 }) },
    {
      action: 'setDiscretionaryBudget',
      area: 'goals',
      kind: 'edit',
      after: (s) => ({ ...s, profile: { ...s.profile, discretionaryBudgetCents: 9000000 } }),
    },
    { action: 'toggleRedirect', area: 'goals', kind: 'edit', after: (s) => must(toggleRedirectItem(s, 'netflix')).state },
    { action: 'setAutoSweep', area: 'goals', kind: 'edit', after: (s) => ({ ...s, autoSweep: true }) },
    { action: 'unsealVault', area: 'vaults', kind: 'edit', after: (s) => withVault(s, 't-bills', { sealed: false }) },
    { action: 'triggerRule skip', area: 'rules', kind: 'move', after: (s) => must(planTrigger(s, 'skip-dining', NOW)) },
    { action: 'triggerRule roundup', area: 'rules', kind: 'move', after: (s) => must(planTrigger(s, 'roundup-impulse', NOW)) },
    {
      action: 'toggleRule',
      area: 'rules',
      kind: 'edit',
      after: (s) => ({ ...s, rules: s.rules.map((r) => (r.id === 'skip-dining' ? { ...r, enabled: false } : r)) }),
    },
    { action: 'deleteRule', area: 'rules', kind: 'edit', after: (s) => ({ ...s, rules: s.rules.filter((r) => r.id !== 'skip-dining') }) },
    { action: 'restoreBackup', area: 'backups', kind: 'replace', after: (s) => withGoal(s, 'op1', { savedCents: 1000000 }) },
  ];

  test.each(cases)('the member with $area on: $action', async ({ area, kind, after }) => {
    const next = after(seed);
    const meta: Meta = { area, kind, text: 'changed the fund.' };
    await setMemberSwitches(env, NONE);
    await assertFails(batchFor(member, seed, next, meta).commit());
    await setMemberSwitches(env, only(area));
    await assertSucceeds(batchFor(member, seed, next, meta).commit());
  });
});
