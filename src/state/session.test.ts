// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { SignedIn } from '../firebase/auth';
import type { FundSnapshot } from '../firebase/fund';
import type { People } from '../firebase/people';
import { DEFAULT_SWITCHES, type Switches } from '../lib/access';
import { fundSummary } from '../lib/fundDocs';
import { createSeedState } from '../lib/seed';
import { LINKED_KEY, STORAGE_KEY } from '../lib/storage';
import type { AppState } from '../lib/types';
import type { FundWriter } from './fundWriter';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Reason = 'denied' | 'failed';
interface Listener<T> {
  on(value: T): void;
  onError(reason: Reason): void;
  stopped: boolean;
}

const fb = vi.hoisted(() => {
  const listener = <T>(): { current: Listener<T> | null } => ({ current: null });
  return {
    configured: true,
    emulators: false,
    calls: [] as string[],
    onUser: null as ((user: SignedIn | null) => void) | null,
    unwatched: false,
    fund: listener<FundSnapshot>(),
    people: listener<People>(),
    activity: listener<unknown[]>(),
    accessOf: vi.fn(),
    joinWithInvite: vi.fn(),
    invite: vi.fn(),
    setSwitches: vi.fn(),
    removePerson: vi.fn(),
    createFund: vi.fn(),
    restoreFund: vi.fn(),
    emulatorSignIn: vi.fn(),
    signInWithGoogle: vi.fn(),
    signOutUser: vi.fn(),
    writer: {
      commit: vi.fn(),
      transact: vi.fn(),
      flush: vi.fn(() => Promise.resolve()),
    },
  };
});

function listen<T>(slot: { current: Listener<T> | null }) {
  return (on: (value: T) => void, onError: (reason: Reason) => void) => {
    const entry: Listener<T> = { on, onError, stopped: false };
    slot.current = entry;
    return () => {
      entry.stopped = true;
    };
  };
}

vi.mock('../firebase/config', () => ({
  get USE_EMULATORS() {
    return fb.emulators;
  },
  isConfigured: () => fb.configured,
}));
vi.mock('../firebase/auth', () => ({
  watchUser: (on: (user: SignedIn | null) => void) => {
    fb.calls.push('watchUser');
    fb.onUser = on;
    return () => {
      fb.unwatched = true;
    };
  },
  emulatorSignIn: (as: string) => {
    fb.calls.push(`emulatorSignIn:${as}`);
    return fb.emulatorSignIn(as);
  },
  signInWithGoogle: fb.signInWithGoogle,
  signOutUser: fb.signOutUser,
}));
vi.mock('../firebase/fund', () => ({ subscribeFund: listen(fb.fund), createFund: fb.createFund, restoreFund: fb.restoreFund }));
vi.mock('../firebase/people', () => ({
  subscribePeople: listen(fb.people),
  subscribeActivity: listen(fb.activity),
  accessOf: fb.accessOf,
  joinWithInvite: fb.joinWithInvite,
  invite: fb.invite,
  setSwitches: fb.setSwitches,
  removePerson: fb.removePerson,
}));
vi.mock('../firebase/writer', () => ({ createFundWriter: () => fb.writer }));

const at = new Date('2026-12-18T09:00:00Z');
const owner: SignedIn = { uid: 'owner-uid', email: 'owner@example.com', name: 'Owner' };
const member: SignedIn = { uid: 'member-uid', email: 'member@example.com', name: 'Member' };
const ALL: Switches = { deposits: true, goals: true, vaults: true, rules: true, backups: true };
const server = createSeedState(at);
const local: AppState = { ...createSeedState(at), goals: server.goals.slice(0, 2), primaryGoalId: 'leica' };

const snapshot = (patch: Partial<FundSnapshot> = {}): FundSnapshot => ({
  state: server,
  exists: true,
  fromCache: false,
  changedBy: 'owner-uid',
  changeId: 'change-1',
  ...patch,
});

const flush = async () => {
  for (let i = 0; i < 5; i++) await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
};

let session: typeof import('./session');
let appStore: typeof import('./store')['appStore'];
let nullWriter: FundWriter;
let stop: () => void;

const status = () => appStore.getState().session.status;

/** Starts the session and signs `user` in with `access`. */
async function signIn(user: SignedIn, access: unknown) {
  fb.accessOf.mockResolvedValue(access);
  stop = session.startSession();
  await flush();
  act(() => fb.onUser!(user));
  await flush();
}

/** The value a hook returns, read by rendering it once. */
function read<T>(hook: () => T): T {
  let value: T | undefined;
  const container = document.createElement('div');
  const root = createRoot(container);
  act(() =>
    root.render(
      createElement(() => {
        value = hook();
        return null;
      }),
    ),
  );
  act(() => root.unmount());
  return value as T;
}

beforeEach(async () => {
  vi.resetModules();
  Object.assign(fb, { configured: true, emulators: false, calls: [], onUser: null, unwatched: false });
  fb.fund.current = fb.people.current = fb.activity.current = null;
  for (const mock of [fb.accessOf, fb.joinWithInvite, fb.createFund, fb.restoreFund, fb.emulatorSignIn, fb.writer.commit]) mock.mockReset();
  for (const mock of [fb.invite, fb.setSwitches, fb.removePerson]) mock.mockReset().mockResolvedValue({ ok: true, changeId: 'people' });
  fb.createFund.mockResolvedValue({ ok: true, changeId: 'created' });
  fb.restoreFund.mockResolvedValue({ ok: true, changeId: 'replaced' });
  fb.writer.commit.mockResolvedValue({ ok: true, changeId: 'replaced' });
  localStorage.clear();
  Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  session = await import('./session');
  appStore = (await import('./store')).appStore;
  nullWriter = (await import('./fundWriter')).nullWriter;
  stop = () => {};
});

afterEach(() => {
  stop();
  vi.restoreAllMocks();
});

describe('the session', () => {
  test('with no Firebase settings it shows not-set-up and loads no Firebase module', async () => {
    fb.configured = false;
    stop = session.startSession();
    await flush();
    expect(status()).toBe('not-set-up');
    expect(fb.calls).toEqual([]);
  });

  test('a signed-out browser shows the sign-in screen', async () => {
    stop = session.startSession();
    await flush();
    act(() => fb.onUser!(null));
    expect(status()).toBe('signed-out');
  });

  test('an access check that rejects, as offline, shows failed', async () => {
    fb.accessOf.mockRejectedValue(new Error('unavailable'));
    stop = session.startSession();
    await flush();
    act(() => fb.onUser!(owner));
    await flush();
    expect(status()).toBe('failed');
    expect(fb.fund.current).toBeNull();
  });

  test('an account with no member doc and no invite has no access and opens no listener', async () => {
    await signIn(owner, 'none');
    expect(status()).toBe('no-access');
    expect(fb.fund.current).toBeNull();
  });

  test('an invited account joins, then opens the fund as the member', async () => {
    fb.accessOf.mockResolvedValueOnce('invited').mockResolvedValueOnce({ role: 'member', switches: DEFAULT_SWITCHES });
    fb.joinWithInvite.mockResolvedValue({ ok: true, changeId: 'joined' });
    stop = session.startSession();
    await flush();
    act(() => fb.onUser!(member));
    await flush();
    expect(fb.joinWithInvite).toHaveBeenCalledWith(member);
    expect(appStore.getState().session).toMatchObject({ uid: 'member-uid', role: 'member', switches: DEFAULT_SWITCHES });
    act(() => fb.fund.current!.on(snapshot()));
    expect(status()).toBe('ready');
  });

  test('a refused join shows no-access', async () => {
    fb.accessOf.mockResolvedValue('invited');
    fb.joinWithInvite.mockResolvedValue({ ok: false, reason: 'denied' });
    stop = session.startSession();
    await flush();
    act(() => fb.onUser!(member));
    await flush();
    expect(status()).toBe('no-access');
  });

  test('a cached empty fund uploads nothing; the server says empty, and the seed goes up', async () => {
    await signIn(owner, { role: 'owner', switches: ALL });
    act(() => fb.fund.current!.on(snapshot({ state: null, exists: false, fromCache: true })));
    await flush();
    expect(fb.createFund).not.toHaveBeenCalled();
    expect(status()).toBe('starting');

    act(() => fb.fund.current!.on(snapshot({ state: null, exists: false, fromCache: false })));
    await flush();
    expect(fb.createFund).toHaveBeenCalledTimes(1);
    const [uploaded, by] = fb.createFund.mock.calls[0]!;
    expect((uploaded as AppState).goals.map((g) => g.id)).toEqual(server.goals.map((g) => g.id));
    expect(by).toEqual(owner);
    expect(localStorage.getItem(LINKED_KEY)).toBe('1');

    act(() => fb.fund.current!.on(snapshot({ state: uploaded as AppState, changeId: 'created' })));
    expect(status()).toBe('ready');
    expect(appStore.getState().data).toEqual(uploaded);
  });

  test("the owner's browser copy goes up unchanged when the fund is empty", async () => {
    const copy = JSON.stringify(local);
    localStorage.setItem(STORAGE_KEY, copy);
    await signIn(owner, { role: 'owner', switches: ALL });
    act(() => fb.fund.current!.on(snapshot({ state: null, exists: false })));
    await flush();
    expect(fb.createFund).toHaveBeenCalledWith(local, owner);
    expect(localStorage.getItem(STORAGE_KEY)).toBe(copy);
    expect(localStorage.getItem(LINKED_KEY)).toBe('1');
  });

  test('a failed upload shows failed', async () => {
    fb.createFund.mockResolvedValue({ ok: false, reason: 'failed' });
    await signIn(owner, { role: 'owner', switches: ALL });
    act(() => fb.fund.current!.on(snapshot({ state: null, exists: false })));
    await flush();
    expect(status()).toBe('failed');
    expect(localStorage.getItem(LINKED_KEY)).toBeNull();
  });

  test('a fund another device created during the upload is offered as a choice', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(local));
    fb.createFund.mockResolvedValue({ ok: false, reason: 'failed' });
    await signIn(owner, { role: 'owner', switches: ALL });
    act(() => fb.fund.current!.on(snapshot({ state: null, exists: false })));
    await flush();
    act(() => fb.fund.current!.on(snapshot()));
    expect(status()).toBe('choose');
  });

  test('with data in both, the owner chooses; keeping the shared fund links this browser', async () => {
    const copy = JSON.stringify(local);
    localStorage.setItem(STORAGE_KEY, copy);
    await signIn(owner, { role: 'owner', switches: ALL });
    act(() => fb.fund.current!.on(snapshot()));
    expect(status()).toBe('choose');
    expect(read(session.useChoice)).toEqual({ server: fundSummary(server), local: fundSummary(local) });

    await act(() => session.chooseCopy('server'));
    expect(status()).toBe('ready');
    expect(appStore.getState().data).toEqual(server);
    expect(localStorage.getItem(LINKED_KEY)).toBe('1');
    expect(localStorage.getItem(STORAGE_KEY)).toBe(copy);
    expect(read(session.useChoice)).toBeNull();
    expect(fb.writer.commit).not.toHaveBeenCalled();
  });

  test("using this browser's copy replaces the shared fund with it", async () => {
    const copy = JSON.stringify(local);
    localStorage.setItem(STORAGE_KEY, copy);
    await signIn(owner, { role: 'owner', switches: ALL });
    act(() => fb.fund.current!.on(snapshot()));

    await act(() => session.chooseCopy('local'));
    expect(fb.writer.commit).toHaveBeenCalledWith(server, local, {
      area: 'backups',
      kind: 'replace',
      text: "replaced the fund with a browser's copy.",
      subject: 'firstSignIn',
    });
    expect(localStorage.getItem(LINKED_KEY)).toBe('1');
    expect(localStorage.getItem(STORAGE_KEY)).toBe(copy);
    // The fund from before the write never reaches the screen: the gate waits for the write's snapshot.
    expect(status()).toBe('starting');
    act(() => fb.fund.current!.on(snapshot({ state: local, changeId: 'replaced' })));
    expect(status()).toBe('ready');
    expect(appStore.getState().data).toEqual(local);
  });

  test("a replace whose snapshot came first opens the fund at once", async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(local));
    let land: (r: unknown) => void = () => {};
    fb.writer.commit.mockReturnValue(new Promise((resolve) => (land = resolve)));
    await signIn(owner, { role: 'owner', switches: ALL });
    act(() => fb.fund.current!.on(snapshot()));
    const chosen = session.chooseCopy('local');
    act(() => fb.fund.current!.on(snapshot({ state: local, changeId: 'replaced' })));
    expect(status()).toBe('starting');
    await act(async () => {
      land({ ok: true, changeId: 'replaced' });
      await chosen;
    });
    expect(status()).toBe('ready');
    expect(appStore.getState().data).toEqual(local);
  });

  test("a replace that fails shows failed and links nothing", async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(local));
    fb.writer.commit.mockResolvedValue({ ok: false, reason: 'offline' });
    await signIn(owner, { role: 'owner', switches: ALL });
    act(() => fb.fund.current!.on(snapshot()));
    await act(() => session.chooseCopy('local'));
    expect(status()).toBe('failed');
    expect(localStorage.getItem(LINKED_KEY)).toBeNull();
  });

  test('a linked browser opens the shared fund without asking', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(local));
    localStorage.setItem(LINKED_KEY, '1');
    await signIn(owner, { role: 'owner', switches: ALL });
    act(() => fb.fund.current!.on(snapshot()));
    expect(status()).toBe('ready');
  });

  test('the store gets the raw writer and every snapshot with its change id', async () => {
    const setWriter = vi.spyOn(appStore.getState(), 'setWriter');
    const receive = vi.spyOn(appStore.getState(), 'receive');
    await signIn(member, { role: 'member', switches: DEFAULT_SWITCHES });
    expect(setWriter).toHaveBeenCalledWith(fb.writer);
    act(() => fb.fund.current!.on(snapshot()));
    const next = { ...server, primaryGoalId: 'tokyo' };
    act(() => fb.fund.current!.on(snapshot({ state: next, changedBy: 'owner-uid', changeId: 'change-2' })));
    expect(receive).toHaveBeenLastCalledWith(next, 'owner-uid', 'change-2');
    expect(appStore.getState().data.primaryGoalId).toBe('tokyo');
  });

  test('invalid fund data shows invalid and never uploads the seed', async () => {
    await signIn(owner, { role: 'owner', switches: ALL });
    act(() => fb.fund.current!.on(snapshot({ state: null, exists: true })));
    await flush();
    expect(status()).toBe('invalid');
    expect(fb.createFund).not.toHaveBeenCalled();
    act(() => fb.fund.current!.on(snapshot()));
    expect(status()).toBe('ready');
  });

  test('Restore backup on invalid data puts the backup over the stored fund through restoreFund, then opens the fund', async () => {
    localStorage.setItem(LINKED_KEY, '1');
    await signIn(owner, { role: 'owner', switches: ALL });
    act(() => fb.fund.current!.on(snapshot({ state: null, exists: true, changeId: 'broken' })));
    await act(() => session.repairWithBackup(local));
    expect(fb.restoreFund.mock.calls).toEqual([[local, owner]]);
    expect(fb.writer.commit).not.toHaveBeenCalled();
    expect(status()).toBe('starting');
    act(() => fb.fund.current!.on(snapshot({ state: local, changeId: 'replaced' })));
    expect(status()).toBe('ready');
    expect(appStore.getState().data).toEqual(local);
  });

  test('a repair the server still finds invalid shows invalid again', async () => {
    await signIn(owner, { role: 'owner', switches: ALL });
    act(() => fb.fund.current!.on(snapshot({ state: null, exists: true, changeId: 'broken' })));
    await act(() => session.repairWithBackup(local));
    act(() => fb.fund.current!.on(snapshot({ state: null, exists: true, changeId: 'replaced' })));
    expect(status()).toBe('invalid');
  });

  test('a member with Backups off cannot repair, and nothing repairs a valid fund', async () => {
    await signIn(member, { role: 'member', switches: DEFAULT_SWITCHES });
    act(() => fb.fund.current!.on(snapshot({ state: null, exists: true })));
    await act(() => session.repairWithBackup(local));
    act(() => fb.fund.current!.on(snapshot()));
    await act(() => session.repairWithBackup(local));
    expect(fb.restoreFund).not.toHaveBeenCalled();
    expect(fb.writer.commit).not.toHaveBeenCalled();
  });

  test('a repair that does not land shows failed', async () => {
    fb.restoreFund.mockResolvedValue({ ok: false, reason: 'offline' });
    await signIn(owner, { role: 'owner', switches: ALL });
    act(() => fb.fund.current!.on(snapshot({ state: null, exists: true, changeId: 'broken' })));
    await act(() => session.repairWithBackup(local));
    expect(status()).toBe('failed');
  });

  test("the member's switches and everyone's names follow the people listener", async () => {
    await signIn(member, { role: 'member', switches: DEFAULT_SWITCHES });
    const vaultsOn = { ...DEFAULT_SWITCHES, vaults: true };
    const people: People = {
      ownerUid: 'owner-uid',
      ownerName: 'Owner',
      members: [{ uid: 'member-uid', email: 'member@example.com', name: 'Member', switches: vaultsOn, joinedAt: null }],
      invites: [],
    };
    act(() => fb.people.current!.on(people));
    expect(appStore.getState().session.switches).toEqual(vaultsOn);
    expect(appStore.getState().session.names).toEqual({ 'owner-uid': 'Owner', 'member-uid': 'Member' });
    expect(appStore.getState().can('vaults')).toBe(true);
    expect(read(session.usePeople)).toEqual(people);
  });

  test('the activity listener feeds useActivity', async () => {
    await signIn(owner, { role: 'owner', switches: ALL });
    const entries = [{ id: 'c1', by: 'owner-uid', at: null, text: 'added Rs 5,000 to Leica Q3.' }];
    act(() => fb.activity.current!.on(entries));
    expect(read(session.useActivity)).toEqual(entries);
  });

  test('a refused listener after ready shows no-access, stops every listener and drops the writer', async () => {
    const setWriter = vi.spyOn(appStore.getState(), 'setWriter');
    await signIn(member, { role: 'member', switches: DEFAULT_SWITCHES });
    act(() => fb.fund.current!.on(snapshot()));
    expect(status()).toBe('ready');
    act(() => fb.fund.current!.onError('denied'));
    expect(status()).toBe('no-access');
    expect([fb.fund, fb.people, fb.activity].every((l) => l.current!.stopped)).toBe(true);
    expect(setWriter).toHaveBeenLastCalledWith(nullWriter);
    expect(read(session.usePeople)).toBeNull();
    expect(read(session.useActivity)).toEqual([]);
  });

  test('a listener that fails for another reason shows failed', async () => {
    await signIn(owner, { role: 'owner', switches: ALL });
    act(() => fb.fund.current!.on(snapshot()));
    act(() => fb.people.current!.onError('failed'));
    expect(status()).toBe('failed');
  });

  test('cached snapshots and the offline event pause changes', async () => {
    await signIn(owner, { role: 'owner', switches: ALL });
    act(() => fb.fund.current!.on(snapshot()));
    act(() => fb.fund.current!.on(snapshot({ fromCache: true })));
    expect(appStore.getState().session.online).toBe(false);
    act(() => fb.fund.current!.on(snapshot({ fromCache: false })));
    expect(appStore.getState().session.online).toBe(true);
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    act(() => window.dispatchEvent(new Event('offline')));
    expect(appStore.getState().session.online).toBe(false);
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
    act(() => window.dispatchEvent(new Event('online')));
    expect(appStore.getState().session.online).toBe(true);
  });

  test('signing out ends the listeners and shows the sign-in screen', async () => {
    await signIn(owner, { role: 'owner', switches: ALL });
    act(() => fb.fund.current!.on(snapshot()));
    act(() => fb.onUser!(null));
    expect(status()).toBe('signed-out');
    expect(fb.fund.current!.stopped).toBe(true);
  });

  test('emulator builds sign in from ?as= before watching the account', async () => {
    fb.emulators = true;
    history.replaceState(null, '', '/?as=member');
    stop = session.startSession();
    await flush();
    expect(fb.calls).toEqual(['emulatorSignIn:member', 'watchUser']);
    history.replaceState(null, '', '/');
  });

  test('stopping the session ends the account watch and every listener', async () => {
    await signIn(owner, { role: 'owner', switches: ALL });
    stop();
    stop = () => {};
    expect(fb.unwatched).toBe(true);
    expect([fb.fund, fb.people, fb.activity].every((l) => l.current!.stopped)).toBe(true);
  });

  test('sign-in and sign-out go through Firebase Auth; a closed popup is not an error', async () => {
    fb.signInWithGoogle.mockRejectedValueOnce(Object.assign(new Error('Firebase: Error (auth/popup-closed-by-user).'), { code: 'auth/popup-closed-by-user' }));
    await expect(session.signInWithGoogle()).resolves.toBeNull();
    expect(fb.signInWithGoogle).toHaveBeenCalledTimes(1);
    await session.signOut();
    expect(fb.signOutUser).toHaveBeenCalledTimes(1);
  });

  test('useSignedIn follows the signed-in account', async () => {
    await signIn(owner, { role: 'owner', switches: ALL });
    expect(read(session.useSignedIn)).toEqual(owner);
    act(() => fb.onUser!(null));
    expect(read(session.useSignedIn)).toBeNull();
  });
});

describe("the owner's people changes", () => {
  test('invite, switches and remove reach people.ts and resolve true when they land', async () => {
    await signIn(owner, { role: 'owner', switches: ALL });
    await expect(session.invitePerson('invitee@example.com', DEFAULT_SWITCHES)).resolves.toBe(true);
    expect(fb.invite).toHaveBeenCalledWith('invitee@example.com', DEFAULT_SWITCHES);
    await expect(session.setPersonSwitches({ uid: 'member-uid' }, ALL)).resolves.toBe(true);
    expect(fb.setSwitches).toHaveBeenCalledWith({ uid: 'member-uid' }, ALL);
    await expect(session.removePerson({ uid: 'member-uid', email: 'member@example.com' })).resolves.toBe(true);
    expect(fb.removePerson).toHaveBeenCalledWith({ uid: 'member-uid', email: 'member@example.com' });
    expect(appStore.getState().toasts).toEqual([]);
  });

  test('offline, a change announces why and never reaches Firestore', async () => {
    await signIn(owner, { role: 'owner', switches: ALL });
    act(() => appStore.getState().setSession({ online: false }));
    await expect(session.invitePerson('invitee@example.com', DEFAULT_SWITCHES)).resolves.toBe(false);
    expect(fb.invite).not.toHaveBeenCalled();
    expect(appStore.getState().ui.announcement).toBe('Offline. Changes are paused until you reconnect.');
  });

  test('a refused or failed change toasts and resolves false', async () => {
    await signIn(owner, { role: 'owner', switches: ALL });
    fb.setSwitches.mockResolvedValueOnce({ ok: false, reason: 'denied' });
    await expect(session.setPersonSwitches({ email: 'invitee@example.com' }, ALL)).resolves.toBe(false);
    expect(appStore.getState().toasts.at(-1)?.text).toBe('Not saved. The server refused the change.');
    fb.removePerson.mockRejectedValueOnce(new Error('network'));
    await expect(session.removePerson({ email: 'invitee@example.com' })).resolves.toBe(false);
    expect(appStore.getState().toasts.at(-1)?.text).toBe('Not saved. Check your connection and try again.');
  });

  test('the member changes no people', async () => {
    await signIn(member, { role: 'member', switches: ALL });
    await expect(session.removePerson({ uid: 'member-uid', email: 'member@example.com' })).resolves.toBe(false);
    expect(fb.removePerson).not.toHaveBeenCalled();
  });
});
