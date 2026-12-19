import type { Area } from '../lib/access';
import { useApp } from '../state/store';

/** True when this person can change `area` now: its switch is on (or they own the fund) and the page is online. */
export const useCan = (area: Area): boolean => useApp((s) => s.can(area));
