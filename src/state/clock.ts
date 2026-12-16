import { useSyncExternalStore } from 'react';
import { localDayKey } from '../lib/dates';

export { localDayKey };

/**
 * The app's one clock (architecture P3). Render-time dates come from `useToday()`, which changes only when the
 * local day changes. Event-time and tick-time reads use `now()`. Tests pin time with `setNowForTests`.
 */

let override: Date | null = null;

/** The current time, or the test override when one is set. */
export function now(): Date {
  return override ? new Date(override.getTime()) : new Date();
}

export function setNowForTests(at: Date | null): void {
  override = at;
}

let cached: { key: string; at: Date } | null = null;

/** One `Date` object per local day, so render-time memos keep their identity until midnight. */
export function today(): Date {
  const at = now();
  const key = localDayKey(at);
  if (!cached || cached.key !== key) cached = { key, at };
  return cached.at;
}

/** Day checks the shared tick also runs, for a laptop that wakes on a new day with the tab in front. */
const dayChecks = new Set<() => void>();

/**
 * Calls `onChange` when the local day changes: by a timer 1 s after each local midnight, on returning to the
 * tab or window, and on the shared 1 s tick while it runs. A sleeping laptop can hold the midnight timer back,
 * and waking with the tab in front fires no event.
 */
export function subscribeDay(onChange: () => void): () => void {
  let last = localDayKey(now());
  let timer: ReturnType<typeof setTimeout> | undefined;
  const check = () => {
    const key = localDayKey(now());
    if (key === last) return;
    last = key;
    onChange();
  };
  const arm = () => {
    const at = now();
    const midnight = new Date(at.getFullYear(), at.getMonth(), at.getDate() + 1);
    timer = setTimeout(() => {
      check();
      arm();
    }, midnight.getTime() - at.getTime() + 1000);
  };
  arm();
  dayChecks.add(check);
  const hasDom = typeof document !== 'undefined';
  if (hasDom) {
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
  }
  return () => {
    clearTimeout(timer);
    dayChecks.delete(check);
    if (hasDom) {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    }
  };
}

/** Today's date for rendering. Re-renders the caller once, just after local midnight. */
export function useToday(): Date {
  return useSyncExternalStore(subscribeDay, today, today);
}

const tickers = new Set<(at: Date) => void>();
let interval: ReturnType<typeof setInterval> | undefined;
let watchingVisibility = false;

const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';

function tick() {
  for (const check of [...dayChecks]) check();
  const at = now();
  for (const onTick of [...tickers]) onTick(at);
}

/** One shared 1 s interval, running only while someone listens and the tab is visible. */
function syncInterval() {
  const run = tickers.size > 0 && !hidden();
  if (run && interval === undefined) interval = setInterval(tick, 1000);
  if (!run && interval !== undefined) {
    clearInterval(interval);
    interval = undefined;
  }
}

function onVisibility() {
  const wasRunning = interval !== undefined;
  syncInterval();
  if (!wasRunning && interval !== undefined) tick(); // Shown again: bring every figure up to date at once.
}

/** Calls `onTick` once a second with the current time. Stops while the tab is hidden. */
export function subscribeTick(onTick: (at: Date) => void): () => void {
  tickers.add(onTick);
  if (!watchingVisibility && typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibility);
    watchingVisibility = true;
  }
  syncInterval();
  return () => {
    tickers.delete(onTick);
    syncInterval();
    if (tickers.size === 0 && watchingVisibility) {
      document.removeEventListener('visibilitychange', onVisibility);
      watchingVisibility = false;
    }
  };
}
