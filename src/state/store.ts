import { useStore } from 'zustand';
import { createStore, type StoreApi } from 'zustand/vanilla';
import { applyDeposit, applyFundedRules, clampAllocation, planDeposit } from '../lib/finance';
import { formatDate } from '../lib/dates';
import { formatMoney, type Cents } from '../lib/money';
import { planTrigger, type NewRuleInput } from '../lib/rules';
import { clampDiscretionary, withBudgetInLimit } from '../lib/router';
import {
  assignUnassignedTo,
  createGoal,
  createRule,
  moveAllocation,
  purchaseGoal,
  removeGoal,
  setPrimaryGoal,
  toggleRedirectItem,
} from '../lib/transitions';
import { createSeedState } from '../lib/seed';
import { now, today, useToday } from './clock';
import { modelFor } from './model';
import { loadState, safeLocalStorage, saveState } from '../lib/storage';
import type { AppState, Model, NewGoalInput } from '../lib/types';

export interface UiState {
  drawer: { open: boolean; tab: 'allocate' | 'new'; focusGoalId: string | null };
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
  undo?: AppState;
  /** Undo replaces the whole data set, so views that keep a baseline start a new one. */
  rebase?: boolean;
}

export interface AppStore {
  data: AppState;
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
  openDrawer(tab: 'allocate' | 'new', focusGoalId?: string): void;
  closeDrawer(): void;
  setDrawerTab(tab: 'allocate' | 'new'): void;
  setOpenVault(id: string | null): void;
  clearHighlight(): void;
  pushToast(text: string, undo?: AppState): void;
  dismissToast(id: string): void;
  undoToast(id: string): void;
  setLivePaused(paused: boolean): void;
  announce(text: string): void;
}

const MAX_TOASTS = 3;

const initialUi = (): UiState => ({
  drawer: { open: false, tab: 'allocate', focusGoalId: null },
  openVaultId: 'fixed-deposit',
  highlightGoalId: null,
  livePaused: false,
  announcement: '',
  announcementId: 0,
  resetId: 0,
});

export function createAppStore(initial: AppState): StoreApi<AppStore> {
  let toastSeq = 0;

  return createStore<AppStore>()((set, get) => {
    // Undo restores a whole snapshot, so a toast keeps its Undo only until the next change to the data.
    const withoutUndo = (toasts: Toast[]): Toast[] => toasts.map(({ undo: _undo, ...rest }) => rest);
    const toastPatch = (s: AppStore, text: string, undo?: AppState) => ({
      toasts: [...withoutUndo(s.toasts), { id: `toast-${++toastSeq}`, text, ...(undo ? { undo } : {}) }].slice(-MAX_TOASTS),
      ui: { ...s.ui, announcement: text, announcementId: s.ui.announcementId + 1 },
    });
    // Every write keeps the buffer within its limit: a change that lowers the limit (an un-redirect) lowers the buffer.
    const settle = (data: AppState) => withBudgetInLimit(applyFundedRules(data));
    const commit = (data: AppState) => set((s) => ({ data: settle(data), toasts: withoutUndo(s.toasts) }));
    const commitWithToast = (data: AppState, text: string, undo: AppState) =>
      set((s) => ({ data: settle(data), ...toastPatch(s, text, undo) }));
    // Allocation moves are undone in the drawer, so these announce without a toast (spec §11.3).
    const commitAndAnnounce = (data: AppState, text: (next: AppState) => string) =>
      set((s) => {
        const next = settle(data);
        return {
          data: next,
          toasts: withoutUndo(s.toasts),
          ui: { ...s.ui, announcement: text(next), announcementId: s.ui.announcementId + 1 },
        };
      });

    return {
      data: settle(initial),
      ui: initialUi(),
      toasts: [],

      quickFund(goalId, cents) {
        const before = get().data;
        const plan = planDeposit(before, goalId, cents);
        if (!plan) return false;
        const goal = before.goals.find((g) => g.id === goalId)!;
        commitWithToast(
          applyDeposit(before, goalId, plan),
          `Added ${formatMoney(plan.amountCents)} to ${goal.shortName}.`,
          before,
        );
        return true;
      },

      setPrimary(goalId) {
        const next = setPrimaryGoal(get().data, goalId);
        if (next) commit(next);
      },

      setAllocation(goalId, cents) {
        const d = get().data;
        const value = clampAllocation(d, goalId, cents);
        commit({ ...d, goals: d.goals.map((g) => (g.id === goalId ? { ...g, allocationCents: value } : g)) });
        return value;
      },

      setDiscretionaryBudget(cents) {
        const d = get().data;
        const value = clampDiscretionary(d, cents);
        if (value !== d.profile.discretionaryBudgetCents) {
          commit({ ...d, profile: { ...d.profile, discretionaryBudgetCents: value } });
        }
        return value;
      },

      restoreAllocations(snapshot) {
        const d = get().data;
        commit({
          ...d,
          goals: d.goals.map((g) => {
            const cents = snapshot[g.id];
            return cents === undefined ? g : { ...g, allocationCents: cents };
          }),
        });
      },

      assignUnassigned(goalId) {
        const d = get().data;
        const result = assignUnassignedTo(d, goalId, today(), modelFor(d, today()));
        if (!result) return;
        const goal = d.goals.find((g) => g.id === goalId)!;
        commitAndAnnounce(result.state, () => `${formatMoney(result.cents)} a month assigned to ${goal.shortName}.`);
      },

      rebalance(goalId, donorId, pullCents) {
        const d = get().data;
        const moved = moveAllocation(d, goalId, donorId, pullCents);
        if (!moved) return;
        const goal = d.goals.find((g) => g.id === goalId)!;
        const donor = d.goals.find((g) => g.id === donorId)!;
        commitAndAnnounce(moved, (next) => {
          const eta = modelFor(next, today()).goals.find((g) => g.goal.id === goalId)?.etaDate;
          const when = eta ? `now ${formatDate(eta)}` : 'has no date yet';
          return `Moved ${formatMoney(pullCents)} a month from ${donor.shortName} to ${goal.shortName}. ${goal.shortName} ${when}.`;
        });
      },

      setAutoSweep(on) {
        const d = get().data;
        if (d.autoSweep !== on) commit({ ...d, autoSweep: on });
      },

      addGoal(input) {
        const created = createGoal(get().data, input, now());
        if (!created) return null;
        const { state, id } = created;
        set((s) => ({ data: settle(state), toasts: withoutUndo(s.toasts), ui: { ...s.ui, highlightGoalId: id } }));
        return id;
      },

      deleteGoal(id) {
        const before = get().data;
        const next = removeGoal(before, id);
        if (!next) return;
        const goal = before.goals.find((g) => g.id === id)!;
        commitWithToast(next, `${goal.shortName} deleted.`, before);
      },

      markPurchased(id) {
        const before = get().data;
        const next = purchaseGoal(before, id);
        if (!next) return;
        const goal = before.goals.find((g) => g.id === id)!;
        commitWithToast(next, `${goal.shortName} purchased.`, before);
      },

      toggleRedirect(itemId) {
        const result = toggleRedirectItem(get().data, itemId);
        if (!result) return false;
        if (result.trimmed) {
          set((s) => ({ data: settle(result.state), ...toastPatch(s, 'Allocations trimmed to fit your surplus') }));
        } else {
          commit(result.state);
        }
        return true;
      },

      sealVault(id) {
        const d = get().data;
        commit({ ...d, vaults: d.vaults.map((v) => (v.id === id ? { ...v, sealed: true } : v)) });
      },
      unsealVault(id) {
        const d = get().data;
        commit({ ...d, vaults: d.vaults.map((v) => (v.id === id ? { ...v, sealed: false } : v)) });
      },

      triggerRule(ruleId) {
        const before = get().data;
        const rule = before.rules.find((r) => r.id === ruleId);
        const next = planTrigger(before, ruleId, now());
        if (!rule || !next) return false;
        const moved = next.rules.find((r) => r.id === ruleId)!.movedCents - rule.movedCents;
        let toast: string;
        let spoken: string;
        if (rule.kind === 'skip') {
          const goal = before.goals.find((g) => g.id === before.primaryGoalId)!;
          toast = `${formatMoney(moved)} moved to ${goal.shortName}.`;
          spoken = `${toast} Skipped ${rule.merchant ?? 'a purchase'}.`;
        } else {
          const vault = before.vaults.find((v) => v.id === rule.targetVaultId)!;
          const count = next.rules.find((r) => r.id === ruleId)!.sweptIds.length - rule.sweptIds.length;
          toast = `${formatMoney(moved)} moved to ${vault.name}.`;
          spoken = `${toast} Rounded up ${count} ${count === 1 ? 'purchase' : 'purchases'}.`;
        }
        commitWithToast(next, toast, before);
        get().announce(spoken);
        return true;
      },

      addRule(input) {
        const created = createRule(get().data, input);
        if (!created) return null;
        commit(created.state);
        return created.id;
      },

      toggleRule(id) {
        const d = get().data;
        const rule = d.rules.find((r) => r.id === id);
        if (!rule) return;
        commitAndAnnounce(
          { ...d, rules: d.rules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)) },
          () => `${rule.label} ${rule.enabled ? 'off' : 'on'}.`,
        );
      },

      deleteRule(id) {
        const before = get().data;
        const rule = before.rules.find((r) => r.id === id);
        if (!rule) return;
        commitWithToast({ ...before, rules: before.rules.filter((r) => r.id !== id) }, `${rule.label} deleted.`, before);
      },

      restoreBackup(state) {
        commitWithToast(state, 'Backup restored.', get().data);
        // The routing canvas keeps the opening budget for its Restore button; a new data set needs a new one.
        set((s) => ({
          toasts: s.toasts.map((t, i) => (i === s.toasts.length - 1 ? { ...t, rebase: true } : t)),
          ui: { ...s.ui, resetId: s.ui.resetId + 1 },
        }));
      },

      resetDemo() {
        set({ data: createSeedState(now()), toasts: [], ui: { ...initialUi(), announcementId: get().ui.announcementId, resetId: get().ui.resetId + 1 } });
        saveState(safeLocalStorage(), get().data);
      },

      openDrawer(tab, focusGoalId) {
        set((s) => ({ ui: { ...s.ui, drawer: { open: true, tab, focusGoalId: focusGoalId ?? null } } }));
      },
      closeDrawer() {
        set((s) => ({ ui: { ...s.ui, drawer: { ...s.ui.drawer, open: false } } }));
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
        set((s) => ({
          data: toast.undo ?? s.data,
          toasts: s.toasts.filter((t) => t.id !== id),
          ...(toast.rebase && toast.undo ? { ui: { ...s.ui, resetId: s.ui.resetId + 1 } } : {}),
        }));
        get().announce('Undone.');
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

export const appStore = createAppStore(loadState(safeLocalStorage(), now()));

const SAVE_DEBOUNCE_MS = 250;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
appStore.subscribe((state, prev) => {
  if (state.data === prev.data) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = undefined;
    saveState(safeLocalStorage(), appStore.getState().data);
  }, SAVE_DEBOUNCE_MS);
});
// A pending debounced save must not be lost when the tab closes or reloads.
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    if (saveTimer === undefined) return;
    clearTimeout(saveTimer);
    saveTimer = undefined;
    saveState(safeLocalStorage(), appStore.getState().data);
  });
}

export function useApp<T>(selector: (s: AppStore) => T): T {
  return useStore(appStore, selector);
}

/** The model for the current data and local day. Every caller shares one computation (architecture P3). */
export function useModel(): Model {
  return modelFor(useApp((s) => s.data), useToday());
}
