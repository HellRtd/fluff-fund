// One write per pause (architecture P2). A slider or canvas drag calls its action on every step;
// this writer holds the commits of one subject until `quietMs` passes with no new step, then sends
// them as one commit, from the first before to the last after. Writes reach the inner writer one at a
// time, in the order the store made them.
import type { AppState } from '../lib/types';
import type { ChangeMeta, FundWriter, WriteResult } from './fundWriter';

interface Pending {
  before: AppState;
  after: AppState;
  meta: ChangeMeta;
  timer: ReturnType<typeof setTimeout> | undefined;
  waiters: ((result: WriteResult) => void)[];
}

/**
 * Commits with the same `meta.subject` merge while each starts where the last one ended and comes
 * within `quietMs` of it. A commit for another subject, a `transact` and a `flush` send the waiting
 * commit first. Every commit merged into one write resolves with that write's one result object.
 */
export function coalescingWriter(inner: FundWriter, quietMs = 250): FundWriter {
  let pending: Pending | null = null;
  let queue: Promise<unknown> = Promise.resolve();

  /** Runs `task` once every write queued before it has finished. */
  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = queue.then(task);
    queue = run.catch(() => undefined);
    return run;
  }

  function sendPending(): void {
    const sent = pending;
    if (!sent) return;
    pending = null;
    clearTimeout(sent.timer);
    const settle = (result: WriteResult) => {
      for (const resolve of sent.waiters) resolve(result);
    };
    enqueue(() => inner.commit(sent.before, sent.after, sent.meta)).then(settle, () => settle({ ok: false, reason: 'failed' }));
  }

  return {
    commit(before, after, meta) {
      return new Promise<WriteResult>((resolve) => {
        if (pending && (pending.meta.subject !== meta.subject || pending.after !== before)) sendPending();
        if (pending) {
          clearTimeout(pending.timer);
          pending.after = after;
          pending.meta = meta;
          pending.waiters.push(resolve);
        } else {
          pending = { before, after, meta, timer: undefined, waiters: [resolve] };
        }
        pending.timer = setTimeout(sendPending, quietMs);
      });
    },

    transact(plan, local) {
      sendPending();
      return enqueue(() => inner.transact(plan, local));
    },

    async flush() {
      sendPending();
      await queue;
      await inner.flush();
    },
  };
}
