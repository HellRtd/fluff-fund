// The store's one door to the shared fund (architecture P2). The store hands it the before and after
// AppState of each change; src/firebase/writer.ts turns that into Firestore writes. This module
// imports no Firebase code, so the store and its Node tests load without the SDK.
import type { ChangeMeta } from '../lib/fundDocs';
import type { AppState } from '../lib/types';

export type { ChangeArea, ChangeKind, ChangeMeta } from '../lib/fundDocs';

/** `changeId` names the change record a write created, for its Undo; a write with nothing to change has none. */
export type WriteResult = { ok: true; changeId?: string } | { ok: false; reason: 'denied' | 'offline' | 'failed' };

/** Runs on the fund as the server holds it. null means the change is not allowed on those figures. */
export type TransactPlan = (current: AppState) => { state: AppState; meta: ChangeMeta } | null;

export type TransactResult =
  | { ok: true; state: AppState; meta: ChangeMeta; changeId?: string }
  | { ok: false; reason: 'refused' | 'denied' | 'offline' | 'failed' };

export interface FundWriter {
  /** Writes the difference between `before` and `after` as one change. */
  commit(before: AppState, after: AppState, meta: ChangeMeta): Promise<WriteResult>;
  /** Reads the server's goals and vaults, runs `plan` on them, and writes the result as one change. */
  transact(plan: TransactPlan, local: AppState): Promise<TransactResult>;
  /** Sends any commit still waiting. */
  flush(): Promise<void>;
}

/** Writes nothing: commits succeed, and transact runs its plan on the local state. The default for Node tests. */
export const nullWriter: FundWriter = {
  commit: async () => ({ ok: true }),
  transact: async (plan, local) => {
    const planned = plan(local);
    return planned ? { ok: true, ...planned } : { ok: false, reason: 'refused' };
  },
  flush: async () => {},
};
