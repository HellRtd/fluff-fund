// Set-up for the Firestore rule suites: the emulator environment, the three test identities, the seeded
// fund, and write batches in the Data contract's shape (the shape Task 4's writer sends). Runs only
// under `npm run test:emulator`, which starts the Auth and Firestore emulators.
import { randomUUID } from 'node:crypto';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  doc,
  serverTimestamp,
  setLogLevel,
  writeBatch,
  type FieldValue,
  type Firestore,
} from 'firebase/firestore';
import { readRules, TEST_OWNER_UID, withOwner } from '../../scripts/emulator-rules.mjs';
import { DEFAULT_SWITCHES, type Switches } from '../../src/lib/access';
import {
  COLLECTIONS,
  diffDocs,
  FUND_ID,
  moneyDeltas,
  toDocs,
  type ChangeArea,
  type ChangeKind,
  type DocData,
} from '../../src/lib/fundDocs';
import { createSeedState } from '../../src/lib/seed';
import type { AppState } from '../../src/lib/types';

// Each refused write would print a gRPC warning; the assertions report refusals instead.
setLogLevel('error');

export const PROJECT_ID = 'demo-fluff-fund';

export interface Identity {
  uid: string;
  email: string;
}
export const OWNER: Identity = { uid: TEST_OWNER_UID, email: 'owner@example.com' };
export const MEMBER: Identity = { uid: 'test-member', email: 'member@example.com' };
export const OUTSIDER: Identity = { uid: 'test-outsider', email: 'outsider@example.com' };

export const FUND = `funds/${FUND_ID}`;
/** The change record the seeded fund points at. */
export const SEED_CHANGE_ID = 'seed';

export const seedState = (): AppState => createSeedState(new Date(2026, 11, 10, 12));

/** The emulator with firestore.rules loaded, `ownerUid()` replaced as scripts/emulator-rules.mjs does. */
export function startEnvironment(): Promise<RulesTestEnvironment> {
  return initializeTestEnvironment({ projectId: PROJECT_ID, firestore: { rules: withOwner(readRules(), OWNER.uid) } });
}

/** A signed-in client. Google accounts carry a verified email. */
export interface Ctx {
  uid: string;
  db: Firestore;
}
export function signIn(env: RulesTestEnvironment, who: Identity): Ctx {
  const db = env.authenticatedContext(who.uid, { email: who.email, email_verified: true }).firestore();
  return { uid: who.uid, db: db as unknown as Firestore };
}

export interface SeedOptions {
  /** The fund's state, or null for no fund. Default: the seed. */
  state?: AppState | null;
  /** The member doc's switches, or null for no member. Default: DEFAULT_SWITCHES. */
  member?: Switches | null;
  /** Invites by email. */
  invites?: Record<string, Switches>;
}

/** Wipes the emulator, then writes the fund, the member doc and the invites with the rules off. */
export async function seedFund(env: RulesTestEnvironment, options: SeedOptions = {}): Promise<void> {
  const { state = seedState(), member = DEFAULT_SWITCHES, invites = {} } = options;
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore() as unknown as Firestore;
    const batch = writeBatch(db);
    if (state) {
      const docs = toDocs(state);
      batch.set(doc(db, FUND), { ...docs.fund, ownerUid: OWNER.uid, ownerName: 'Owner', changeId: SEED_CHANGE_ID, changedBy: OWNER.uid });
      for (const c of COLLECTIONS) for (const [id, data] of Object.entries(docs[c])) batch.set(doc(db, `${FUND}/${c}/${id}`), data);
      batch.set(doc(db, `${FUND}/changes/${SEED_CHANGE_ID}`), {
        by: OWNER.uid,
        at: serverTimestamp(),
        area: 'backups',
        kind: 'replace',
        text: 'created the shared fund.',
        deltas: {},
      });
    }
    if (member) {
      batch.set(doc(db, `${FUND}/members/${MEMBER.uid}`), {
        email: MEMBER.email,
        name: 'Member',
        switches: member,
        joinedAt: serverTimestamp(),
      });
    }
    for (const [email, switches] of Object.entries(invites)) {
      batch.set(doc(db, `${FUND}/invites/${email}`), { email, switches, invitedAt: serverTimestamp() });
    }
    await batch.commit();
  });
}

/** Changes the member's switches with the rules off. */
export async function setMemberSwitches(env: RulesTestEnvironment, patch: Partial<Switches>): Promise<void> {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore() as unknown as Firestore;
    const batch = writeBatch(db);
    batch.update(doc(db, `${FUND}/members/${MEMBER.uid}`), { switches: { ...DEFAULT_SWITCHES, ...patch } });
    await batch.commit();
  });
}

/** One document write, with its full path from the database root. */
export interface PlannedWrite {
  path: string;
  op: 'set' | 'update' | 'delete';
  data?: DocData;
}

export interface ChangeRecord {
  by: string;
  at: FieldValue;
  area: ChangeArea;
  kind: ChangeKind;
  text: string;
  deltas: Record<string, number>;
  /** On an Undo only: the id of the change it reverses. */
  undoes?: string;
}

export interface Meta {
  area: ChangeArea;
  kind: ChangeKind;
  text: string;
}

/**
 * A batch as the writer sends it. Tests that forge a write edit `writes` or `change` before `commit()`;
 * `change: null` leaves the change record out.
 */
export interface FundBatch {
  changeId: string;
  writes: PlannedWrite[];
  change: ChangeRecord | null;
  commit(): Promise<void>;
}

const fullPath = (path: string) => (path === 'fund' ? FUND : `${FUND}/${path}`);

/** The write for `path` in the batch. Throws when the batch has none. */
export function writeAt(batch: FundBatch, path: string): PlannedWrite {
  const found = batch.writes.find((w) => w.path === fullPath(path));
  if (!found) throw new Error(`The batch writes nothing at ${path}.`);
  return found;
}

/**
 * The Data contract around `writes`: the fund doc gets a new changeId and changedBy, and
 * changes/{changeId} records who, when, the area, kind, text and money deltas. An Undo of change
 * `undoes` is written as changes/undo-{undoes} and carries `undoes`.
 */
export function fundBatch(
  ctx: Ctx,
  writes: PlannedWrite[],
  meta: Meta,
  deltas: Record<string, number> = {},
  undoes?: string,
): FundBatch {
  const changeId = undoes === undefined ? randomUUID() : `undo-${undoes}`;
  const stamp = { changeId, changedBy: ctx.uid };
  const fund = writes.find((w) => w.path === FUND);
  if (fund) fund.data = { ...fund.data, ...stamp };
  else writes.push({ path: FUND, op: 'update', data: stamp });
  const batch: FundBatch = {
    changeId,
    writes,
    change: { by: ctx.uid, at: serverTimestamp(), ...meta, deltas, ...(undoes === undefined ? {} : { undoes }) },
    async commit() {
      const out = writeBatch(ctx.db);
      for (const w of batch.writes) {
        const ref = doc(ctx.db, w.path);
        if (w.op === 'set') out.set(ref, w.data ?? {});
        else if (w.op === 'update') out.update(ref, w.data ?? {});
        else out.delete(ref);
      }
      if (batch.change) out.set(doc(ctx.db, `${FUND}/changes/${batch.changeId}`), batch.change);
      await out.commit();
    },
  };
  return batch;
}

/**
 * The batch that turns `before` into `after`, built with diffDocs and moneyDeltas. With `before` null
 * it creates the fund. A goal or vault whose cents change carries the batch's changeId. A `replace`
 * records no deltas, since a restore can change more than the 5 the contract allows. With `undoes`,
 * the batch is the Undo of that change.
 */
export function batchFor(ctx: Ctx, before: AppState | null, after: AppState, meta: Meta, undoes?: string): FundBatch {
  const deltas = before && meta.kind !== 'replace' ? moneyDeltas(before, after) : {};
  let writes: PlannedWrite[];
  if (before) {
    writes = diffDocs(before, after).map((w) => ({ path: fullPath(w.path), op: w.op, data: w.data }));
  } else {
    const docs = toDocs(after);
    writes = [{ path: FUND, op: 'set', data: { ...docs.fund, ownerUid: OWNER.uid, ownerName: 'Owner' } }];
    for (const c of COLLECTIONS) {
      for (const [id, data] of Object.entries(docs[c])) writes.push({ path: `${FUND}/${c}/${id}`, op: 'set', data });
    }
  }
  const batch = fundBatch(ctx, writes, meta, deltas, undoes);
  for (const w of batch.writes) {
    const key = w.path.slice(FUND.length + 1);
    if (w.op !== 'delete' && key in deltas) w.data = { ...w.data, changeId: batch.changeId };
  }
  return batch;
}

/** A people change: invites and members, with the fund stamp and a change record in area `people`. */
export function peopleBatch(ctx: Ctx, writes: PlannedWrite[], text: string): FundBatch {
  return fundBatch(ctx, writes, { area: 'people', kind: 'edit', text });
}

/** A member doc as the self-join writes it. */
export function memberDoc(who: Identity, switches: Switches): DocData {
  return { email: who.email, name: 'Joiner', switches, joinedAt: serverTimestamp() };
}
