import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import * as finance from '../lib/finance';
import { applyDeposit, applyFundedRules, computeModel, planDeposit } from '../lib/finance';
import { DEFAULT_SWITCHES } from '../lib/access';
import { moneyDeltas } from '../lib/fundDocs';
import { withBudgetInLimit } from '../lib/router';
import { formatMoney } from '../lib/money';
import { createSeedState } from '../lib/seed';
import type { AppState } from '../lib/types';
import { nullWriter, type ChangeMeta, type FundWriter, type WriteResult } from './fundWriter';
import { createAppStore } from './store';
import { today } from './clock';
import { modelFor } from './model';

const now = new Date(2026, 11, 10, 12);
let st: ReturnType<typeof createAppStore>;
beforeEach(() => {
  st = createAppStore(createSeedState(now));
});

describe('app store', () => {
  test('quickFund stops at zero safe-to-spend', () => {
    let n = 0;
    while (st.getState().quickFund('reserve', 5000000)) n++;
    expect(n).toBeGreaterThan(0);
    expect(st.getState().data.vaults.every((v) => v.freeCashCents >= 0)).toBe(true);
    expect(computeModel(st.getState().data, now).safeToSpendCents).toBeLessThan(5000000);
  });
  test('setAllocation clamps when leftover is nearly zero', () => {
    expect(st.getState().setAllocation('tokyo', 9500000)).toBe(9500000);
    expect(st.getState().setAllocation('op1', 5000000)).toBe(1800000);
  });
  test('un-redirecting below allocations trims and toasts', () => {
    st.getState().toggleRedirect('wine');
    st.getState().setAllocation('tokyo', 10800000);
    st.getState().toggleRedirect('wine');
    const m = computeModel(st.getState().data, now);
    expect(m.allocatedCents).toBeLessThanOrEqual(m.surplusCents);
    expect(st.getState().toasts.at(-1)!.text).toBe('Allocations trimmed to fit your surplus');
  });
  test('deleteGoal returns saved money to its vault and clears primary', () => {
    st.getState().deleteGoal('leica');
    const d = st.getState().data;
    expect(d.primaryGoalId).toBeNull();
    expect(d.vaults.find((v) => v.id === 'fixed-deposit')!.freeCashCents).toBe(210500000);
  });
  test('editGoal pushes an undoable toast', () => {
    const before = st.getState().data;
    expect(st.getState().editGoal('leica', { name: 'Leica M11 Body' })).toBe(true);
    const t = st.getState().toasts.at(-1)!;
    expect(t.text).toBe('Leica M11 updated.');
    st.getState().undoToast(t.id);
    expect(st.getState().data).toBe(before);
  });
  test('editGoal down to the savings funds the goal, frees its allocation and clears the primary; Undo restores all', () => {
    const before = st.getState().data;
    expect(st.getState().editGoal('leica', { targetCents: 198500000 })).toBe(true);
    expect(st.getState().data.goals.find((g) => g.id === 'leica')!.allocationCents).toBe(0);
    expect(st.getState().data.primaryGoalId).toBeNull();
    st.getState().undoToast(st.getState().toasts.at(-1)!.id);
    expect(st.getState().data).toBe(before);
  });
  test('editGoal refuses an invalid edit and changes nothing', () => {
    const before = st.getState().data;
    expect(st.getState().editGoal('tokyo', { vaultId: 'buffer' })).toBe(false);
    expect(st.getState().data).toBe(before);
    expect(st.getState().toasts).toHaveLength(0);
  });
  test('quickFund pushes an undoable toast', () => {
    const before = st.getState().data;
    expect(st.getState().quickFund('leica', 5000000)).toBe(true);
    const t = st.getState().toasts.at(-1)!;
    expect(t.text).toBe(`Added ${formatMoney(5000000)} to Leica Q3.`);
    expect(t.undo?.before).toBe(before);
    st.getState().undoToast(t.id);
    expect(st.getState().data).toBe(before);
    expect(st.getState().toasts.find((x) => x.id === t.id)).toBeUndefined();
  });
  test('a later change strips Undo from standing toasts; undo still works when nothing followed', () => {
    const before = st.getState().data;
    st.getState().quickFund('leica', 5000000);
    const t = st.getState().toasts.at(-1)!;
    st.getState().setDiscretionaryBudget(5000000);
    expect(st.getState().toasts.find((x) => x.id === t.id)!.undo).toBeUndefined();
    st.getState().undoToast(t.id);
    expect(st.getState().data.profile.discretionaryBudgetCents).toBe(5000000);
    st.getState().quickFund('leica', 5000000);
    const u = st.getState().toasts.at(-1)!;
    st.getState().undoToast(u.id);
    expect(st.getState().ui.announcement).toBe('Undone.');
    expect(before.goals.find((g) => g.id === 'leica')!.savedCents).toBeLessThan(
      st.getState().data.goals.find((g) => g.id === 'leica')!.savedCents,
    );
  });
  test('resetDemo bumps resetId so the canvas baseline restarts', () => {
    const id = st.getState().ui.resetId;
    st.getState().resetDemo();
    expect(st.getState().ui.resetId).toBe(id + 1);
  });
  test('addGoal refuses a ninth goal', () => {
    const input = { name: 'Fellow Ode', category: 'Home', targetCents: 9500000, startingCents: 0, vaultId: 'fixed-deposit', allocationCents: 0, makePrimary: false };
    for (let i = 0; i < 3; i++) expect(st.getState().addGoal(input)).not.toBeNull();
    expect(st.getState().addGoal(input)).toBeNull();
    const ids = st.getState().data.goals.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  test('toasts are spoken: announcement mirrors the toast and the id increments', () => {
    const before = st.getState().ui.announcementId;
    st.getState().quickFund('leica', 5000000);
    const { ui, toasts } = st.getState();
    expect(ui.announcement).toBe(toasts.at(-1)!.text);
    expect(ui.announcementId).toBeGreaterThan(before);
  });
  test('announce increments the id even for identical text', () => {
    const a = st.getState().ui.announcementId;
    st.getState().announce('x');
    st.getState().announce('x');
    expect(st.getState().ui.announcement).toBe('x');
    expect(st.getState().ui.announcementId).toBe(a + 2);
  });
  test('keeps at most three toasts', () => {
    for (let i = 0; i < 5; i++) st.getState().pushToast(`t${i}`);
    expect(st.getState().toasts.map((t) => t.text)).toEqual(['t2', 't3', 't4']);
  });
  test('setDiscretionaryBudget clamps to Rs 0 and the promised allocations', () => {
    expect(st.getState().setDiscretionaryBudget(10450000)).toBe(10500000);
    expect(st.getState().setDiscretionaryBudget(99000000)).toBe(12582100);
    expect(st.getState().data.profile.discretionaryBudgetCents).toBe(12582100);
    expect(st.getState().setDiscretionaryBudget(-5)).toBe(0);
  });
  test('un-redirecting with the budget at its max keeps the buffer within its limit', () => {
    for (const g of st.getState().data.goals) st.getState().setAllocation(g.id, 0);
    st.getState().toggleRedirect('gym');
    expect(st.getState().setDiscretionaryBudget(99000000)).toBe(35232100);
    st.getState().toggleRedirect('gym');
    const d = st.getState().data;
    expect(d.profile.discretionaryBudgetCents).toBe(33382100);
    expect(computeModel(d, now).leftoverCents).toBeGreaterThanOrEqual(0);
  });
  test('assignUnassigned gives the exact leftover, off the grid, and announces it', () => {
    st.getState().assignUnassigned('tokyo');
    const d = st.getState().data;
    expect(d.goals.find((g) => g.id === 'tokyo')!.allocationCents).toBe(9582100);
    expect(computeModel(d, now).leftoverCents).toBe(0);
    expect(st.getState().ui.announcement).toBe(`${formatMoney(3082100)} a month assigned to Tokyo.`);
    expect(st.getState().toasts).toHaveLength(0);
    st.getState().assignUnassigned('reserve');
    expect(st.getState().data.goals.find((g) => g.id === 'reserve')!.allocationCents).toBe(6000000);
  });
  test('rebalance moves the pull between goals and announces the new date', () => {
    st.getState().setAllocation('leica', 7000000);
    st.getState().rebalance('leica', 'reserve', 2500000);
    const goals = st.getState().data.goals;
    expect(goals.find((g) => g.id === 'leica')!.allocationCents).toBe(9500000);
    expect(goals.find((g) => g.id === 'reserve')!.allocationCents).toBe(3500000);
    expect(st.getState().ui.announcement).toMatch(/^Moved Rs\u00a025,000 a month from Reserve to Leica Q3\. Leica Q3 now /);
    expect(st.getState().toasts).toHaveLength(0);
    st.getState().rebalance('leica', 'op1', 9900000);
    expect(st.getState().data.goals.find((g) => g.id === 'op1')!.allocationCents).toBe(1800000);
  });
  test('restoreBackup replaces the data and Undo brings it back', () => {
    expect(st.getState().quickFund('leica', 500_000)).toBe(true);
    const before = st.getState().data;
    const seed = createSeedState(now);
    st.getState().restoreBackup(seed);
    expect(st.getState().data).toEqual(withBudgetInLimit(applyFundedRules(seed)));
    const t = st.getState().toasts.at(-1)!;
    expect(t.text).toBe('Backup restored.');
    st.getState().undoToast(t.id);
    expect(st.getState().data).toEqual(before);
  });
  test('a restore and its Undo each start a new canvas baseline; other Undos do not', () => {
    const id0 = st.getState().ui.resetId;
    st.getState().quickFund('leica', 500_000);
    st.getState().undoToast(st.getState().toasts.at(-1)!.id);
    expect(st.getState().ui.resetId).toBe(id0);
    st.getState().restoreBackup({ ...createSeedState(now), profile: { ...createSeedState(now).profile, discretionaryBudgetCents: 5_000_000 } });
    expect(st.getState().ui.resetId).toBe(id0 + 1);
    st.getState().undoToast(st.getState().toasts.at(-1)!.id);
    expect(st.getState().ui.resetId).toBe(id0 + 2);
  });
  describe('one computeModel run on the live data per action (P3)', () => {
    afterEach(() => vi.restoreAllMocks());
    // The page already holds the model for the current data; after the action it reads the new one.
    const runs = (action: () => void) => {
      modelFor(st.getState().data, today());
      const spy = vi.spyOn(finance, 'computeModel');
      action();
      modelFor(st.getState().data, today());
      return spy.mock.calls.length;
    };
    test('rebalance', () => {
      st.getState().setAllocation('leica', 7000000);
      expect(runs(() => st.getState().rebalance('leica', 'reserve', 2500000))).toBe(1);
    });
    test('assignUnassigned', () => {
      expect(runs(() => st.getState().assignUnassigned('tokyo'))).toBe(1);
    });
  });
  test('setAutoSweep persists the flag', () => {
    st.getState().setAutoSweep(true);
    expect(st.getState().data.autoSweep).toBe(true);
  });
});

describe('the store writes through the FundWriter', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const OFFLINE = 'Offline. Changes are paused until you reconnect.';
  const seed = () => createSeedState(now);
  const newGoal = { name: 'Fellow Ode Grinder', category: 'Home', targetCents: 9_500_000, startingCents: 0, vaultId: 'fixed-deposit', allocationCents: 0, makePrimary: false };
  const newRule = { kind: 'skip' as const, merchant: 'Daraz', amountCents: 120_000, targetVaultId: null, label: 'Skip Daraz' };
  const leicaNeeds = (cents: number): AppState => {
    const s = seed();
    return { ...s, goals: s.goals.map((g) => (g.id === 'leica' ? { ...g, savedCents: g.targetCents - cents } : g)) };
  };

  /** A writer that records each change's meta; commits and transacts succeed unless overridden. */
  function recorder(over: Partial<FundWriter> = {}) {
    const metas: ChangeMeta[] = [];
    const writer: FundWriter = {
      commit: vi.fn<FundWriter['commit']>(async (_before, _after, meta) => {
        metas.push(meta);
        return { ok: true, changeId: `change-${metas.length}` };
      }),
      transact: vi.fn<FundWriter['transact']>(async (plan, local) => {
        const planned = plan(local);
        if (!planned) return { ok: false, reason: 'refused' };
        metas.push(planned.meta);
        return { ok: true, ...planned, changeId: `change-${metas.length}` };
      }),
      flush: async () => {},
      ...over,
    };
    return { writer, metas };
  }

  test('a member with Vaults off cannot seal a vault and hears why', () => {
    const { writer } = recorder();
    const store = createAppStore(seed(), writer);
    store.getState().setSession({ role: 'member', switches: DEFAULT_SWITCHES });
    const before = store.getState().data;
    expect(store.getState().can('vaults')).toBe(false);
    expect(store.getState().can('deposits')).toBe(true);
    store.getState().sealVault('money-market');
    expect(store.getState().data).toBe(before);
    expect(store.getState().ui.announcement).toBe('The owner has turned off vault changes.');
    expect(writer.commit).not.toHaveBeenCalled();
  });

  test('no action changes data while offline, and each announces why', async () => {
    const { writer } = recorder();
    const store = createAppStore(seed(), writer);
    const s = () => store.getState();
    s().quickFund('leica', 500_000);
    await vi.runAllTimersAsync();
    const undoId = s().toasts.at(-1)!.id;
    vi.mocked(writer.commit).mockClear();
    vi.mocked(writer.transact).mockClear();
    s().setSession({ online: false });
    const before = s().data;
    const actions: [string, () => unknown, unknown][] = [
      ['quickFund', () => s().quickFund('leica', 500_000), false],
      ['setPrimary', () => s().setPrimary('tokyo'), undefined],
      ['setAllocation', () => s().setAllocation('leica', 5_000_000), 4_000_000],
      ['setDiscretionaryBudget', () => s().setDiscretionaryBudget(5_000_000), 9_500_000],
      ['restoreAllocations', () => s().restoreAllocations({ leica: 0 }), undefined],
      ['assignUnassigned', () => s().assignUnassigned('tokyo'), undefined],
      ['rebalance', () => s().rebalance('leica', 'reserve', 2_500_000), undefined],
      ['setAutoSweep', () => s().setAutoSweep(true), undefined],
      ['addGoal', () => s().addGoal(newGoal), null],
      ['editGoal', () => s().editGoal('tokyo', { name: 'Kyoto' }), false],
      ['deleteGoal', () => s().deleteGoal('tokyo'), undefined],
      ['markPurchased', () => s().markPurchased('embody'), undefined],
      ['toggleRedirect', () => s().toggleRedirect('wine'), false],
      ['sealVault', () => s().sealVault('money-market'), undefined],
      ['unsealVault', () => s().unsealVault('t-bills'), undefined],
      ['triggerRule', () => s().triggerRule('skip-dining'), false],
      ['addRule', () => s().addRule(newRule), null],
      ['toggleRule', () => s().toggleRule('skip-dining'), undefined],
      ['deleteRule', () => s().deleteRule('skip-dining'), undefined],
      ['restoreBackup', () => s().restoreBackup(seed()), undefined],
      ['resetDemo', () => s().resetDemo(), undefined],
      ['undoToast', () => s().undoToast(undoId), undefined],
    ];
    for (const [name, run, refusal] of actions) {
      s().announce('');
      expect(run(), name).toBe(refusal);
      expect(s().data, name).toBe(before);
      expect(s().ui.announcement, name).toBe(OFFLINE);
    }
    expect(s().toasts.find((t) => t.id === undoId)?.undo).toBeDefined();
    await vi.runAllTimersAsync();
    expect(writer.commit).not.toHaveBeenCalled();
    expect(writer.transact).not.toHaveBeenCalled();
  });

  test('receive replaces data and keeps the open drawer, its tab and the toasts', async () => {
    const store = createAppStore(seed(), recorder().writer);
    store.getState().openDrawer('new');
    store.getState().quickFund('leica', 500_000);
    await vi.runAllTimersAsync();
    const { toasts, ui } = store.getState();
    const echo = structuredClone(store.getState().data);
    store.getState().receive(echo, 'owner-uid', 'change-1');
    const fromMember = { ...echo, autoSweep: true };
    store.getState().receive(fromMember, 'member-uid', 'change-2');
    expect(store.getState().data).toBe(fromMember);
    expect(store.getState().serverData).toBe(fromMember);
    expect(store.getState().ui.drawer).toEqual({ open: true, tab: 'new', focusGoalId: null });
    expect(store.getState().ui).toBe(ui);
    expect(store.getState().toasts).toBe(toasts);
  });

  test('receive skips a state equal to serverData, so nothing updates', () => {
    const store = createAppStore(seed());
    const listener = vi.fn();
    store.subscribe(listener);
    store.getState().receive(structuredClone(store.getState().serverData), 'member-uid');
    expect(listener).not.toHaveBeenCalled();
  });

  test('after a reset with no writer, the same snapshot again brings back the server copy', async () => {
    const store = createAppStore(seed(), recorder().writer);
    const s = () => store.getState();
    const server = { ...seed(), autoSweep: true, primaryGoalId: 'tokyo' };
    s().receive(server, 'owner-uid', 'change-1');
    expect(s().data).toBe(server);
    // The gate closed after App threw: the null writer is in place, and Reset demo data resets only this window.
    s().setWriter(nullWriter);
    s().resetDemo();
    await vi.runAllTimersAsync();
    expect(s().data.autoSweep).toBe(false);
    s().receive(structuredClone(server), 'owner-uid', 'change-1');
    expect(s().data).toEqual(server);
    expect(s().serverData).toEqual(server);
  });

  test("receive of this window's own change keeps the data object, so the model is not computed again", () => {
    const store = createAppStore(seed());
    store.getState().setAutoSweep(true);
    const data = store.getState().data;
    const echo = structuredClone(data);
    store.getState().receive(echo, 'owner-uid');
    expect(store.getState().data).toBe(data);
    expect(store.getState().serverData).toBe(echo);
  });

  test("a snapshot that arrives while this window's writes are pending keeps the pending changes", async () => {
    const store = createAppStore(seed(), recorder().writer);
    const s = () => store.getState();
    const ids = () => s().data.goals.map((g) => g.id);
    s().deleteGoal('tokyo');
    const tokyoEcho = structuredClone(s().data);
    s().deleteGoal('embody');
    const embodyGone = s().data;
    // Tokyo's write lands and its echo arrives while Embody's write still waits.
    await vi.advanceTimersByTimeAsync(0);
    s().receive(tokyoEcho, 'owner-uid');
    expect(s().serverData).toBe(tokyoEcho);
    expect(s().data).toBe(embodyGone);
    // Embody's write lands before its echo arrives: Embody stays deleted.
    await vi.runAllTimersAsync();
    expect(ids()).toEqual(['leica', 'reserve', 'op1']);
    s().undoToast(s().toasts.at(-1)!.id);
    expect(ids()).toEqual(['leica', 'reserve', 'embody', 'op1']);
    expect(s().ui.announcement).toBe('Undone.');
  });

  test("the other person's snapshot during a pending write shows once the write lands, and keeps the drawer, its tab and the toasts", async () => {
    const store = createAppStore(seed(), recorder().writer);
    const s = () => store.getState();
    const leica = () => s().data.goals.find((g) => g.id === 'leica')!.allocationCents;
    s().openDrawer('allocate', 'leica');
    s().pushToast('Kept.');
    s().setAllocation('leica', 5_000_000);
    const fromMember = { ...s().serverData, autoSweep: true };
    s().receive(fromMember, 'member-uid', 'member-1');
    expect(leica()).toBe(5_000_000);
    expect(s().data.autoSweep).toBe(false);
    await vi.runAllTimersAsync();
    // The landed write's echo carries the member's change and this window's.
    const echo = { ...fromMember, goals: fromMember.goals.map((g) => (g.id === 'leica' ? { ...g, allocationCents: 5_000_000 } : g)) };
    const { toasts } = s();
    s().receive(echo, 'owner-uid', 'change-1');
    expect(s().data).toBe(echo);
    expect(s().ui.drawer).toEqual({ open: true, tab: 'allocate', focusGoalId: 'leica' });
    expect(s().toasts).toBe(toasts);
  });

  test("when the writes land, data follows a snapshot that already carried this window's write", async () => {
    const store = createAppStore(seed(), recorder().writer);
    const s = () => store.getState();
    s().setAllocation('leica', 5_000_000);
    const echo = { ...structuredClone(s().data), autoSweep: true };
    s().receive(echo, 'owner-uid', 'change-1');
    expect(s().data.autoSweep).toBe(false);
    await vi.runAllTimersAsync();
    expect(s().data).toBe(echo);
  });

  test("a capped deposit whose echo lands before the transact answers shows the server's figures", async () => {
    const server = leicaNeeds(300_000);
    let echo: AppState | undefined;
    let answer = () => {};
    const transact = vi.fn<FundWriter['transact']>(
      (plan) =>
        new Promise((resolve) => {
          const planned = plan(server)!;
          echo = structuredClone(planned.state);
          answer = () => resolve({ ok: true, ...planned, changeId: 'change-9' });
        }),
    );
    const store = createAppStore(seed(), recorder({ transact }).writer);
    const s = () => store.getState();
    s().quickFund('leica', 500_000);
    await vi.advanceTimersByTimeAsync(0);
    expect(transact).toHaveBeenCalledTimes(1);
    s().receive(echo!, 'owner-uid', 'change-9');
    answer();
    await vi.runAllTimersAsync();
    expect(s().toasts.at(-1)!.text).toBe(`Added ${formatMoney(300_000)} to Leica Q3, all it still needed.`);
    expect(s().data).toBe(echo);
    expect(s().data.goals.find((g) => g.id === 'leica')!.savedCents).toBe(server.goals[0]!.targetCents);
  });

  test("the other person's overwrite that lands before this window's commit answers shows the server's value", async () => {
    let answer: (result: WriteResult) => void = () => {};
    const commit = vi.fn<FundWriter['commit']>(() => new Promise((resolve) => (answer = resolve)));
    const store = createAppStore(seed(), recorder({ commit }).writer);
    const s = () => store.getState();
    const leica = () => s().data.goals.find((g) => g.id === 'leica')!.allocationCents;
    s().setAllocation('leica', 5_000_000);
    await vi.advanceTimersByTimeAsync(250);
    expect(commit).toHaveBeenCalledTimes(1);
    const echo = structuredClone(s().data);
    s().receive(echo, 'owner-uid', 'change-1');
    const fromMember = { ...echo, goals: echo.goals.map((g) => (g.id === 'leica' ? { ...g, allocationCents: 6_000_000 } : g)) };
    s().receive(fromMember, 'member-uid', 'change-2');
    expect(leica()).toBe(5_000_000);
    answer({ ok: true, changeId: 'change-1' });
    await vi.runAllTimersAsync();
    expect(s().data).toBe(fromMember);
    expect(leica()).toBe(6_000_000);
  });

  test("a write whose stamp never arrives shows the newest snapshot 1 s after it", async () => {
    const store = createAppStore(seed(), recorder().writer);
    const s = () => store.getState();
    s().setAllocation('leica', 5_000_000);
    await vi.advanceTimersByTimeAsync(250);
    // A reconnect delivers only the newest stamp: the member's change on top of this window's write.
    const fromMember = { ...structuredClone(s().data), autoSweep: true };
    s().receive(fromMember, 'member-uid', 'member-1');
    expect(s().data.autoSweep).toBe(false);
    await vi.advanceTimersByTimeAsync(999);
    expect(s().data.autoSweep).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(s().data).toBe(fromMember);
  });

  test("a merged snapshot with only the other person's id, landing before this window's commit answers, shows the server's value within 1 s", async () => {
    let answer: (result: WriteResult) => void = () => {};
    const commit = vi.fn<FundWriter['commit']>(() => new Promise((resolve) => (answer = resolve)));
    const store = createAppStore(seed(), recorder({ commit }).writer);
    const s = () => store.getState();
    const leica = () => s().data.goals.find((g) => g.id === 'leica')!.allocationCents;
    s().setAllocation('leica', 5_000_000);
    await vi.advanceTimersByTimeAsync(250);
    expect(commit).toHaveBeenCalledTimes(1);
    // Firestore delivers this window's change-1 and the member's change-2 as one snapshot, stamped change-2.
    const merged = structuredClone(s().data);
    merged.goals = merged.goals.map((g) => (g.id === 'leica' ? { ...g, allocationCents: 6_000_000 } : g));
    s().receive(merged, 'member-uid', 'change-2');
    await vi.advanceTimersByTimeAsync(2000);
    // The fallback never replaces data while this window's write is out.
    expect(leica()).toBe(5_000_000);
    answer({ ok: true, changeId: 'change-1' });
    await vi.advanceTimersByTimeAsync(999);
    expect(leica()).toBe(5_000_000);
    await vi.advanceTimersByTimeAsync(1);
    expect(s().data).toBe(merged);
    expect(leica()).toBe(6_000_000);
  });

  test("a merged snapshot with only the other person's id, landing before a capped deposit answers, shows the server's figures and their change within 1 s", async () => {
    const server = leicaNeeds(300_000);
    let merged: AppState | undefined;
    let answer = () => {};
    const transact = vi.fn<FundWriter['transact']>(
      (plan) =>
        new Promise((resolve) => {
          const planned = plan(server)!;
          // Firestore delivers this window's change-9 and the member's change-10 as one snapshot, stamped change-10.
          merged = { ...structuredClone(planned.state), autoSweep: true };
          answer = () => resolve({ ok: true, ...planned, changeId: 'change-9' });
        }),
    );
    const store = createAppStore(seed(), recorder({ transact }).writer);
    const s = () => store.getState();
    s().quickFund('leica', 500_000);
    await vi.advanceTimersByTimeAsync(0);
    expect(transact).toHaveBeenCalledTimes(1);
    s().receive(merged!, 'member-uid', 'change-10');
    answer();
    await vi.advanceTimersByTimeAsync(0);
    expect(s().toasts.at(-1)!.text).toBe(`Added ${formatMoney(300_000)} to Leica Q3, all it still needed.`);
    expect(s().data.autoSweep).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(s().data).toBe(merged);
    expect(s().data.autoSweep).toBe(true);
    expect(s().data.goals.find((g) => g.id === 'leica')!.savedCents).toBe(server.goals[0]!.targetCents);
  });

  test('a refused commit after a deferred snapshot shows that snapshot', async () => {
    const store = createAppStore(seed(), recorder({ commit: async () => ({ ok: false, reason: 'denied' }) }).writer);
    const s = () => store.getState();
    s().setAllocation('leica', 5_000_000);
    const fromMember = { ...s().serverData, autoSweep: true };
    s().receive(fromMember, 'member-uid');
    await vi.runAllTimersAsync();
    expect(s().data).toBe(fromMember);
    expect(s().toasts.at(-1)!.text).toBe('Not saved. The server refused the change.');
  });

  test('a refused commit restores serverData and toasts why', async () => {
    const { writer } = recorder({ commit: async () => ({ ok: false, reason: 'denied' }) });
    const store = createAppStore(seed(), writer);
    store.getState().setSession({ role: 'member', switches: DEFAULT_SWITCHES });
    store.getState().setAllocation('leica', 5_000_000);
    expect(store.getState().data).not.toBe(store.getState().serverData);
    await vi.runAllTimersAsync();
    expect(store.getState().data).toBe(store.getState().serverData);
    expect(store.getState().toasts.at(-1)!.text).toBe('Not saved. The owner has turned off goal changes.');
  });

  test('a refused drag toasts once', async () => {
    const commit = vi.fn<FundWriter['commit']>(async () => ({ ok: false, reason: 'denied' }));
    const store = createAppStore(seed(), recorder({ commit }).writer);
    for (let i = 1; i <= 20; i++) store.getState().setDiscretionaryBudget(9_500_000 - i * 100_000);
    await vi.runAllTimersAsync();
    expect(commit).toHaveBeenCalledTimes(1);
    expect(store.getState().toasts.map((t) => t.text)).toEqual(['Not saved. The server refused the change.']);
  });

  test.each<[WriteResult, string]>([
    [{ ok: false, reason: 'denied' }, 'Not saved. The server refused the change.'],
    [{ ok: false, reason: 'offline' }, 'Not saved. Check your connection.'],
    [{ ok: false, reason: 'failed' }, 'Not saved. Check your connection and try again.'],
  ])('an owner whose commit ends %o reads "%s"', async (result, text) => {
    const store = createAppStore(seed(), recorder({ commit: async () => result }).writer);
    store.getState().setAutoSweep(true);
    await vi.runAllTimersAsync();
    expect(store.getState().data).toBe(store.getState().serverData);
    expect(store.getState().toasts.at(-1)!.text).toBe(text);
  });

  test('a capped deposit toasts what the server added, and its Undo reverses that amount', async () => {
    const server = leicaNeeds(300_000);
    const { writer } = recorder({
      transact: async (plan) => {
        const planned = plan(server)!;
        return { ok: true, ...planned, changeId: 'change-9' };
      },
    });
    const store = createAppStore(seed(), writer);
    expect(store.getState().quickFund('leica', 500_000)).toBe(true);
    expect(store.getState().toasts.at(-1)!.text).toBe(`Added ${formatMoney(500_000)} to Leica Q3.`);
    await vi.runAllTimersAsync();
    const toast = store.getState().toasts.at(-1)!;
    expect(toast.text).toBe(`Added ${formatMoney(300_000)} to Leica Q3, all it still needed.`);
    expect(toast.undo).toMatchObject({ before: server, changeId: 'change-9', text: `added ${formatMoney(300_000)} to Leica Q3.` });
    expect(moneyDeltas(toast.undo!.before, toast.undo!.after)['goals/leica']).toBe(300_000);
  });

  test('a refused deposit toasts why and restores serverData', async () => {
    const { writer } = recorder({ transact: async () => ({ ok: false, reason: 'refused' }) });
    const store = createAppStore(seed(), writer);
    expect(store.getState().quickFund('leica', 500_000)).toBe(true);
    await vi.runAllTimersAsync();
    expect(store.getState().data).toBe(store.getState().serverData);
    expect(store.getState().toasts.at(-1)!.text).toBe(`Not added. The vaults no longer hold ${formatMoney(500_000)} to spend.`);
    expect(store.getState().toasts.at(-1)!.undo).toBeUndefined();
  });

  describe('every action passes its area, kind and activity phrase to the writer', () => {
    type S = ReturnType<ReturnType<typeof createAppStore>['getState']>;
    const cases: [string, ((s: S) => void) | null, (s: S) => void, Partial<ChangeMeta>][] = [
      ['quickFund', null, (s) => s.quickFund('leica', 500_000), { area: 'deposits', kind: 'move', text: `added ${formatMoney(500_000)} to Leica Q3.`, subject: 'quickFund:leica' }],
      ['setPrimary', null, (s) => s.setPrimary('tokyo'), { area: 'goals', kind: 'edit', text: 'made Tokyo the primary focus.', subject: 'setPrimary:tokyo' }],
      ['setPrimary to none', null, (s) => s.setPrimary(null), { area: 'goals', kind: 'edit', text: 'cleared the primary focus.', subject: 'setPrimary' }],
      ['setAllocation', null, (s) => s.setAllocation('leica', 5_000_000), { area: 'goals', kind: 'edit', text: `set Leica Q3 to ${formatMoney(5_000_000)} a month.`, subject: 'setAllocation:leica' }],
      ['setDiscretionaryBudget', null, (s) => s.setDiscretionaryBudget(9_000_000), { area: 'goals', kind: 'edit', text: `set the spending budget to ${formatMoney(9_000_000)} a month.`, subject: 'setDiscretionaryBudget' }],
      ['restoreAllocations', null, (s) => s.restoreAllocations({ leica: 3_000_000 }), { area: 'goals', kind: 'edit', text: 'restored the allocations.', subject: 'restoreAllocations' }],
      ['assignUnassigned', null, (s) => s.assignUnassigned('tokyo'), { area: 'goals', kind: 'edit', text: `assigned ${formatMoney(3_082_100)} a month to Tokyo.`, subject: 'assignUnassigned:tokyo' }],
      ['rebalance', (s) => s.setAllocation('leica', 7_000_000), (s) => s.rebalance('leica', 'reserve', 2_500_000), { area: 'goals', kind: 'edit', text: `moved ${formatMoney(2_500_000)} a month from Reserve to Leica Q3.`, subject: 'rebalance:leica' }],
      ['setAutoSweep on', null, (s) => s.setAutoSweep(true), { area: 'goals', kind: 'edit', text: 'turned auto-sweep on.', subject: 'setAutoSweep' }],
      ['setAutoSweep off', (s) => s.setAutoSweep(true), (s) => s.setAutoSweep(false), { area: 'goals', kind: 'edit', text: 'turned auto-sweep off.', subject: 'setAutoSweep' }],
      ['addGoal', null, (s) => s.addGoal(newGoal), { area: 'goals', kind: 'edit', text: 'added the goal Fellow Ode Grinder.', subject: 'addGoal:fellow-ode-grinder' }],
      ['addGoal with starting cents', null, (s) => s.addGoal({ ...newGoal, startingCents: 1_000_000 }), { area: 'goals', kind: 'move', text: 'added the goal Fellow Ode Grinder.', subject: 'addGoal:fellow-ode-grinder' }],
      ['editGoal', null, (s) => s.editGoal('leica', { name: 'Leica M11 Body' }), { area: 'goals', kind: 'edit', text: 'edited the goal Leica M11.', subject: 'editGoal:leica' }],
      ['deleteGoal', null, (s) => s.deleteGoal('leica'), { area: 'goals', kind: 'move', text: 'deleted Leica Q3.', subject: 'deleteGoal:leica' }],
      ['markPurchased', null, (s) => s.markPurchased('leica'), { area: 'goals', kind: 'spend', text: 'marked Leica Q3 purchased.', subject: 'markPurchased:leica' }],
      ['toggleRedirect on', null, (s) => s.toggleRedirect('wine'), { area: 'goals', kind: 'edit', text: 'redirected Wine club to the primary focus.', subject: 'toggleRedirect:wine' }],
      ['toggleRedirect off', (s) => s.toggleRedirect('wine'), (s) => s.toggleRedirect('wine'), { area: 'goals', kind: 'edit', text: 'stopped redirecting Wine club.', subject: 'toggleRedirect:wine' }],
      ['sealVault', null, (s) => s.sealVault('money-market'), { area: 'vaults', kind: 'edit', text: 'sealed Money Market Fund.', subject: 'sealVault:money-market' }],
      ['unsealVault', null, (s) => s.unsealVault('t-bills'), { area: 'vaults', kind: 'edit', text: 'broke the seal on Treasury Bill Ladder.', subject: 'unsealVault:t-bills' }],
      ['triggerRule', null, (s) => s.triggerRule('skip-dining'), { area: 'rules', kind: 'move', text: `ran Skip a food delivery: ${formatMoney(150_000)} moved to Leica Q3.`, subject: 'triggerRule:skip-dining' }],
      ['addRule', null, (s) => s.addRule(newRule), { area: 'rules', kind: 'edit', text: 'added the rule Skip Daraz.', subject: 'addRule:rule-skip-daraz' }],
      ['toggleRule', null, (s) => s.toggleRule('skip-dining'), { area: 'rules', kind: 'edit', text: 'turned Skip a food delivery off.', subject: 'toggleRule:skip-dining' }],
      ['deleteRule', null, (s) => s.deleteRule('skip-dining'), { area: 'rules', kind: 'edit', text: 'deleted the rule Skip a food delivery.', subject: 'deleteRule:skip-dining' }],
      ['restoreBackup', null, (s) => s.restoreBackup({ ...seed(), autoSweep: true }), { area: 'backups', kind: 'replace', text: 'restored a backup.', subject: 'restoreBackup' }],
      ['resetDemo', (s) => s.setAutoSweep(true), (s) => s.resetDemo(), { area: 'backups', kind: 'replace', text: 'reset the fund to demo data.', subject: 'resetDemo' }],
      ['undo of a deposit', (s) => s.quickFund('leica', 500_000), (s) => s.undoToast(s.toasts.at(-1)!.id), { area: 'deposits', kind: 'move', text: `undid a change (added ${formatMoney(500_000)} to Leica Q3).`, undoes: 'change-1' }],
      ['undo of a purchase', (s) => s.markPurchased('embody'), (s) => s.undoToast(s.toasts.at(-1)!.id), { area: 'goals', kind: 'spend', text: 'undid a change (marked Embody purchased).', undoes: 'change-1' }],
      ['undo of a rule deletion', (s) => s.deleteRule('skip-dining'), (s) => s.undoToast(s.toasts.at(-1)!.id), { area: 'rules', kind: 'edit', text: 'undid a change (deleted the rule Skip a food delivery).' }],
      ['undo of a restore', (s) => s.restoreBackup({ ...seed(), autoSweep: true }), (s) => s.undoToast(s.toasts.at(-1)!.id), { area: 'backups', kind: 'replace', text: 'undid a change (restored a backup).' }],
    ];
    test.each(cases)('%s', async (_name, setup, action, expected) => {
      const { writer, metas } = recorder();
      const store = createAppStore(seed(), writer);
      if (setup) {
        setup(store.getState());
        await vi.runAllTimersAsync();
      }
      const count = metas.length;
      action(store.getState());
      await vi.runAllTimersAsync();
      expect(metas.length).toBe(count + 1);
      expect(metas.at(-1)).toMatchObject(expected);
      if (!('undoes' in expected)) expect(metas.at(-1)).not.toHaveProperty('undoes');
    });
  });

  test('an Undo clicked before its deposit lands waits for the change id', async () => {
    const { writer, metas } = recorder();
    const store = createAppStore(seed(), writer);
    const before = store.getState().data;
    store.getState().quickFund('leica', 500_000);
    store.getState().undoToast(store.getState().toasts.at(-1)!.id);
    expect(store.getState().data).toBe(before);
    await vi.runAllTimersAsync();
    expect(metas.map((m) => m.undoes)).toEqual([undefined, 'change-1']);
  });

  test("Undo is refused after the other person moved the cents it needs, naming them", async () => {
    const store = createAppStore(seed(), recorder().writer);
    store.getState().setSession({ uid: 'owner-uid', names: { 'owner-uid': 'Owner', 'member-uid': 'Member' } });
    store.getState().deleteGoal('leica');
    await vi.runAllTimersAsync();
    const after = store.getState().data;
    store.getState().receive(structuredClone(after), 'owner-uid', 'change-1');
    // The member's Rs 720,000 to Reserve leaves fixed-deposit short of Leica's savings.
    const fromMember = applyDeposit(after, 'reserve', planDeposit(after, 'reserve', 72_000_000)!);
    store.getState().receive(fromMember, 'member-uid', 'change-2');
    store.getState().undoToast(store.getState().toasts.at(-1)!.id);
    expect(store.getState().data).toBe(fromMember);
    expect(store.getState().toasts.at(-1)!.text).toBe('Undo is not possible. Member changed this since.');
    expect(store.getState().toasts.some((t) => t.undo)).toBe(false);
  });

  test('Undo refused after a change from another window of the same person says so', async () => {
    const store = createAppStore(seed(), recorder().writer);
    store.getState().setSession({ uid: 'owner-uid', names: { 'owner-uid': 'Owner' } });
    store.getState().restoreBackup({ ...seed(), autoSweep: true });
    await vi.runAllTimersAsync();
    store.getState().receive(structuredClone(store.getState().data), 'owner-uid', 'change-1');
    store.getState().receive({ ...store.getState().data, autoSweep: false, primaryGoalId: 'tokyo' }, 'owner-uid', 'change-2');
    store.getState().undoToast(store.getState().toasts.at(-1)!.id);
    expect(store.getState().toasts.at(-1)!.text).toBe('Undo is not possible. It changed in another window since.');
  });

  test('the store never calls localStorage.setItem for fluff-fund/state@1', async () => {
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { getItem: () => null, setItem, removeItem: () => {} });
    const { appStore } = await import('./store');
    appStore.getState().quickFund('leica', 500_000);
    appStore.getState().setAllocation('tokyo', 5_000_000);
    appStore.getState().resetDemo();
    const store = createAppStore(seed());
    store.getState().deleteGoal('leica');
    store.getState().resetDemo();
    await vi.runAllTimersAsync();
    expect(setItem).not.toHaveBeenCalledWith('fluff-fund/state@1', expect.anything());
    expect(appStore.getState().session.status).toBe('starting');
  });
});
