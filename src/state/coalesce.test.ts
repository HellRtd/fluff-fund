import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { formatMoney } from '../lib/money';
import { createSeedState } from '../lib/seed';
import type { AppState } from '../lib/types';
import { coalescingWriter } from './coalesce';
import { nullWriter, type ChangeMeta, type FundWriter } from './fundWriter';

const seed = createSeedState(new Date(2026, 11, 10, 12));
const withAllocation = (s: AppState, id: string, cents: number): AppState => ({
  ...s,
  goals: s.goals.map((g) => (g.id === id ? { ...g, allocationCents: cents } : g)),
});
const allocationMeta = (id: string, cents: number): ChangeMeta => ({
  area: 'goals',
  kind: 'edit',
  text: `set ${id} to ${formatMoney(cents)} a month.`,
  subject: `setAllocation:${id}`,
});

/** An inner writer that records the order of its calls. */
function recorder() {
  const calls: string[] = [];
  const inner = {
    commit: vi.fn<FundWriter['commit']>(async (_before, _after, meta) => {
      calls.push(`commit ${meta.subject}`);
      return { ok: true, changeId: `change-${calls.length}` };
    }),
    transact: vi.fn<FundWriter['transact']>(async (plan, local) => {
      calls.push('transact');
      return nullWriter.transact(plan, local);
    }),
    flush: vi.fn<FundWriter['flush']>(async () => {}),
  };
  return { inner, calls };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('coalescingWriter', () => {
  test('twenty setAllocation commits for Leica within 250 ms reach the inner writer as one commit, from the first before to the last after', async () => {
    const { inner } = recorder();
    const writer = coalescingWriter(inner);
    const states = [seed];
    const results = [];
    for (let i = 1; i <= 20; i++) {
      states.push(withAllocation(states[i - 1]!, 'leica', 4_000_000 + i * 100_000));
      results.push(writer.commit(states[i - 1]!, states[i]!, allocationMeta('leica', 4_000_000 + i * 100_000)));
      await vi.advanceTimersByTimeAsync(10);
    }
    expect(inner.commit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(250);
    expect(inner.commit).toHaveBeenCalledTimes(1);
    expect(inner.commit).toHaveBeenCalledWith(states[0], states[20], allocationMeta('leica', 6_000_000));
    // Every merged commit resolves with the one write's result.
    const settled = await Promise.all(results);
    expect(new Set(settled).size).toBe(1);
    expect(settled[0]).toEqual({ ok: true, changeId: 'change-1' });
  });

  test('commits for different subjects are not merged', async () => {
    const { inner, calls } = recorder();
    const writer = coalescingWriter(inner);
    const leica = withAllocation(seed, 'leica', 5_000_000);
    const tokyo = withAllocation(leica, 'tokyo', 7_000_000);
    void writer.commit(seed, leica, allocationMeta('leica', 5_000_000));
    void writer.commit(leica, tokyo, allocationMeta('tokyo', 7_000_000));
    await vi.advanceTimersByTimeAsync(250);
    expect(calls).toEqual(['commit setAllocation:leica', 'commit setAllocation:tokyo']);
    expect(inner.commit).toHaveBeenNthCalledWith(1, seed, leica, allocationMeta('leica', 5_000_000));
    expect(inner.commit).toHaveBeenNthCalledWith(2, leica, tokyo, allocationMeta('tokyo', 7_000_000));
  });

  test('a commit that does not start where the pending one ended is sent on its own', async () => {
    const { inner } = recorder();
    const writer = coalescingWriter(inner);
    const first = withAllocation(seed, 'leica', 5_000_000);
    // A snapshot from the other person replaced the data between the two steps.
    const received = { ...first, autoSweep: true };
    void writer.commit(seed, first, allocationMeta('leica', 5_000_000));
    void writer.commit(received, withAllocation(received, 'leica', 6_000_000), allocationMeta('leica', 6_000_000));
    await vi.advanceTimersByTimeAsync(250);
    expect(inner.commit).toHaveBeenCalledTimes(2);
    expect(inner.commit.mock.calls[0]![1]).toBe(first);
  });

  test('flush sends a pending commit at once', async () => {
    const { inner } = recorder();
    const writer = coalescingWriter(inner);
    const result = writer.commit(seed, withAllocation(seed, 'leica', 5_000_000), allocationMeta('leica', 5_000_000));
    await writer.flush();
    expect(inner.commit).toHaveBeenCalledTimes(1);
    expect(inner.flush).toHaveBeenCalledTimes(1);
    expect(await result).toEqual({ ok: true, changeId: 'change-1' });
    await vi.advanceTimersByTimeAsync(1000);
    expect(inner.commit).toHaveBeenCalledTimes(1);
  });

  test('transact sends pending commits first', async () => {
    const { inner, calls } = recorder();
    const writer = coalescingWriter(inner);
    void writer.commit(seed, withAllocation(seed, 'leica', 5_000_000), allocationMeta('leica', 5_000_000));
    const meta: ChangeMeta = { area: 'goals', kind: 'edit', text: 'turned auto-sweep on.', subject: 'setAutoSweep' };
    const result = await writer.transact((current) => ({ state: { ...current, autoSweep: true }, meta }), seed);
    expect(calls).toEqual(['commit setAllocation:leica', 'transact']);
    expect(result).toMatchObject({ ok: true, meta });
  });

  test('a commit whose inner write throws resolves as failed', async () => {
    const writer = coalescingWriter({ ...nullWriter, commit: () => Promise.reject(new Error('boom')) });
    const result = writer.commit(seed, withAllocation(seed, 'leica', 5_000_000), allocationMeta('leica', 5_000_000));
    await vi.advanceTimersByTimeAsync(250);
    expect(await result).toEqual({ ok: false, reason: 'failed' });
  });
});
