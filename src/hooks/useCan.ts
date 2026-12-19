import type { Area } from '../lib/access';
import { appStore, blockedReason, useApp } from '../state/store';

/** True when this person can change `area` now: its switch is on (or they own the fund) and the page is online. */
export const useCan = (area: Area): boolean => useApp((s) => s.can(area));

/**
 * Says through the store's live region why `area` cannot change now. A blocked control calls it when
 * pressed, in place of its action (design-system README, Area note).
 */
export function announceBlocked(area: Area): void {
  const { session, announce } = appStore.getState();
  announce(blockedReason(session.online, area));
}
