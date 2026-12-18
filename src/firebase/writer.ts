// Writes the fund (architecture P2): each change goes to Firestore as one atomic commit with its
// change record, in the Data contract's shape that firestore.rules check. Every write runs as a
// Firestore transaction. A transaction fails when the client is offline, where a batch would wait in
// a queue and reach Firestore later, so no write is ever queued.
import {
  collection,
  doc,
  runTransaction,
  serverTimestamp,
  type DocumentReference,
  type Firestore,
  type Transaction,
} from 'firebase/firestore';
import { diffDocs, fromDocs, moneyDeltas, toDocs, type ChangeMeta, type DocData } from '../lib/fundDocs';
import type { AppState } from '../lib/types';
import type { FundWriter, TransactResult, WriteResult } from '../state/fundWriter';
import type { SignedIn } from './auth';
import { firebase, FUND_PATH, reasonOf, Stop } from './client';

/** One document write. `path` is relative to funds/main; 'fund' is funds/main itself. */
export interface Write {
  path: string;
  op: 'set' | 'update' | 'delete';
  data?: DocData;
}

/** The writes of one change, or a function that reads inside the transaction, then returns them. */
export type Writes = readonly Write[] | ((tx: Transaction) => Promise<readonly Write[]>);

/** What the change record says about a change. */
export type ChangeNote = Pick<ChangeMeta, 'area' | 'kind' | 'text' | 'undoes'>;

/** Thrown inside transact when the plan refuses the change on the server's figures. */
class Refused extends Error {}

const refOf = (db: Firestore, path: string): DocumentReference =>
  doc(db, path === 'fund' ? FUND_PATH : `${FUND_PATH}/${path}`);

const newChangeId = (db: Firestore): string => doc(collection(db, FUND_PATH, 'changes')).id;

/** A new change id, or undo-{id} for the Undo of change {id}. */
const changeIdFor = (fresh: string, note: ChangeNote): string => (note.undoes === undefined ? fresh : `undo-${note.undoes}`);

/**
 * Stages one change on `tx`: the document writes, funds/main's changeId and changedBy, and
 * changes/{id}. A goal or vault listed in `deltas` carries the change id, as the rules require.
 * The record holds no `subject`: the rules accept only the Data contract's keys.
 */
export function stageChange(
  tx: Transaction,
  db: Firestore,
  uid: string,
  id: string,
  writes: readonly Write[],
  note: ChangeNote,
  deltas: Record<string, number>,
): void {
  const stamp = { changeId: id, changedBy: uid };
  let stamped = false;
  for (const w of writes) {
    const ref = refOf(db, w.path);
    if (w.op === 'delete') {
      tx.delete(ref);
      continue;
    }
    let data = w.data ?? {};
    if (w.path === 'fund') {
      data = { ...data, ...stamp };
      stamped = true;
    } else if (Object.hasOwn(deltas, w.path)) {
      data = { ...data, changeId: id };
    }
    if (w.op === 'set') tx.set(ref, data);
    else tx.update(ref, data);
  }
  if (!stamped) tx.update(refOf(db, 'fund'), stamp);
  tx.set(refOf(db, `changes/${id}`), {
    by: uid,
    at: serverTimestamp(),
    area: note.area,
    kind: note.kind,
    text: note.text,
    deltas,
    ...(note.undoes === undefined ? {} : { undoes: note.undoes }),
  });
}

/**
 * Writes one change. The change id is fixed before the first attempt. If a commit lands but its
 * answer is lost, Firestore's retry finds changes/{id} already there, and the rules refuse to
 * overwrite a change record. The change lands once and the result reads 'denied'; the listeners
 * then show the server's figures.
 */
export async function writeChange(
  uid: string,
  note: ChangeNote,
  deltas: Record<string, number>,
  writes: Writes,
): Promise<WriteResult> {
  const { db } = firebase();
  const id = changeIdFor(newChangeId(db), note);
  try {
    await runTransaction(db, async (tx) => {
      stageChange(tx, db, uid, id, typeof writes === 'function' ? await writes(tx) : writes, note, deltas);
    });
    return { ok: true, changeId: id };
  } catch (error) {
    return { ok: false, reason: reasonOf(error) };
  }
}

/** A replace records no deltas: a restore can change more goals and vaults than a record lists. */
const deltasFor = (meta: ChangeMeta, before: AppState, after: AppState): Record<string, number> =>
  meta.kind === 'replace' ? {} : moneyDeltas(before, after);

/** The fund as the server holds it: funds/main and the goals and vaults `local` lists, read by id. */
async function readFund(tx: Transaction, db: Firestore, local: AppState): Promise<AppState> {
  const read = (ids: { id: string }[], coll: string) => Promise.all(ids.map((item) => tx.get(refOf(db, `${coll}/${item.id}`))));
  const [fund, goals, vaults] = await Promise.all([tx.get(refOf(db, 'fund')), read(local.goals, 'goals'), read(local.vaults, 'vaults')]);
  const docs = toDocs(local);
  const state = fromDocs({
    fund: fund.data(),
    goals: goals.filter((s) => s.exists()).map((s) => s.data()),
    vaults: vaults.filter((s) => s.exists()).map((s) => s.data()),
    ledger: Object.values(docs.ledger),
    rules: Object.values(docs.rules),
  });
  if (!state) throw new Stop('failed');
  return state;
}

export function createFundWriter(user: SignedIn): FundWriter {
  return {
    async commit(before, after, meta) {
      const writes = diffDocs(before, after);
      if (writes.length === 0) return { ok: true };
      return writeChange(user.uid, meta, deltasFor(meta, before, after), writes);
    },

    // Firestore re-runs the transaction when the other person changed a goal or vault it read, so
    // `plan` always sees the figures the write lands on.
    async transact(plan, local): Promise<TransactResult> {
      const { db } = firebase();
      const fresh = newChangeId(db);
      try {
        return await runTransaction(db, async (tx): Promise<TransactResult> => {
          const current = await readFund(tx, db, local);
          const planned = plan(current);
          if (!planned) throw new Refused();
          const writes = diffDocs(current, planned.state);
          if (writes.length === 0) return { ok: true, ...planned };
          const id = changeIdFor(fresh, planned.meta);
          stageChange(tx, db, user.uid, id, writes, planned.meta, deltasFor(planned.meta, current, planned.state));
          return { ok: true, ...planned, changeId: id };
        });
      } catch (error) {
        return { ok: false, reason: error instanceof Refused ? 'refused' : reasonOf(error) };
      }
    },

    // Nothing waits here: each commit is sent at once. The store's coalescing writer holds commits.
    flush: async () => {},
  };
}
