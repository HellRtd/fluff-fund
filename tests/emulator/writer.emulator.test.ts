// src/firebase/* against the Auth and Firestore emulators, with firestore.rules loaded. Each person is a
// signed-in client with its own copy of the Firebase SDK, as on two devices: vitest.emulator.config.ts
// inlines Firebase, so vi.resetModules() before the imports gives each client a fresh copy.
// Run with `npm run test:emulator`.
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, setDoc, Timestamp, updateDoc, type Firestore } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { SignedIn } from '../../src/firebase/auth';
import type { FundSnapshot } from '../../src/firebase/fund';
import type { ActivityEntry, People } from '../../src/firebase/people';
import { DEFAULT_SWITCHES, type Switches } from '../../src/lib/access';
import { applyDeposit, planDeposit } from '../../src/lib/finance';
import type { ChangeMeta } from '../../src/lib/fundDocs';
import { formatMoney } from '../../src/lib/money';
import type { AppState } from '../../src/lib/types';
import type { FundWriter, TransactPlan } from '../../src/state/fundWriter';
import { FUND, MEMBER, OUTSIDER, OWNER, SEED_CHANGE_ID, seedFund, seedState, startEnvironment } from './helpers';

// src/firebase/config.ts reads this when a client's modules load.
vi.stubEnv('VITE_FIREBASE_EMULATORS', '1');

const DEPOSIT: ChangeMeta = { area: 'deposits', kind: 'move', text: 'added Rs 5,000 to Leica Q3.', subject: 'quickFund:leica' };
const ALL_ON: Switches = { deposits: true, goals: true, vaults: true, rules: true, backups: true };

interface Client {
  user: SignedIn;
  writer: FundWriter;
  fund: typeof import('../../src/firebase/fund');
  people: typeof import('../../src/firebase/people');
  close(): Promise<void>;
}

/** A client signed in through emulatorSignIn, with its own Firebase app, Auth and Firestore. */
async function connect(as: 'owner' | 'member' | 'outsider'): Promise<Client> {
  vi.resetModules();
  const auth = await import('../../src/firebase/auth');
  const fund = await import('../../src/firebase/fund');
  const people = await import('../../src/firebase/people');
  const { createFundWriter } = await import('../../src/firebase/writer');
  const { firebase } = await import('../../src/firebase/client');
  const firestore = await import('firebase/firestore');
  // A refused write logs a warning; the assertions report refusals instead.
  firestore.setLogLevel('error');
  await auth.emulatorSignIn(as);
  const user = await new Promise<SignedIn>((resolve) => {
    const stop = auth.watchUser((u) => {
      if (u) {
        stop();
        resolve(u);
      }
    });
  });
  return {
    user,
    writer: createFundWriter(user),
    fund,
    people,
    async close() {
      await auth.signOutUser();
      await firestore.terminate(firebase().db);
    },
  };
}

/** Collects a subscription's emissions; `until` resolves with the first that matches. */
function collect<T>(start: (on: (v: T) => void, onError: (reason: 'denied' | 'failed') => void) => () => void) {
  const seen: T[] = [];
  const waiting: { match: (v: T) => boolean; resolve: (v: T) => void }[] = [];
  const errors: string[] = [];
  const stop = start(
    (v) => {
      seen.push(v);
      for (const w of [...waiting]) {
        if (w.match(v)) {
          waiting.splice(waiting.indexOf(w), 1);
          w.resolve(v);
        }
      }
    },
    (reason) => errors.push(reason),
  );
  return {
    seen,
    errors,
    stop,
    until(match: (v: T) => boolean = () => true, ms = 5000): Promise<T> {
      const hit = seen.find(match);
      if (hit !== undefined) return Promise.resolve(hit);
      return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`No matching emission in ${ms} ms; errors: ${errors.join(', ')}`)), ms);
        waiting.push({ match, resolve: (v) => (clearTimeout(timer), resolve(v)) });
      });
    },
  };
}

let env: RulesTestEnvironment;
let owner: Client;
let member: Client;
let outsider: Client;
let seed: AppState;

beforeAll(async () => {
  env = await startEnvironment();
  owner = await connect('owner');
  member = await connect('member');
  outsider = await connect('outsider');
});
afterAll(async () => {
  for (const c of [owner, member, outsider]) await c?.close();
  await env.cleanup();
});
beforeEach(async () => {
  seed = seedState();
  await seedFund(env);
});

function deposit(state: AppState, goalId: string, cents: number): AppState {
  const plan = planDeposit(state, goalId, cents);
  if (!plan) throw new Error(`No deposit plan for ${goalId}.`);
  return applyDeposit(state, goalId, plan);
}

/** A quick-fund to Leica as the store plans it: capped by planDeposit, refused when it returns null. */
const quickFund =
  (cents: number): TransactPlan =>
  (current) => {
    const plan = planDeposit(current, 'leica', cents);
    if (!plan) return null;
    const text = `added ${formatMoney(plan.amountCents)} to Leica Q3.`;
    return { state: applyDeposit(current, 'leica', plan), meta: { ...DEPOSIT, text } };
  };

/** A stored document, read with the rules off. */
async function stored(path: string): Promise<Record<string, unknown> | undefined> {
  let data: Record<string, unknown> | undefined;
  await env.withSecurityRulesDisabled(async (ctx) => {
    data = (await getDoc(doc(ctx.firestore() as unknown as Firestore, path))).data();
  });
  return data;
}

/** Every change record by id, read with the rules off. */
async function storedChanges(): Promise<Record<string, Record<string, unknown>>> {
  const out: Record<string, Record<string, unknown>> = {};
  await env.withSecurityRulesDisabled(async (ctx) => {
    const snap = await getDocs(collection(ctx.firestore() as unknown as Firestore, `${FUND}/changes`));
    for (const d of snap.docs) out[d.id] = d.data();
  });
  return out;
}

/** A snapshot the server confirmed. A client's memory cache can deliver an earlier test's figures first. */
const fromServer = (s: FundSnapshot) => !s.fromCache;

const changeIdOf = (result: { ok: boolean; changeId?: string }): string => {
  if (!result.ok || !result.changeId) throw new Error('The write reported no change id.');
  return result.changeId;
};

describe('emulatorSignIn', () => {
  test('signing in again as an account that exists sends no request the emulator refuses', async () => {
    vi.resetModules();
    const auth = await import('../../src/firebase/auth');
    const { firebase } = await import('../../src/firebase/client');
    const firestore = await import('firebase/firestore');
    const real = globalThis.fetch;
    const refused: string[] = [];
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const res = await real(input, init);
      if (!res.ok) refused.push(`${res.status} ${String(input)}`);
      return res;
    });
    try {
      // beforeAll signed the owner in once, so the account exists.
      await auth.emulatorSignIn('owner');
      expect(firebase().auth.currentUser?.uid).toBe(OWNER.uid);
      expect(refused).toEqual([]);
    } finally {
      spy.mockRestore();
      await auth.signOutUser();
      await firestore.terminate(firebase().db);
    }
  });
});

describe('commit', () => {
  test('commit of a Rs 5,000 deposit writes Leica, fixed-deposit, the fund stamp and one change record', async () => {
    const result = await owner.writer.commit(seed, deposit(seed, 'leica', 500000), DEPOSIT);
    const id = changeIdOf(result);
    expect(await stored(FUND)).toMatchObject({ changeId: id, changedBy: OWNER.uid });
    expect(await stored(`${FUND}/goals/leica`)).toMatchObject({ savedCents: 199000000, changeId: id });
    expect(await stored(`${FUND}/vaults/fixed-deposit`)).toMatchObject({ freeCashCents: 11500000, changeId: id });
    const changes = await storedChanges();
    expect(Object.keys(changes).sort()).toEqual([id, SEED_CHANGE_ID].sort());
    // The rules accept no `subject` key, so the record holds the Data contract's fields only.
    expect(changes[id]).toEqual({
      by: OWNER.uid,
      at: expect.any(Timestamp),
      area: 'deposits',
      kind: 'move',
      text: 'added Rs 5,000 to Leica Q3.',
      deltas: { 'goals/leica': 500000, 'vaults/fixed-deposit': -500000 },
    });
  });

  test("the owner's deposit, then its Undo through commit, is accepted as changes/undo-{id}", async () => {
    const after = deposit(seed, 'leica', 500000);
    const id = changeIdOf(await owner.writer.commit(seed, after, DEPOSIT));
    const undo: ChangeMeta = { ...DEPOSIT, text: 'undid a change (added Rs 5,000 to Leica Q3.).', undoes: id };
    expect(await owner.writer.commit(after, seed, undo)).toEqual({ ok: true, changeId: `undo-${id}` });
    expect(await stored(`${FUND}/goals/leica`)).toMatchObject({ savedCents: 198500000 });
    expect(await stored(`${FUND}/vaults/fixed-deposit`)).toMatchObject({ freeCashCents: 12000000 });
    expect((await storedChanges())[`undo-${id}`]).toMatchObject({
      undoes: id,
      deltas: { 'goals/leica': -500000, 'vaults/fixed-deposit': 500000 },
    });
  });

  test("commit returns { ok: false, reason: 'denied' } for a member seal with Vaults off", async () => {
    const sealed = { ...seed, vaults: seed.vaults.map((v) => (v.id === 'money-market' ? { ...v, sealed: true } : v)) };
    const meta: ChangeMeta = { area: 'vaults', kind: 'edit', text: 'sealed Money Market Fund.', subject: 'sealVault:money-market' };
    expect(await member.writer.commit(seed, sealed, meta)).toEqual({ ok: false, reason: 'denied' });
    expect(await stored(`${FUND}/vaults/money-market`)).toMatchObject({ sealed: false });
    expect(await stored(FUND)).toMatchObject({ changeId: SEED_CHANGE_ID });
  });
});

describe('transact', () => {
  test("transact caps a second deposit at what the goal still needs after the other client's deposit", async () => {
    // The member's Rs 162,000 leaves Leica Rs 3,000 short of its target.
    const first = await member.writer.commit(seed, deposit(seed, 'leica', 16200000), { ...DEPOSIT, text: 'added Rs 162,000 to Leica Q3.' });
    expect(first).toMatchObject({ ok: true });
    // The owner's page still shows the seed, so it asks for Rs 5,000.
    const result = await owner.writer.transact(quickFund(500000), seed);
    expect(result).toMatchObject({ ok: true, meta: { text: `added ${formatMoney(300000)} to Leica Q3.` } });
    if (!result.ok) throw new Error('unreachable');
    expect(result.state.goals.find((g) => g.id === 'leica')!.savedCents).toBe(215000000);
    expect(await stored(`${FUND}/goals/leica`)).toMatchObject({ savedCents: 215000000, allocationCents: 0 });
    // fixed-deposit gave all it had to the member's deposit; the buffer gave Rs 42,000 and Rs 3,000.
    expect(await stored(`${FUND}/vaults/buffer`)).toMatchObject({ freeCashCents: 24000000 });
    expect((await storedChanges())[changeIdOf(result)]).toMatchObject({
      by: OWNER.uid,
      deltas: { 'goals/leica': 300000, 'vaults/buffer': -300000 },
    });
  });

  test("transact returns { ok: false, reason: 'refused' } when unsealed vaults lack the cash", async () => {
    const drained = { ...seed, vaults: seed.vaults.map((v) => (v.sealed ? v : { ...v, freeCashCents: v.id === 'buffer' ? 100 : 0 })) };
    await seedFund(env, { state: drained });
    expect(await owner.writer.transact(quickFund(500000), seed)).toEqual({ ok: false, reason: 'refused' });
    expect(await stored(FUND)).toMatchObject({ changeId: SEED_CHANGE_ID });
  });
});

describe('subscribeFund', () => {
  test("subscribeFund on the member delivers the owner's committed state within 2000 ms", async () => {
    const fund = collect<FundSnapshot>(member.fund.subscribeFund);
    try {
      const first = await fund.until(fromServer);
      expect(first).toEqual({ state: seed, exists: true, fromCache: false, changedBy: OWNER.uid, changeId: SEED_CHANGE_ID });
      const after = deposit(seed, 'leica', 500000);
      const started = Date.now();
      const write = owner.writer.commit(seed, after, DEPOSIT);
      const seen = await fund.until((s) => s.state?.goals[0]?.savedCents === 199000000);
      expect(Date.now() - started).toBeLessThan(2000);
      // The snapshot carries the write's change id, so the writer's window can match its echo.
      const id = changeIdOf(await write);
      expect(seen).toEqual({ state: after, exists: true, fromCache: false, changedBy: OWNER.uid, changeId: id });
      expect(fund.errors).toEqual([]);
    } finally {
      fund.stop();
    }
  });

  test('subscribeFund reports state: null when a goal doc holds a string savedCents, written with rules disabled', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore() as unknown as Firestore, `${FUND}/goals/leica`), { savedCents: '199000000' });
    });
    const fund = collect<FundSnapshot>(member.fund.subscribeFund);
    try {
      expect(await fund.until(fromServer)).toEqual({ state: null, exists: true, fromCache: false, changedBy: OWNER.uid, changeId: SEED_CHANGE_ID });
    } finally {
      fund.stop();
    }
  });

  test('createFund uploads a state the member then reads back whole', async () => {
    await seedFund(env, { state: null });
    const id = changeIdOf(await owner.fund.createFund(seed, owner.user));
    expect(await stored(FUND)).toMatchObject({ ownerUid: OWNER.uid, ownerName: owner.user.name, changedBy: OWNER.uid });
    const fund = collect<FundSnapshot>(member.fund.subscribeFund);
    try {
      expect(await fund.until(fromServer)).toEqual({ state: seed, exists: true, fromCache: false, changedBy: OWNER.uid, changeId: id });
    } finally {
      fund.stop();
    }
    const changes = Object.values(await storedChanges());
    expect(changes).toEqual([expect.objectContaining({ area: 'backups', kind: 'replace', text: 'created the shared fund.', deltas: {} })]);
  });

  test("createFund on an existing fund returns { ok: false, reason: 'failed' } and leaves Leica's savedCents unchanged", async () => {
    const other = deposit(seed, 'leica', 500000);
    expect(await owner.fund.createFund(other, owner.user)).toEqual({ ok: false, reason: 'failed' });
    expect(await stored(`${FUND}/goals/leica`)).toMatchObject({ savedCents: 198500000 });
    expect(await stored(FUND)).toMatchObject({ changeId: SEED_CHANGE_ID });
  });
});

describe('restoreFund', () => {
  test('restoreFund over a fund with a corrupt extra goal doc deletes that doc, and the member reads the backup back valid', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore() as unknown as Firestore, `${FUND}/goals/extra`), { id: 'extra', savedCents: 'x' });
    });
    const fund = collect<FundSnapshot>(member.fund.subscribeFund);
    let id = '';
    try {
      expect(await fund.until(fromServer)).toMatchObject({ state: null, exists: true, changeId: SEED_CHANGE_ID });
      id = changeIdOf(await owner.fund.restoreFund(seed, owner.user));
      expect(await fund.until((s) => fromServer(s) && s.changeId === id)).toEqual({
        state: seed,
        exists: true,
        fromCache: false,
        changedBy: OWNER.uid,
        changeId: id,
      });
      expect(fund.errors).toEqual([]);
    } finally {
      fund.stop();
    }
    expect(await stored(`${FUND}/goals/extra`)).toBeUndefined();
    expect(await stored(FUND)).toMatchObject({ ownerUid: OWNER.uid, changedBy: OWNER.uid, changeId: id });
    expect((await storedChanges())[id]).toMatchObject({ area: 'backups', kind: 'replace', text: 'restored a backup.', deltas: {} });
  });
});

describe('activity', () => {
  test('subscribeActivity lists the newest entry first', async () => {
    const activity = collect<ActivityEntry[]>(member.people.subscribeActivity);
    try {
      const first = await activity.until((list) => list.length === 1 && list[0]!.id === SEED_CHANGE_ID);
      expect(first.map((e) => [e.by, e.text])).toEqual([[OWNER.uid, 'created the shared fund.']]);
      const id = changeIdOf(await owner.writer.commit(seed, deposit(seed, 'leica', 500000), DEPOSIT));
      const entries = await activity.until((list) => list.length === 2 && list[0]!.id === id);
      expect(entries.map((e) => [e.id, e.by, e.text])).toEqual([
        [id, OWNER.uid, 'added Rs 5,000 to Leica Q3.'],
        [SEED_CHANGE_ID, OWNER.uid, 'created the shared fund.'],
      ]);
      expect(entries[0]!.at!.getTime()).toBeGreaterThanOrEqual(entries[1]!.at!.getTime());
    } finally {
      activity.stop();
    }
  });
});

describe('people', () => {
  test("invite, then joinWithInvite, then accessOf returns the member role with the invite's switches", async () => {
    const invited: Switches = { ...DEFAULT_SWITCHES, vaults: true };
    expect(await outsider.people.accessOf(outsider.user)).toBe('none');
    expect(await owner.people.invite(' Outsider@Example.com', invited)).toMatchObject({ ok: true });
    expect(await outsider.people.accessOf(outsider.user)).toBe('invited');
    expect(await outsider.people.joinWithInvite(outsider.user)).toMatchObject({ ok: true });
    expect(await outsider.people.accessOf(outsider.user)).toEqual({ role: 'member', switches: invited });
    expect(await stored(`${FUND}/invites/${OUTSIDER.email}`)).toBeUndefined();
    expect(await owner.people.accessOf(owner.user)).toEqual({ role: 'owner', switches: ALL_ON });
  });

  test('subscribePeople follows setSwitches and removePerson, and a removed member has no access', async () => {
    const people = collect<People>(owner.people.subscribePeople);
    try {
      const first = await people.until((p) => p.members.length === 1);
      expect(first).toMatchObject({ ownerUid: OWNER.uid, ownerName: 'Owner', invites: [] });
      expect(first.members).toEqual([
        { uid: MEMBER.uid, email: MEMBER.email, name: 'Member', switches: DEFAULT_SWITCHES, joinedAt: expect.any(Date) },
      ]);

      expect(await owner.people.setSwitches({ uid: MEMBER.uid }, ALL_ON)).toMatchObject({ ok: true });
      await people.until((p) => p.members[0]?.switches.vaults === true);
      expect(await member.people.accessOf(member.user)).toEqual({ role: 'member', switches: ALL_ON });

      expect(await owner.people.invite(OUTSIDER.email, DEFAULT_SWITCHES)).toMatchObject({ ok: true });
      expect(await owner.people.setSwitches({ email: OUTSIDER.email }, ALL_ON)).toMatchObject({ ok: true });
      const invited = await people.until((p) => p.invites[0]?.switches.rules === true);
      expect(invited.invites).toEqual([{ email: OUTSIDER.email, switches: ALL_ON, invitedAt: expect.any(Date) }]);

      expect(await owner.people.removePerson({ uid: MEMBER.uid, email: MEMBER.email })).toMatchObject({ ok: true });
      expect(await owner.people.removePerson({ email: OUTSIDER.email })).toMatchObject({ ok: true });
      await people.until((p) => p.members.length === 0 && p.invites.length === 0);
      expect(await member.people.accessOf(member.user)).toBe('none');
      expect(people.errors).toEqual([]);
    } finally {
      people.stop();
    }
  });

  test('the member cannot invite', async () => {
    expect(await member.people.invite(OUTSIDER.email, ALL_ON)).toEqual({ ok: false, reason: 'denied' });
  });
});
