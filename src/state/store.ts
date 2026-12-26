import { useStore } from 'zustand';
import { createStore, type StoreApi } from 'zustand/vanilla';
import { canChange, DEFAULT_SWITCHES, offReason, type Area, type Role, type Switches } from '../lib/access';
import { applyDeposit, applyFundedRules, clampAllocation, planDeposit } from '../lib/finance';
import { formatDate } from '../lib/dates';
import { diffDocs, moneyDeltas } from '../lib/fundDocs';
import { formatMoney, type Cents } from '../lib/money';
import { planTrigger, type NewRuleInput } from '../lib/rules';
import { clampDiscretionary, withBudgetInLimit } from '../lib/router';
import {
  assignUnassignedTo,
  createGoal,
  createRule,
  editGoal,
  moveAllocation,
  purchaseGoal,
  removeGoal,
  setPrimaryGoal,
  toggleRedirectItem,
} from '../lib/transitions';
import { createSeedState } from '../lib/seed';
import { planUndo, type UndoRecord } from '../lib/undo';
import { now, today, useToday } from './clock';
import { coalescingWriter } from './coalesce';
import {
  nullWriter,
  type ChangeArea,
  type ChangeKind,
  type ChangeMeta,
  type FundWriter,
  type TransactResult,
  type WriteResult,
} from './fundWriter';
import { modelFor } from './model';
import type { AppState, GoalEdit, Model, NewGoalInput } from '../lib/types';

export type SessionStatus = 'starting' | 'signed-out' | 'no-access' | 'not-set-up' | 'choose' | 'ready' | 'invalid' | 'failed';

/** The signed-in person and what they may change. `names` maps each uid to the name copy uses. */
export interface Session {
  status: SessionStatus;
  uid: string | null;
  role: Role;
  switches: Switches;
  online: boolean;
  names: Record<string, string>;
}

export interface UiState {
  drawer: { open: boolean; tab: 'allocate' | 'new'; focusGoalId: string | null };
  /** The open Edit goal panel or Delete goal confirm, and the goal it is about. */
  goalDialog: { kind: 'edit' | 'delete'; goalId: string } | null;
  /** The account button's sharing and activity panel. */
  fundPanel: boolean;
  openVaultId: string | null;
  highlightGoalId: string | null;
  livePaused: boolean;
  announcement: string;
  announcementId: number;
  /** Counts Reset demo data, so views that keep a baseline can start a new one. */
  resetId: number;
}

export interface Toast {
  id: string;
  text: string;
  undo?: UndoRecord;
  /** Undo replaces the whole data set, so views that keep a baseline start a new one. */
  rebase?: boolean;
}

export interface AppStore {
  /** The fund on screen: the server's copy plus this window's changes still on their way. */
  data: AppState;
  /** The fund as the last snapshot held it. A refused or failed write puts it back on screen. */
  serverData: AppState;
  session: Session;
  ui: UiState;
  toasts: Toast[];
  quickFund(goalId: string, cents: Cents): boolean;
  setPrimary(goalId: string | null): void;
  setAllocation(goalId: string, cents: Cents): Cents;
  /** Clamps to Rs 0 and the promised allocations on the Rs 1,000 grid; returns the applied value. */
  setDiscretionaryBudget(cents: Cents): Cents;
  restoreAllocations(snapshot: Record<string, Cents>): void;
  /** Adds the exact unassigned cash (the positive leftover) to the goal's allocation, off the Rs 1,000 grid. */
  assignUnassigned(goalId: string): void;
  /** Moves `pullCents` a month from a donor to the goal. No snap; ignored unless the donor has that much. */
  rebalance(goalId: string, donorId: string, pullCents: Cents): void;
  setAutoSweep(on: boolean): void;
  addGoal(input: NewGoalInput): string | null;
  /** Changes the fields given, with a toast and Undo. False when the edit is invalid or changes nothing. */
  editGoal(id: string, edit: GoalEdit): boolean;
  deleteGoal(id: string): void;
  markPurchased(id: string): void;
  toggleRedirect(itemId: string): boolean;
  sealVault(id: string): void;
  unsealVault(id: string): void;
  /** Runs a savings rule once, with a toast and Undo. False when the rule cannot run. */
  triggerRule(ruleId: string): boolean;
  /** Null when the input is invalid or the 8-rule limit is reached. */
  addRule(input: NewRuleInput): string | null;
  toggleRule(id: string): void;
  deleteRule(id: string): void;
  /** Replaces the data with a parsed backup, with a toast whose Undo brings the old data back. */
  restoreBackup(state: AppState): void;
  resetDemo(): void;
  /**
   * Takes a snapshot of the fund. `changedBy` and `changeId` name the writer and the id of its latest
   * change; the id tells this window when a snapshot carries its own write.
   */
  receive(state: AppState, changedBy: string | null, changeId?: string | null): void;
  setSession(patch: Partial<Session>): void;
  /** The writer every change goes through. The store merges each subject's commits per 250 ms pause itself. */
  setWriter(writer: FundWriter): void;
  /** False while offline, and for a member while the owner has the area's switch off. */
  can(area: Area): boolean;
  openDrawer(tab: 'allocate' | 'new', focusGoalId?: string): void;
  closeDrawer(): void;
  openGoalDialog(kind: 'edit' | 'delete', goalId: string): void;
  closeGoalDialog(): void;
  openFundPanel(): void;
  closeFundPanel(): void;
  setDrawerTab(tab: 'allocate' | 'new'): void;
  setOpenVault(id: string | null): void;
  clearHighlight(): void;
  pushToast(text: string, undo?: UndoRecord): void;
  dismissToast(id: string): void;
  undoToast(id: string): void;
  setLivePaused(paused: boolean): void;
  announce(text: string): void;
}

const MAX_TOASTS = 3;
export const OFFLINE = 'Offline. Changes are paused until you reconnect.';
const SERVER_REFUSED = 'Not saved. The server refused the change.';

/** Why `area` cannot change now: the page is offline, or the owner turned its switch off. */
export const blockedReason = (online: boolean, area: Area): string => (online ? offReason(area) : OFFLINE);

/** The toast for a write that did not land. A member's refusal names the switch that is off. */
export function notSavedText(reason: 'denied' | 'offline' | 'failed', role: Role, area: ChangeArea): string {
  if (reason === 'offline') return 'Not saved. Check your connection.';
  if (reason === 'failed') return 'Not saved. Check your connection and try again.';
  return role === 'member' && area !== 'people' ? `Not saved. ${offReason(area)}` : SERVER_REFUSED;
}

/** How long a landed write waits for the snapshot with its change id before newer snapshots show. */
const STAMP_WAIT_MS = 1000;

const initialUi = (): UiState => ({
  drawer: { open: false, tab: 'allocate', focusGoalId: null },
  goalDialog: null,
  fundPanel: false,
  openVaultId: 'fixed-deposit',
  highlightGoalId: null,
  livePaused: false,
  announcement: '',
  announcementId: 0,
  resetId: 0,
});

const initialSession = (): Session => ({
  status: 'starting',
  uid: null,
  role: 'owner',
  switches: DEFAULT_SWITCHES,
  online: true,
  names: {},
});

/** A change as the writer gets it: the settled next state and its change record's meta. */
type Planned = { state: AppState; meta: ChangeMeta };

const change = (area: Area, kind: ChangeKind, text: string, subject: string): ChangeMeta => ({ area, kind, text, subject });

/** An Undo's activity phrase: the original's phrase, without its final period, in brackets. */
const undoPhrase = (text: string): string => `undid a change (${text.replace(/\.$/, '')}).`;

export function createAppStore(initial: AppState, writer: FundWriter = nullWriter): StoreApi<AppStore> {
  let toastSeq = 0;
  let out = coalescingWriter(writer);
  /** The uid behind the last snapshot that changed the fund. A refused Undo names that person. */
  let lastChangedBy: string | null = null;
  /** Each Undo record's write: the record the server landed, with its change id, or null when it failed. */
  const landing = new WeakMap<UndoRecord, Promise<UndoRecord | null>>();
  /** Failed results already toasted: every commit merged into one write resolves with the same result. */
  const toasted = new WeakSet<WriteResult>();
  /** Writes handed to the writer and not answered yet. While any is out, a snapshot updates serverData only. */
  let inFlight = 0;
  /** The change id of this window's newest landed write whose snapshot has not arrived. */
  let owed: string | null = null;
  /** The change ids snapshots carried since `data` last followed one. */
  const stamps = new Set<string>();
  /** The change ids this window's writes returned since `data` last followed a snapshot. */
  const mine = new Set<string>();
  /** True while serverData holds a snapshot that `data` has not followed. */
  let behind = false;
  /** Shows the newest snapshot when the owed id does not come: a reconnect delivers only the newest id. */
  let fallback: ReturnType<typeof setTimeout> | undefined;

  return createStore<AppStore>()((set, get) => {
    // A toast keeps its Undo only until the next change this window makes.
    const withoutUndo = (toasts: Toast[]): Toast[] => toasts.map(({ undo: _undo, ...rest }) => rest);
    const announceIn = (s: AppStore, text: string) => ({
      ui: { ...s.ui, announcement: text, announcementId: s.ui.announcementId + 1 },
    });
    const toastPatch = (s: AppStore, text: string, undo?: UndoRecord) => ({
      toasts: [...withoutUndo(s.toasts), { id: `toast-${++toastSeq}`, text, ...(undo ? { undo } : {}) }].slice(-MAX_TOASTS),
      ...announceIn(s, text),
    });
    // Every write keeps the buffer within its limit: a change that lowers the limit (an un-redirect) lowers the buffer.
    const settle = (data: AppState) => withBudgetInLimit(applyFundedRules(data));

    /** True when the person can change `area` now. Otherwise announces why and returns false. */
    const allowed = (area: Area): boolean => {
      if (get().can(area)) return true;
      get().announce(blockedReason(get().session.online, area));
      return false;
    };

    const failText = (area: ChangeArea, reason: 'denied' | 'offline' | 'failed'): string =>
      notSavedText(reason, get().session.role, area);

    const stopFallback = () => {
      clearTimeout(fallback);
      fallback = undefined;
    };

    /** Starts the wait for the owed id. When it ends, serverData shows once no write is out. */
    const startFallback = () => {
      if (fallback !== undefined) return;
      fallback = setTimeout(() => {
        fallback = undefined;
        owed = null;
        catchUp();
      }, STAMP_WAIT_MS);
    };

    /** Shows the snapshot `state`. Data equal to it keeps its object, so the model is not computed again (P3). */
    const follow = (state: AppState) => {
      owed = null;
      behind = false;
      stamps.clear();
      mine.clear();
      stopFallback();
      const { data: shown, serverData } = get();
      const next = diffDocs(shown, state).length === 0 ? shown : state;
      if (next !== shown || state !== serverData) set({ serverData: state, data: next });
    };

    /** Shows serverData once no write is out and the snapshot of the newest landed one has arrived. */
    const catchUp = () => {
      if (inFlight === 0 && owed === null && behind) follow(get().serverData);
    };

    /** After a refusal or a failure the server's figures come back, with a toast (P8). */
    const fail = (text: string) => {
      behind = false;
      set((s) => ({ data: s.serverData, ...toastPatch(s, text) }));
    };

    /**
     * Counts a write out and back in. A landed write is owed its snapshot until one carries its change
     * id. This window's writes land in order, so the newest one's snapshot carries all of them.
     */
    const writing = <T extends WriteResult | TransactResult>(write: Promise<T>): Promise<T> => {
      inFlight++;
      const answered = (changeId: string | undefined) => {
        inFlight--;
        if (changeId !== undefined) {
          stopFallback();
          mine.add(changeId);
          owed = stamps.has(changeId) ? null : changeId;
          if (owed === null) behind = true;
          // Firestore can merge this write with the other person's later one under their id alone.
          else if ([...stamps].some((id) => !mine.has(id))) startFallback();
        }
        catchUp();
      };
      return write.then(
        (result) => {
          const landed: WriteResult | TransactResult = result;
          answered(landed.ok ? landed.changeId : undefined);
          return result;
        },
        (error: unknown) => {
          answered(undefined);
          throw error;
        },
      );
    };

    /** Hands one change to the writer. A failure is toasted once per write. */
    const send = (before: AppState, after: AppState, meta: ChangeMeta): Promise<WriteResult> =>
      writing(out.commit(before, after, meta)).then((result) => {
        if (!result.ok && !toasted.has(result)) {
          toasted.add(result);
          fail(failText(meta.area, result.reason));
        }
        return result;
      });

    /**
     * Runs `plan` again on the server's figures through writer.transact. Resolves with what the server
     * applied as an Undo record, or with null when it refused or failed and the server's figures came back.
     */
    const transact = (before: AppState, plan: (current: AppState) => Planned | null, area: Area, refused: string) => {
      let serverBefore = before;
      const onServer = (current: AppState) => {
        serverBefore = current;
        return plan(current);
      };
      return writing(out.transact(onServer, before)).then((result): UndoRecord | null => {
        if (!result.ok) {
          fail(result.reason === 'refused' ? refused : failText(area, result.reason));
          return null;
        }
        const { state, meta, changeId } = result;
        return { before: serverBefore, after: state, area: meta.area, kind: meta.kind, text: meta.text, changeId };
      });
    };

    /** Gives a toast's Undo the record the server landed, while the toast still offers the old one. */
    const swapUndo = (record: UndoRecord, landed: UndoRecord) =>
      set((s) =>
        s.toasts.some((t) => t.undo === record)
          ? { toasts: s.toasts.map((t) => (t.undo === record ? { ...t, undo: landed } : t)) }
          : s,
      );

    /** Settles `next`, shows it at once and writes it (P2). The change removes Undo from older toasts (P7). */
    const commit = (before: AppState, next: AppState, meta: ChangeMeta, patch?: (s: AppStore, after: AppState) => Partial<AppStore>) => {
      const after = settle(next);
      set((s) => ({ data: after, toasts: withoutUndo(s.toasts), ...patch?.(s, after) }));
      void send(before, after, meta);
    };

    /** Settles and shows the change with a toast whose Undo reverts it. Returns the toast's record. */
    const showWithToast = (before: AppState, planned: Planned, text: string): UndoRecord => {
      const after = settle(planned.state);
      const { area, kind, text: phrase } = planned.meta;
      const record: UndoRecord = { before, after, area, kind, text: phrase };
      set((s) => ({ data: after, ...toastPatch(s, text, record) }));
      return record;
    };

    /** As commit, with a toast whose Undo reverts the change once it has a change id. */
    const commitWithToast = (before: AppState, planned: Planned, text: string): void => {
      const record = showWithToast(before, planned, text);
      const write = send(before, record.after, planned.meta).then((result) => {
        if (!result.ok) return null;
        if (result.changeId === undefined) return record;
        const landed = { ...record, changeId: result.changeId };
        swapUndo(record, landed);
        return landed;
      });
      landing.set(record, write);
    };

    const refusedUndo = (): string => {
      const { uid, names } = get().session;
      if (lastChangedBy !== null && lastChangedBy === uid) return 'Undo is not possible. It changed in another window since.';
      const name = (lastChangedBy !== null && names[lastChangedBy]) || 'The other person';
      return `Undo is not possible. ${name} changed this since.`;
    };

    const data = settle(initial);
    return {
      data,
      serverData: data,
      session: initialSession(),
      ui: initialUi(),
      toasts: [],

      quickFund(goalId, cents) {
        if (!allowed('deposits')) return false;
        const before = get().data;
        const amount = planDeposit(before, goalId, cents)?.amountCents;
        if (amount === undefined) return false;
        const plan = (current: AppState): Planned | null => {
          const goal = current.goals.find((g) => g.id === goalId);
          const deposit = planDeposit(current, goalId, amount);
          if (!goal || !deposit) return null;
          return {
            state: settle(applyDeposit(current, goalId, deposit)),
            meta: change('deposits', 'move', `added ${formatMoney(deposit.amountCents)} to ${goal.shortName}.`, `quickFund:${goalId}`),
          };
        };
        const name = before.goals.find((g) => g.id === goalId)!.shortName;
        const record = showWithToast(before, plan(before)!, `Added ${formatMoney(amount)} to ${name}.`);
        const refused = `Not added. The vaults no longer hold ${formatMoney(amount)} to spend.`;
        const write = transact(before, plan, 'deposits', refused).then((landed) => {
          if (!landed) return null;
          // The other person's deposit can leave the goal needing less: the server then adds only that.
          const added = moneyDeltas(landed.before, landed.after)[`goals/${goalId}`] ?? 0;
          if (added < amount) {
            const text = `Added ${formatMoney(added)} to ${name}, all it still needed.`;
            set((s) => toastPatch(s, text, s.toasts.some((t) => t.undo === record) ? landed : undefined));
          } else {
            swapUndo(record, landed);
          }
          return landed;
        });
        landing.set(record, write);
        return true;
      },

      setPrimary(goalId) {
        if (!allowed('goals')) return;
        const before = get().data;
        const next = setPrimaryGoal(before, goalId);
        if (!next) return;
        const goal = before.goals.find((g) => g.id === next.primaryGoalId);
        const text = goal ? `made ${goal.shortName} the primary focus.` : 'cleared the primary focus.';
        commit(before, next, change('goals', 'edit', text, goalId === null ? 'setPrimary' : `setPrimary:${goalId}`));
      },

      setAllocation(goalId, cents) {
        const before = get().data;
        const goal = before.goals.find((g) => g.id === goalId);
        if (!allowed('goals')) return goal?.allocationCents ?? 0;
        const value = clampAllocation(before, goalId, cents);
        if (!goal) return value;
        commit(
          before,
          { ...before, goals: before.goals.map((g) => (g.id === goalId ? { ...g, allocationCents: value } : g)) },
          change('goals', 'edit', `set ${goal.shortName} to ${formatMoney(value)} a month.`, `setAllocation:${goalId}`),
        );
        return value;
      },

      setDiscretionaryBudget(cents) {
        const before = get().data;
        if (!allowed('goals')) return before.profile.discretionaryBudgetCents;
        const value = clampDiscretionary(before, cents);
        if (value !== before.profile.discretionaryBudgetCents) {
          commit(
            before,
            { ...before, profile: { ...before.profile, discretionaryBudgetCents: value } },
            change('goals', 'edit', `set the spending budget to ${formatMoney(value)} a month.`, 'setDiscretionaryBudget'),
          );
        }
        return value;
      },

      restoreAllocations(snapshot) {
        if (!allowed('goals')) return;
        const before = get().data;
        commit(
          before,
          {
            ...before,
            goals: before.goals.map((g) => {
              const cents = snapshot[g.id];
              return cents === undefined ? g : { ...g, allocationCents: cents };
            }),
          },
          change('goals', 'edit', 'restored the allocations.', 'restoreAllocations'),
        );
      },

      assignUnassigned(goalId) {
        if (!allowed('goals')) return;
        const before = get().data;
        const result = assignUnassignedTo(before, goalId, today(), modelFor(before, today()));
        if (!result) return;
        const goal = before.goals.find((g) => g.id === goalId)!;
        const amount = formatMoney(result.cents);
        // Allocation moves are undone in the drawer, so these announce without a toast (spec §11.3).
        commit(before, result.state, change('goals', 'edit', `assigned ${amount} a month to ${goal.shortName}.`, `assignUnassigned:${goalId}`), (s) =>
          announceIn(s, `${amount} a month assigned to ${goal.shortName}.`),
        );
      },

      rebalance(goalId, donorId, pullCents) {
        if (!allowed('goals')) return;
        const before = get().data;
        const moved = moveAllocation(before, goalId, donorId, pullCents);
        if (!moved) return;
        const goal = before.goals.find((g) => g.id === goalId)!;
        const donor = before.goals.find((g) => g.id === donorId)!;
        const amount = formatMoney(pullCents);
        const meta = change('goals', 'edit', `moved ${amount} a month from ${donor.shortName} to ${goal.shortName}.`, `rebalance:${goalId}`);
        commit(before, moved, meta, (s, after) => {
          const eta = modelFor(after, today()).goals.find((g) => g.goal.id === goalId)?.etaDate;
          const when = eta ? `now ${formatDate(eta)}` : 'has no date yet';
          return announceIn(s, `Moved ${amount} a month from ${donor.shortName} to ${goal.shortName}. ${goal.shortName} ${when}.`);
        });
      },

      setAutoSweep(on) {
        if (!allowed('goals')) return;
        const before = get().data;
        if (before.autoSweep !== on) {
          commit(before, { ...before, autoSweep: on }, change('goals', 'edit', `turned auto-sweep ${on ? 'on' : 'off'}.`, 'setAutoSweep'));
        }
      },

      addGoal(input) {
        if (!allowed('goals')) return null;
        const before = get().data;
        const at = now();
        const plan = (current: AppState): (Planned & { id: string }) | null => {
          const created = createGoal(current, input, at);
          if (!created) return null;
          const state = settle(created.state);
          const goal = state.goals.find((g) => g.id === created.id)!;
          const kind = Object.keys(moneyDeltas(current, state)).length > 0 ? 'move' : 'edit';
          return { id: created.id, state, meta: change('goals', kind, `added the goal ${goal.name}.`, `addGoal:${created.id}`) };
        };
        const local = plan(before);
        if (!local) return null;
        set((s) => ({ data: local.state, toasts: withoutUndo(s.toasts), ui: { ...s.ui, highlightGoalId: local.id } }));
        // Starting money is a deposit: the server re-plans it on its own figures.
        if (input.startingCents > 0) void transact(before, plan, 'goals', SERVER_REFUSED);
        else void send(before, local.state, local.meta);
        return local.id;
      },

      editGoal(id, edit) {
        if (!allowed('goals')) return false;
        const before = get().data;
        const next = editGoal(before, id, edit);
        if (!next) return false;
        const goal = next.goals.find((g) => g.id === id)!;
        commitWithToast(before, { state: next, meta: change('goals', 'edit', `edited the goal ${goal.shortName}.`, `editGoal:${id}`) }, `${goal.shortName} updated.`);
        return true;
      },

      deleteGoal(id) {
        if (!allowed('goals')) return;
        const before = get().data;
        const next = removeGoal(before, id);
        if (!next) return;
        const goal = before.goals.find((g) => g.id === id)!;
        commitWithToast(before, { state: next, meta: change('goals', 'move', `deleted ${goal.shortName}.`, `deleteGoal:${id}`) }, `${goal.shortName} deleted.`);
      },

      markPurchased(id) {
        if (!allowed('goals')) return;
        const before = get().data;
        const next = purchaseGoal(before, id);
        if (!next) return;
        const goal = before.goals.find((g) => g.id === id)!;
        const meta = change('goals', 'spend', `marked ${goal.shortName} purchased.`, `markPurchased:${id}`);
        commitWithToast(before, { state: next, meta }, `${goal.shortName} purchased.`);
      },

      toggleRedirect(itemId) {
        if (!allowed('goals')) return false;
        const before = get().data;
        const result = toggleRedirectItem(before, itemId);
        if (!result) return false;
        const item = before.ledger.find((i) => i.id === itemId)!;
        const text = result.state.redirectedIds.includes(itemId)
          ? `redirected ${item.merchant} to the primary focus.`
          : `stopped redirecting ${item.merchant}.`;
        const meta = change('goals', 'edit', text, `toggleRedirect:${itemId}`);
        if (result.trimmed) {
          const after = settle(result.state);
          set((s) => ({ data: after, ...toastPatch(s, 'Allocations trimmed to fit your surplus') }));
          void send(before, after, meta);
        } else {
          commit(before, result.state, meta);
        }
        return true;
      },

      sealVault(id) {
        if (!allowed('vaults')) return;
        const before = get().data;
        const vault = before.vaults.find((v) => v.id === id);
        if (!vault) return;
        const next = { ...before, vaults: before.vaults.map((v) => (v.id === id ? { ...v, sealed: true } : v)) };
        commit(before, next, change('vaults', 'edit', `sealed ${vault.name}.`, `sealVault:${id}`));
      },
      unsealVault(id) {
        if (!allowed('vaults')) return;
        const before = get().data;
        const vault = before.vaults.find((v) => v.id === id);
        if (!vault) return;
        const next = { ...before, vaults: before.vaults.map((v) => (v.id === id ? { ...v, sealed: false } : v)) };
        commit(before, next, change('vaults', 'edit', `broke the seal on ${vault.name}.`, `unsealVault:${id}`));
      },

      triggerRule(ruleId) {
        if (!allowed('rules')) return false;
        const before = get().data;
        const at = now();
        const plan = (current: AppState): Planned | null => {
          const rule = current.rules.find((r) => r.id === ruleId);
          const next = planTrigger(current, ruleId, at);
          if (!rule || !next) return null;
          const moved = next.rules.find((r) => r.id === ruleId)!.movedCents - rule.movedCents;
          const target =
            rule.kind === 'skip'
              ? current.goals.find((g) => g.id === current.primaryGoalId)!.shortName
              : current.vaults.find((v) => v.id === rule.targetVaultId)!.name;
          return { state: settle(next), meta: change('rules', 'move', `ran ${rule.label}: ${formatMoney(moved)} moved to ${target}.`, `triggerRule:${ruleId}`) };
        };
        const local = plan(before);
        if (!local) return false;
        const rule = before.rules.find((r) => r.id === ruleId)!;
        const ran = local.state.rules.find((r) => r.id === ruleId)!;
        const moved = ran.movedCents - rule.movedCents;
        let toast: string;
        let spoken: string;
        if (rule.kind === 'skip') {
          const goal = before.goals.find((g) => g.id === before.primaryGoalId)!;
          toast = `${formatMoney(moved)} moved to ${goal.shortName}.`;
          spoken = `${toast} Skipped ${rule.merchant ?? 'a purchase'}.`;
        } else {
          const vault = before.vaults.find((v) => v.id === rule.targetVaultId)!;
          const count = ran.sweptIds.length - rule.sweptIds.length;
          toast = `${formatMoney(moved)} moved to ${vault.name}.`;
          spoken = `${toast} Rounded up ${count} ${count === 1 ? 'purchase' : 'purchases'}.`;
        }
        const record = showWithToast(before, local, toast);
        get().announce(spoken);
        const write = transact(before, plan, 'rules', SERVER_REFUSED).then((landed) => {
          if (landed) swapUndo(record, landed);
          return landed;
        });
        landing.set(record, write);
        return true;
      },

      addRule(input) {
        if (!allowed('rules')) return null;
        const before = get().data;
        const created = createRule(before, input);
        if (!created) return null;
        const rule = created.state.rules.find((r) => r.id === created.id)!;
        commit(before, created.state, change('rules', 'edit', `added the rule ${rule.label}.`, `addRule:${created.id}`));
        return created.id;
      },

      toggleRule(id) {
        if (!allowed('rules')) return;
        const before = get().data;
        const rule = before.rules.find((r) => r.id === id);
        if (!rule) return;
        const state = rule.enabled ? 'off' : 'on';
        commit(
          before,
          { ...before, rules: before.rules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)) },
          change('rules', 'edit', `turned ${rule.label} ${state}.`, `toggleRule:${id}`),
          (s) => announceIn(s, `${rule.label} ${state}.`),
        );
      },

      deleteRule(id) {
        if (!allowed('rules')) return;
        const before = get().data;
        const rule = before.rules.find((r) => r.id === id);
        if (!rule) return;
        const next = { ...before, rules: before.rules.filter((r) => r.id !== id) };
        commitWithToast(before, { state: next, meta: change('rules', 'edit', `deleted the rule ${rule.label}.`, `deleteRule:${id}`) }, `${rule.label} deleted.`);
      },

      restoreBackup(state) {
        if (!allowed('backups')) return;
        commitWithToast(get().data, { state, meta: change('backups', 'replace', 'restored a backup.', 'restoreBackup') }, 'Backup restored.');
        // The routing canvas keeps the opening budget for its Restore button; a new data set needs a new one.
        set((s) => ({
          toasts: s.toasts.map((t, i) => (i === s.toasts.length - 1 ? { ...t, rebase: true } : t)),
          ui: { ...s.ui, resetId: s.ui.resetId + 1 },
        }));
      },

      resetDemo() {
        if (!allowed('backups')) return;
        const before = get().data;
        const seed = createSeedState(now());
        set({ data: seed, toasts: [], ui: { ...initialUi(), announcementId: get().ui.announcementId, resetId: get().ui.resetId + 1 } });
        void send(before, seed, change('backups', 'replace', 'reset the fund to demo data.', 'resetDemo'));
      },

      receive(state, changedBy, changeId = null) {
        const { data: shown, serverData } = get();
        const changed = diffDocs(serverData, state).length > 0;
        if (changeId !== null) stamps.add(changeId);
        const arrived = changeId !== null && changeId === owed;
        // With no write out, data that left the server copy follows it again, though the snapshot is
        // unchanged: a Reset demo data under the null writer changed this window only.
        const strayed = inFlight === 0 && owed === null && shown !== serverData && diffDocs(shown, serverData).length > 0;
        // A snapshot can differ from the last only in the fund's change stamp; then nothing updates (P3).
        if (!changed && !arrived && !strayed) return;
        if (changed) lastChangedBy = changedBy;
        const latest = changed ? state : serverData;
        behind = true;
        if (arrived) {
          owed = null;
          stopFallback();
        }
        if (inFlight === 0 && owed === null) {
          follow(latest);
          return;
        }
        // While this window's writes are out or owed their snapshot, data keeps them.
        if (changed) set({ serverData: state });
        // A landed write's snapshot can come after an older one, or a reconnect can skip its id.
        if (owed !== null) startFallback();
      },

      setSession(patch) {
        set((s) => ({ session: { ...s.session, ...patch } }));
      },

      setWriter(next) {
        const previous = out;
        out = coalescingWriter(next);
        void previous.flush();
      },

      can(area) {
        const { online, role, switches } = get().session;
        return online && canChange(role, switches, area);
      },

      openDrawer(tab, focusGoalId) {
        set((s) => ({ ui: { ...s.ui, drawer: { open: true, tab, focusGoalId: focusGoalId ?? null } } }));
      },
      closeDrawer() {
        set((s) => ({ ui: { ...s.ui, drawer: { ...s.ui.drawer, open: false } } }));
      },
      openGoalDialog(kind, goalId) {
        set((s) => ({ ui: { ...s.ui, goalDialog: { kind, goalId } } }));
      },
      closeGoalDialog() {
        set((s) => ({ ui: { ...s.ui, goalDialog: null } }));
      },
      openFundPanel() {
        set((s) => ({ ui: { ...s.ui, fundPanel: true } }));
      },
      closeFundPanel() {
        set((s) => ({ ui: { ...s.ui, fundPanel: false } }));
      },
      setDrawerTab(tab) {
        set((s) => ({ ui: { ...s.ui, drawer: { ...s.ui.drawer, tab } } }));
      },
      setOpenVault(id) {
        set((s) => ({ ui: { ...s.ui, openVaultId: id } }));
      },
      clearHighlight() {
        set((s) => ({ ui: { ...s.ui, highlightGoalId: null } }));
      },

      pushToast(text, undo) {
        set((s) => toastPatch(s, text, undo));
      },
      dismissToast(id) {
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
      },
      undoToast(id) {
        const toast = get().toasts.find((t) => t.id === id);
        if (!toast) return;
        const record = toast.undo;
        if (!record) {
          set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
          get().announce('Undone.');
          return;
        }
        // The store makes no people changes, so their records never reach a toast.
        if (record.area === 'people' || !allowed(record.area)) return;
        const before = get().data;
        const outcome = planUndo(record, before);
        if ('refused' in outcome) {
          set((s) => toastPatch(s, refusedUndo()));
          return;
        }
        // The record's `before` was the live data, so it is settled already.
        const after = outcome.state === record.before ? record.before : settle(outcome.state);
        set((s) => ({
          data: after,
          toasts: s.toasts.filter((t) => t.id !== id),
          ...(toast.rebase ? { ui: { ...s.ui, resetId: s.ui.resetId + 1 } } : {}),
        }));
        get().announce('Undone.');
        // An Undo clicked before its change landed waits for the change id. A change that never landed
        // needs no Undo: its failure already put the server's figures back.
        void (landing.get(record) ?? Promise.resolve(record)).then((landed) => {
          if (!landed) return;
          const reverses = (landed.kind === 'move' || landed.kind === 'spend') && landed.changeId !== undefined;
          const meta: ChangeMeta = { area: landed.area, kind: landed.kind, text: undoPhrase(landed.text), subject: `undo:${id}` };
          void send(before, after, reverses ? { ...meta, undoes: landed.changeId } : meta);
        });
      },

      setLivePaused(paused) {
        set((s) => ({ ui: { ...s.ui, livePaused: paused } }));
      },
      announce(text) {
        set((s) => ({ ui: { ...s.ui, announcement: text, announcementId: s.ui.announcementId + 1 } }));
      },
    };
  });
}

/** The page's store. It shows the seed until the session delivers the fund; nothing is saved in this browser. */
export const appStore = createAppStore(createSeedState(now()));

export function useApp<T>(selector: (s: AppStore) => T): T {
  return useStore(appStore, selector);
}

/** The model for the current data and local day. Every caller shares one computation (architecture P3). */
export function useModel(): Model {
  return modelFor(useApp((s) => s.data), useToday());
}
