// The signed-in session (architecture P4, P8, P9). It loads auth, fund, people and writer from
// src/firebase/* with import(), so Firebase sits in later chunks and the gate paints from the entry
// chunk. config.ts holds no Firebase code, so it is imported directly. The session signs in, checks
// access, listens to the fund, the people and the activity, and feeds the store. Every status it
// sets has a gate screen (P8).
import { useSyncExternalStore } from 'react';
import type { SignedIn } from '../firebase/auth';
import { isConfigured, USE_EMULATORS } from '../firebase/config';
import type { FundSnapshot } from '../firebase/fund';
import type { ActivityEntry, People } from '../firebase/people';
import type { Role, Switches } from '../lib/access';
import { firstSignIn } from '../lib/firstSignIn';
import { fundSummary } from '../lib/fundDocs';
import { createSeedState } from '../lib/seed';
import { isLinked, markLinked, readLocalState, safeLocalStorage } from '../lib/storage';
import type { AppState } from '../lib/types';
import { now } from './clock';
import { nullWriter, type FundWriter, type WriteResult } from './fundWriter';
import { appStore, notSavedText, OFFLINE, type Session, type SessionStatus } from './store';

export type FundSummary = ReturnType<typeof fundSummary>;

/** The two copies the owner chooses between while the status is 'choose'. */
export interface Choice {
  server: FundSummary;
  local: FundSummary;
}

/** The activity phrase of the owner's choice to keep this browser's copy over the shared fund. */
const KEPT_BROWSER_COPY = "replaced the fund with a browser's copy.";

/** A value that hooks read through useSyncExternalStore. */
function shared<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next: T) {
      if (Object.is(next, value)) return;
      value = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const activity = shared<ActivityEntry[]>([]);
const people = shared<People | null>(null);
const choice = shared<Choice | null>(null);
const signedIn = shared<SignedIn | null>(null);

/** The newest 100 change records, newest first. Empty while signed out. */
export function useActivity(): ActivityEntry[] {
  return useSyncExternalStore(activity.subscribe, activity.get);
}

/** The owner, the member and the open invites, or null before the first snapshot. */
export function usePeople(): People | null {
  return useSyncExternalStore(people.subscribe, people.get);
}

/** The signed-in account's uid, email and name, or null while signed out. */
export function useSignedIn(): SignedIn | null {
  return useSyncExternalStore(signedIn.subscribe, signedIn.get);
}

/** The figures of both copies while the owner chooses, else null. */
export function useChoice(): Choice | null {
  return useSyncExternalStore(choice.subscribe, choice.get);
}

const loadFirebase = async () => {
  const [auth, fund, peopleModule, writer] = await Promise.all([
    import('../firebase/auth'),
    import('../firebase/fund'),
    import('../firebase/people'),
    import('../firebase/writer'),
  ]);
  return { ...auth, ...fund, ...peopleModule, ...writer };
};
type Firebase = Awaited<ReturnType<typeof loadFirebase>>;

const setSession = (patch: Partial<Session>) => appStore.getState().setSession(patch);

function show(status: SessionStatus): void {
  if (status !== 'choose') choice.set(null);
  if (appStore.getState().session.status !== status) setSession({ status });
}

/** The open account's answers to chooseCopy and repairWithBackup, or null while none listens. */
let account: { choose(which: 'server' | 'local'): Promise<void>; repair(backup: AppState): Promise<void> } | null = null;

/**
 * Opens the fund for `user`: checks access, joins from an invite, then listens. Returns the function
 * that ends every listener. `onCache` hears whether the latest fund snapshot came from the cache.
 */
function openAccount(fb: Firebase, user: SignedIn, onCache: (fromCache: boolean) => void): () => void {
  const storage = safeLocalStorage();
  let ended = false;
  const stops: (() => void)[] = [];
  /** The newest fund snapshot from the server. Cached ones never decide anything (P4). */
  let latest: FundSnapshot | null = null;
  let role: Role = 'owner';
  let writer: FundWriter = nullWriter;
  /** True once the first-sign-in decision is made; from then on every snapshot goes to the store. */
  let settled = false;
  /** True while an upload or a replace is on its way. */
  let busy = false;
  /** True after a replace landed, until the snapshot that carries it arrives. */
  let awaiting = false;
  /** The empty fund is uploaded to at most once per sign-in. */
  let uploaded = false;

  const close = () => {
    ended = true;
    for (const stop of stops.splice(0)) stop();
    appStore.getState().setWriter(nullWriter);
    people.set(null);
    activity.set([]);
    choice.set(null);
    if (account === answers) account = null;
  };
  const lose = (status: 'no-access' | 'failed') => {
    close();
    show(status);
  };

  const upload = async (state: AppState) => {
    busy = true;
    uploaded = true;
    const result: WriteResult = await fb.createFund(state, user).catch(() => ({ ok: false, reason: 'failed' }));
    busy = false;
    if (ended) return;
    if (result.ok) markLinked(storage);
    // createFund refuses when another device created the fund first; that fund's snapshot then decides.
    if (result.ok || latest?.exists) decide();
    else show('failed');
  };

  function decide(): void {
    if (ended || busy || awaiting || !latest) return;
    const { state, exists } = latest;
    if (!exists) {
      // Only the owner creates the fund. A member's doc without a fund gives the member nothing to open.
      if (role === 'member') return lose('no-access');
      if (uploaded) return;
      const local = readLocalState(storage);
      const decision = firstSignIn('owner', local, null, isLinked(storage));
      void upload(decision === 'upload-local' && local ? local : createSeedState(now()));
      return;
    }
    // Invalid data never loads the seed, which would overwrite the shared fund (P4).
    if (!state) return show('invalid');
    if (!settled) {
      const local = readLocalState(storage);
      if (local && firstSignIn(role, local, state, isLinked(storage)) === 'ask') {
        choice.set({ server: fundSummary(state), local: fundSummary(local) });
        return show('choose');
      }
      settled = true;
      if (role === 'owner') markLinked(storage);
    }
    appStore.getState().receive(state, latest.changedBy, latest.changeId);
    show('ready');
  }

  /** Sends one replace. False, with the failed screen, when it does not land. */
  const replace = async (write: () => Promise<WriteResult>): Promise<boolean> => {
    busy = true;
    show('starting');
    const result: WriteResult = await write().catch(() => ({ ok: false, reason: 'failed' }));
    busy = false;
    if (ended) return false;
    if (!result.ok) {
      show('failed');
      return false;
    }
    // The write's snapshot may have come while it was out. Otherwise the screen waits for it, so it
    // never shows the fund from before the write.
    awaiting = result.changeId !== undefined && latest?.changeId !== result.changeId;
    return true;
  };

  async function choose(which: 'server' | 'local'): Promise<void> {
    if (ended || busy || !latest?.state || appStore.getState().session.status !== 'choose') return;
    const local = readLocalState(storage);
    const server = latest.state;
    const meta = { area: 'backups', kind: 'replace', text: KEPT_BROWSER_COPY, subject: 'firstSignIn' } as const;
    if (which === 'local' && local && !(await replace(() => writer.commit(server, local, meta)))) return;
    markLinked(storage);
    settled = true;
    decide();
  }

  /**
   * Restore backup on the invalid screen (P4, P8): every document of the backup goes up whole, and
   * restoreFund deletes the stored items the backup lacks, so no corrupt item stays behind.
   */
  async function repair(backup: AppState): Promise<void> {
    const { session, can } = appStore.getState();
    if (ended || busy || session.status !== 'invalid' || !can('backups')) return;
    if (await replace(() => fb.restoreFund(backup, user))) decide();
  }

  const answers = { choose, repair };

  const onFund = (snap: FundSnapshot) => {
    if (ended) return;
    onCache(snap.fromCache);
    // A cached snapshot can miss the fund or part of it, so only the server's answer decides.
    if (snap.fromCache) return;
    latest = snap;
    awaiting = false;
    decide();
  };

  const onPeople = (p: People) => {
    if (ended) return;
    people.set(p);
    const names: Record<string, string> = {};
    if (p.ownerUid && p.ownerName) names[p.ownerUid] = p.ownerName;
    for (const m of p.members) names[m.uid] = m.name;
    // A switch the owner flips applies to the member's next action, with no reload.
    const me = role === 'member' ? p.members.find((m) => m.uid === user.uid) : undefined;
    setSession(me ? { names, switches: me.switches } : { names });
  };

  const listen = (access: { role: Role; switches: Switches }) => {
    role = access.role;
    writer = fb.createFundWriter(user);
    setSession({ role, switches: access.switches });
    // The store wraps the writer in its own coalescing writer.
    appStore.getState().setWriter(writer);
    account = answers;
    // A refusal means the account lost access, as when the owner removes the member.
    const onError = (reason: 'denied' | 'failed') => {
      if (!ended) lose(reason === 'denied' ? 'no-access' : 'failed');
    };
    stops.push(fb.subscribeFund(onFund, onError));
    stops.push(fb.subscribePeople(onPeople, onError));
    stops.push(
      fb.subscribeActivity((entries) => {
        if (!ended) activity.set(entries);
      }, onError),
    );
  };

  const open = async () => {
    try {
      let access = await fb.accessOf(user);
      if (ended) return;
      if (access === 'invited') {
        const joined = await fb.joinWithInvite(user);
        if (ended) return;
        if (!joined.ok) return lose(joined.reason === 'denied' ? 'no-access' : 'failed');
        access = await fb.accessOf(user);
        if (ended) return;
      }
      if (access === 'none' || access === 'invited') return lose('no-access');
      listen(access);
    } catch {
      // accessOf rejects when Firestore cannot answer, as when offline.
      if (!ended) lose('failed');
    }
  };

  setSession({ status: 'starting', uid: user.uid, names: {} });
  void open();
  return close;
}

/**
 * Loads Firebase, follows the signed-in account and keeps the store, the people and the activity
 * live. `session.online` is false while the browser is offline or the fund comes from the cache.
 * Returns the function that stops everything.
 */
export function startSession(): () => void {
  if (!isConfigured()) {
    show('not-set-up');
    return () => {};
  }
  let stopped = false;
  let fromCache = false;
  let unwatch = () => {};
  let endAccount = () => {};

  const syncOnline = () => {
    const online = navigator.onLine && !fromCache;
    if (appStore.getState().session.online !== online) setSession({ online });
  };
  const onCache = (cached: boolean) => {
    fromCache = cached;
    syncOnline();
  };
  window.addEventListener('online', syncOnline);
  window.addEventListener('offline', syncOnline);
  syncOnline();

  void (async () => {
    try {
      const fb = await loadFirebase();
      if (stopped) return;
      // Emulator builds sign in as the ?as= test identity first, so the watch starts on that account.
      if (USE_EMULATORS) await fb.emulatorSignIn(new URLSearchParams(window.location.search).get('as') ?? '');
      if (stopped) return;
      unwatch = fb.watchUser((user) => {
        endAccount();
        onCache(false);
        signedIn.set(user);
        if (user) {
          endAccount = openAccount(fb, user, onCache);
        } else {
          endAccount = () => {};
          setSession({ uid: null, names: {} });
          show('signed-out');
        }
      });
    } catch {
      // The Firebase chunks did not load, or the emulator sign-in failed.
      if (!stopped) show('failed');
    }
  })();

  return () => {
    stopped = true;
    unwatch();
    endAccount();
    window.removeEventListener('online', syncOnline);
    window.removeEventListener('offline', syncOnline);
  };
}

/** The owner's answer on the choose screen. Either way this browser's copy stays as it is. */
export async function chooseCopy(which: 'server' | 'local'): Promise<void> {
  await account?.choose(which);
}

/** Writes a parsed backup over fund data that failed validation, for a person allowed to restore. */
export async function repairWithBackup(backup: AppState): Promise<void> {
  await account?.repair(backup);
}

/**
 * The sign-in gate's sentence for a sign-in that did not finish, or null when the person closed the
 * popup or opened a second one, which needs no word (P8).
 */
export function signInFailure(error: unknown): string | null {
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : null;
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return null;
  if (code === 'auth/popup-blocked') return 'Sign-in did not finish. Allow pop-ups for this site, then try again.';
  return 'Sign-in did not finish. Check your connection and try again.';
}

/**
 * Opens the Google sign-in popup. Resolves null when the sign-in finished or the person closed the
 * popup, else the sentence the gate shows under the button.
 */
export async function signInWithGoogle(): Promise<string | null> {
  try {
    const auth = await import('../firebase/auth');
    await auth.signInWithGoogle();
    return null;
  } catch (error) {
    return signInFailure(error);
  }
}

type PeopleModule = typeof import('../firebase/people');

/**
 * Sends one people change for the owner. Offline it announces why and sends nothing, so Firestore
 * never queues it. A refusal or failure toasts, and the server's people stay on screen (P8).
 * Resolves true when the change landed.
 */
async function changePeople(write: (module: PeopleModule) => Promise<WriteResult>): Promise<boolean> {
  const { session, announce } = appStore.getState();
  if (session.role !== 'owner') return false;
  if (!session.online) {
    announce(OFFLINE);
    return false;
  }
  const result: WriteResult = await import('../firebase/people')
    .then(write)
    .catch(() => ({ ok: false, reason: 'failed' }));
  if (!result.ok) appStore.getState().pushToast(notSavedText(result.reason, 'owner', 'people'));
  return result.ok;
}

/** Owner only. Invites `email` with `switches`. */
export function invitePerson(email: string, switches: Switches): Promise<boolean> {
  return changePeople((p) => p.invite(email, switches));
}

/** Owner only. Sets the switches of the member, by uid, or of the open invite, by email. */
export function setPersonSwitches(target: { uid: string } | { email: string }, switches: Switches): Promise<boolean> {
  return changePeople((p) => p.setSwitches(target, switches));
}

/** Owner only. Removes the member, when `uid` is given, and any invite for `email`. */
export function removePerson(person: { uid?: string; email: string }): Promise<boolean> {
  return changePeople((p) => p.removePerson(person));
}

export async function signOut(): Promise<void> {
  try {
    const auth = await import('../firebase/auth');
    await auth.signOutUser();
  } catch {
    // Firebase did not load; the screen stays as it is.
  }
}
