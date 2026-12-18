// firestore.rules against the Firestore emulator: who reads, which switch opens which fields, and that
// money adds up. Run with `npm run test:emulator`.
import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, updateDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { AREAS, DEFAULT_SWITCHES, type Area, type Switches } from '../../src/lib/access';
import { applyDeposit, planDeposit } from '../../src/lib/finance';
import { planTrigger } from '../../src/lib/rules';
import { createSeedState } from '../../src/lib/seed';
import {
  createGoal,
  createRule,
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

  test("a deposit drawn from all four vaults stays inside Firestore's read limits", async () => {
    const open = withVault(seed, 't-bills', { sealed: false });
    await seedFund(env, { state: open });
    const after = deposit(open, 'tokyo', 88000000);
    const batch = batchFor(member, open, after, DEPOSIT);
    expect(Object.keys(batch.change!.deltas)).toHaveLength(5);
    await assertSucceeds(batch.commit());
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

  test("the member never writes the ledger; the owner's replace can", async () => {
    await setMemberSwitches(env, { ...ALL_ON, backups: false });
    const after: AppState = { ...seed, ledger: seed.ledger.map((i) => (i.id === 'daraz' ? { ...i, note: 'Two pairs' } : i)) };
    for (const area of ['deposits', 'goals', 'vaults', 'rules'] as const) {
      await assertFails(batchFor(member, seed, after, { area, kind: 'edit', text: 'changed a purchase.' }).commit());
    }
    await assertSucceeds(batchFor(owner, seed, after, { area: 'backups', kind: 'replace', text: 'restored a backup.' }).commit());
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
