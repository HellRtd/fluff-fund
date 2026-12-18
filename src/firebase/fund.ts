// Reads the fund live, and creates it (architecture P4): every snapshot passes fromDocs, which runs
// migrateState, so a document from the network is untrusted input.
import { collection, doc, getDocsFromServer } from 'firebase/firestore';
import { COLLECTIONS, fromDocs, toDocs, type Collection } from '../lib/fundDocs';
import type { AppState } from '../lib/types';
import type { WriteResult } from '../state/fundWriter';
import type { SignedIn } from './auth';
import { firebase, FUND_PATH, listenTogether, reasonOf, Stop } from './client';
import { writeChange, type Write } from './writer';

export interface FundSnapshot {
  /** The validated fund, or null when it does not exist or fails validation. */
  state: AppState | null;
  exists: boolean;
  /** True while any part came from the local cache, as when the client is offline. */
  fromCache: boolean;
  /** The uid that wrote the fund's latest change. */
  changedBy: string | null;
  /** The id of the fund's latest change. The writer's window matches it to the id its write returned. */
  changeId: string | null;
}

/** funds/main and its goals, vaults, ledger and rules, once all five have delivered and after each change. */
export function subscribeFund(on: (s: FundSnapshot) => void, onError: (reason: 'denied' | 'failed') => void): () => void {
  const { db } = firebase();
  return listenTogether(
    doc(db, FUND_PATH),
    COLLECTIONS.map((name) => collection(db, FUND_PATH, name)),
    (fund, lists, fromCache) => {
      const data = fund.data();
      const items = (name: Collection) => lists[COLLECTIONS.indexOf(name)]?.docs.map((d) => d.data()) ?? [];
      on({
        state: data
          ? fromDocs({ fund: data, goals: items('goals'), vaults: items('vaults'), ledger: items('ledger'), rules: items('rules') })
          : null,
        exists: fund.exists(),
        fromCache,
        changedBy: typeof data?.changedBy === 'string' ? data.changedBy : null,
        changeId: typeof data?.changeId === 'string' ? data.changeId : null,
      });
    },
    onError,
  );
}

/**
 * The owner's first upload: funds/main and every item, as one `replace`. It reads funds/main in the
 * same transaction and returns 'failed' when the fund exists, so it never writes over shared data (P4).
 */
export function createFund(state: AppState, owner: SignedIn): Promise<WriteResult> {
  const { db } = firebase();
  const docs = toDocs(state);
  const writes: Write[] = [{ path: 'fund', op: 'set', data: { ...docs.fund, ownerUid: owner.uid, ownerName: owner.name } }];
  for (const name of COLLECTIONS) {
    for (const [id, data] of Object.entries(docs[name])) writes.push({ path: `${name}/${id}`, op: 'set', data });
  }
  return writeChange(owner.uid, { area: 'backups', kind: 'replace', text: 'created the shared fund.' }, {}, async (tx) => {
    if ((await tx.get(doc(db, FUND_PATH))).exists()) throw new Stop('failed');
    return writes;
  });
}

/**
 * Restore backup on the invalid screen (P4, P8): funds/main's fields and every item of `backup`
 * written whole, and every stored item the backup lacks deleted, as one `replace`. A transaction
 * cannot read a collection, so the stored ids are read from the server first.
 */
export async function restoreFund(backup: AppState, user: SignedIn): Promise<WriteResult> {
  const { db } = firebase();
  let stored: string[][];
  try {
    stored = await Promise.all(
      COLLECTIONS.map(async (name) => (await getDocsFromServer(collection(db, FUND_PATH, name))).docs.map((d) => d.id)),
    );
  } catch (error) {
    return { ok: false, reason: reasonOf(error) };
  }
  const docs = toDocs(backup);
  const writes: Write[] = [{ path: 'fund', op: 'update', data: docs.fund }];
  COLLECTIONS.forEach((name, i) => {
    for (const [id, data] of Object.entries(docs[name])) writes.push({ path: `${name}/${id}`, op: 'set', data });
    for (const id of stored[i] ?? []) if (!Object.hasOwn(docs[name], id)) writes.push({ path: `${name}/${id}`, op: 'delete' });
  });
  return writeChange(user.uid, { area: 'backups', kind: 'replace', text: 'restored a backup.' }, {}, writes);
}
