// What the owner's first sign-in in a browser does with the copy that browser saved before the fund
// was shared (architecture P4). Pure: the session reads the copy, the link flag and the fund.
import type { Role } from './access';
import type { AppState } from './types';

export type FirstSignIn = 'upload-local' | 'upload-seed' | 'ask' | 'use-server';

/**
 * A member always opens the server's fund. The owner with no fund on the server uploads this
 * browser's valid copy, or the seed when it has none. With a fund on the server, the owner is asked
 * which to keep while the browser holds a copy it has not linked yet. The local copy never changes.
 */
export function firstSignIn(role: Role, local: AppState | null, server: AppState | null, linked: boolean): FirstSignIn {
  if (role === 'member') return 'use-server';
  if (!server) return local ? 'upload-local' : 'upload-seed';
  return local && !linked ? 'ask' : 'use-server';
}
