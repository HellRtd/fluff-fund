// @vitest-environment happy-dom
import { MotionGlobalConfig } from 'framer-motion';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { SignedIn } from '../../firebase/auth';
import type { ActivityEntry, People } from '../../firebase/people';
import { DEFAULT_SWITCHES, type Switches } from '../../lib/access';
import { setNowForTests } from '../../state/clock';
import { invitePerson, removePerson, setPersonSwitches, signOut } from '../../state/session';
import { appStore } from '../../state/store';
import { AccountButton } from './AccountButton';
import { FundPanel } from './FundPanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The session's people, activity and account, as hooks the test sets.
const fake = vi.hoisted(() => ({
  people: null as People | null,
  activity: [] as ActivityEntry[],
  me: null as SignedIn | null,
  listeners: new Set<() => void>(),
}));

vi.mock('../../state/session', async () => {
  const { useSyncExternalStore } = await import('react');
  const subscribe = (listener: () => void) => {
    fake.listeners.add(listener);
    return () => {
      fake.listeners.delete(listener);
    };
  };
  return {
    usePeople: () => useSyncExternalStore(subscribe, () => fake.people),
    useActivity: () => useSyncExternalStore(subscribe, () => fake.activity),
    useSignedIn: () => useSyncExternalStore(subscribe, () => fake.me),
    invitePerson: vi.fn(() => Promise.resolve(true)),
    setPersonSwitches: vi.fn(() => Promise.resolve(true)),
    removePerson: vi.fn(() => Promise.resolve(true)),
    signOut: vi.fn(() => Promise.resolve()),
  };
});

const OWNER: SignedIn = { uid: 'owner-uid', email: 'owner@example.com', name: 'Owner' };
const MEMBER: SignedIn = { uid: 'member-uid', email: 'member@example.com', name: 'Member' };
const member = { uid: MEMBER.uid, email: MEMBER.email, name: MEMBER.name, switches: DEFAULT_SWITCHES, joinedAt: new Date(2026, 11, 18, 9, 30) };
const joined: People = { ownerUid: OWNER.uid, ownerName: OWNER.name, members: [member], invites: [] };
const nobody: People = { ownerUid: OWNER.uid, ownerName: OWNER.name, members: [], invites: [] };
const invited: People = { ...nobody, invites: [{ email: MEMBER.email, switches: DEFAULT_SWITCHES, invitedAt: new Date(2026, 11, 18, 9) }] };

/** Sets what the session's hooks return and renders their readers again. */
const feed = (patch: Partial<Pick<typeof fake, 'people' | 'activity' | 'me'>>) =>
  act(() => {
    Object.assign(fake, patch);
    for (const listener of fake.listeners) listener();
  });

let container: HTMLDivElement;
let root: Root;

/** Renders the account button and the panel as `who`, with the panel closed. */
function render(who: SignedIn, people: People | null = joined) {
  const role = who.uid === OWNER.uid ? 'owner' : 'member';
  feed({ me: who, people });
  act(() => {
    appStore.getState().closeFundPanel();
    appStore.getState().setSession({ status: 'ready', uid: who.uid, role, online: true, names: { [OWNER.uid]: OWNER.name, [MEMBER.uid]: MEMBER.name } });
  });
  act(() =>
    root.render(
      <>
        <AccountButton />
        <FundPanel />
      </>,
    ),
  );
}

const accountButton = () => container.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!;
const dialog = () => container.querySelector<HTMLElement>('[role="dialog"]');
const button = (label: string) =>
  [...container.querySelectorAll('button')].find((b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label);
const switches = () => [...container.querySelectorAll<HTMLButtonElement>('[role="switch"]')];
const labelOf = (el: Element, attr: 'aria-labelledby' | 'aria-describedby') => document.getElementById(el.getAttribute(attr)!)?.textContent;
const sentence = () => container.querySelector('[data-access-sentence]')?.textContent;
const click = (el: Element | undefined) =>
  act(() => {
    (el as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
const press = (key: string) =>
  act(() => {
    (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  });
const type = (input: HTMLInputElement, value: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
const submit = (form: HTMLFormElement) =>
  act(() => {
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
/** Lets the session's promises settle inside act. */
const settle = () => act(() => Promise.resolve());
const open = () => {
  act(() => accountButton().focus());
  click(accountButton());
};

beforeEach(() => {
  MotionGlobalConfig.skipAnimations = true;
  setNowForTests(new Date(2026, 11, 18, 15, 0));
  fake.people = null;
  fake.activity = [];
  fake.me = null;
  for (const fn of [invitePerson, setPersonSwitches, removePerson, signOut]) vi.mocked(fn).mockClear();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  setNowForTests(null);
  MotionGlobalConfig.skipAnimations = false;
});

describe('the account button', () => {
  test('shows the initial in Instrument Serif and names the panel for the owner', () => {
    render(OWNER);
    expect(accountButton().textContent).toBe('O');
    expect(accountButton().querySelector('.font-serif')).not.toBeNull();
    expect(accountButton().getAttribute('aria-label')).toBe('Sharing and activity');
    expect(accountButton().getAttribute('aria-expanded')).toBe('false');
  });

  test('is named Activity for the member', () => {
    render(MEMBER);
    expect(accountButton().textContent).toBe('M');
    expect(accountButton().getAttribute('aria-label')).toBe('Activity');
  });
});

describe('the sharing panel', () => {
  test('opens as a dialog with focus inside it', () => {
    render(OWNER);
    open();
    expect(dialog()?.getAttribute('aria-modal')).toBe('true');
    expect(accountButton().getAttribute('aria-expanded')).toBe('true');
    expect(dialog()?.contains(document.activeElement)).toBe(true);
  });

  test('the owner sees five switches in order, each with its description', () => {
    render(OWNER);
    open();
    expect(switches().map((s) => labelOf(s, 'aria-labelledby'))).toEqual(['Deposits', 'Goals', 'Vaults', 'Savings rules', 'Backups']);
    expect(switches().map((s) => labelOf(s, 'aria-describedby'))).toEqual([
      'Add money to goals.',
      'Change goals.',
      'Change vault seals.',
      'Change savings rules.',
      'Restore backups.',
    ]);
    expect(switches().map((s) => s.getAttribute('aria-checked'))).toEqual(['true', 'true', 'false', 'false', 'false']);
    expect(container.textContent).toContain('Member joined on 18 Dec 2026.');
    expect(sentence()).toBe('Member can add money to goals and change goals. Member cannot change vault seals, change savings rules or restore backups.');
  });

  test('flipping Vaults calls setPersonSwitches, updates the sentence and announces it', async () => {
    render(OWNER);
    open();
    const said = appStore.getState().ui.announcementId;
    click(switches()[2]);
    expect(setPersonSwitches).toHaveBeenCalledWith({ uid: 'member-uid' }, { ...DEFAULT_SWITCHES, vaults: true });
    expect(switches()[2]!.getAttribute('aria-checked')).toBe('true');
    const vaultsOn = 'Member can add money to goals, change goals and change vault seals. Member cannot change savings rules or restore backups.';
    expect(sentence()).toBe(vaultsOn);
    // The store's one live region speaks the sentence (P7); the panel holds no live region of its own.
    expect(appStore.getState().ui.announcement).toBe(vaultsOn);
    expect(appStore.getState().ui.announcementId).toBe(said + 1);
    expect(dialog()!.querySelector('[aria-live]')).toBeNull();
    await settle();
    // The server's copy then carries the change.
    feed({ people: { ...joined, members: [{ ...member, switches: { ...DEFAULT_SWITCHES, vaults: true } }] } });
    expect(switches()[2]!.getAttribute('aria-checked')).toBe('true');
  });

  test('two quick flips send one write at a time in click order, and the panel ends on the last write', async () => {
    const writes: { switches: Switches; resolve(ok: boolean): void }[] = [];
    const held = (_target: unknown, next: Switches) => new Promise<boolean>((resolve) => writes.push({ switches: next, resolve }));
    vi.mocked(setPersonSwitches).mockImplementationOnce(held).mockImplementationOnce(held);
    const checked = () => switches().map((s) => s.getAttribute('aria-checked'));
    const serverHolds = (next: Switches) => feed({ people: { ...joined, members: [{ ...member, switches: next }] } });
    const first = { ...DEFAULT_SWITCHES, vaults: true };
    const last = { ...first, rules: true };
    render(OWNER);
    open();
    click(switches()[2]);
    click(switches()[3]);
    // The second flip waits behind the first write.
    expect(setPersonSwitches).toHaveBeenCalledTimes(1);
    expect(writes[0]!.switches).toEqual(first);
    await act(async () => writes[0]!.resolve(true));
    serverHolds(first);
    expect(setPersonSwitches).toHaveBeenCalledTimes(2);
    expect(writes[1]!.switches).toEqual(last);
    expect(checked()).toEqual(['true', 'true', 'true', 'true', 'false']);
    await act(async () => writes[1]!.resolve(true));
    serverHolds(last);
    expect(checked()).toEqual(['true', 'true', 'true', 'true', 'false']);
    expect(sentence()).toBe('Member can add money to goals, change goals, change vault seals and change savings rules. Member cannot restore backups.');
  });

  test('a flip the server refuses switches back', async () => {
    vi.mocked(setPersonSwitches).mockResolvedValueOnce(false);
    render(OWNER);
    open();
    click(switches()[2]);
    await settle();
    expect(switches()[2]!.getAttribute('aria-checked')).toBe('false');
    expect(sentence()).toMatch(/^Member can add money to goals and change goals\./);
  });

  test('Invite with member@ shows the field error and calls nothing', () => {
    render(OWNER, nobody);
    open();
    const input = container.querySelector<HTMLInputElement>('input[type="email"]')!;
    expect(document.querySelector(`label[for="${input.id}"]`)?.textContent).toBe('Email of the person to invite');
    type(input, 'member@');
    submit(input.form!);
    expect(invitePerson).not.toHaveBeenCalled();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(input.getAttribute('aria-describedby')!)?.textContent).toBe(
      'Enter an email address, like name@example.com.',
    );
  });

  test('Invite with a whole address invites it with the default switches', async () => {
    render(OWNER, nobody);
    open();
    const input = container.querySelector<HTMLInputElement>('input[type="email"]')!;
    act(() => input.focus());
    type(input, ' Member@Example.com ');
    act(() => button('Invite')!.focus());
    click(button('Invite'));
    expect(invitePerson).toHaveBeenCalledWith('member@example.com', DEFAULT_SWITCHES);
    await settle();
    feed({ people: invited });
    expect(container.textContent).toContain('member@example.com is invited. They sign in with this Google account to join.');
    expect(switches()).toHaveLength(5);
    // The form is gone, so focus moves to the first switch.
    expect(document.activeElement).toBe(switches()[0]);
  });

  test("an invite's switches change by its email", () => {
    render(OWNER, invited);
    open();
    click(switches()[4]);
    expect(setPersonSwitches).toHaveBeenCalledWith({ email: 'member@example.com' }, { ...DEFAULT_SWITCHES, backups: true });
  });

  test('Remove Member needs two clicks', async () => {
    render(OWNER);
    open();
    act(() => button('Remove Member')!.focus());
    click(button('Remove Member'));
    expect(removePerson).not.toHaveBeenCalled();
    expect(button('Click again to remove')).toBeDefined();
    click(button('Click again to remove'));
    expect(removePerson).toHaveBeenCalledWith({ uid: 'member-uid', email: 'member@example.com' });
    await settle();
    expect(appStore.getState().toasts.at(-1)?.text).toBe('Member removed.');
    feed({ people: nobody });
    // The invite form returns, with focus in its field.
    expect(document.activeElement).toBe(container.querySelector('input[type="email"]'));
  });

  test('Esc on an armed Remove disarms it and keeps the panel open', () => {
    render(OWNER);
    open();
    const remove = button('Remove Member')!;
    act(() => remove.focus());
    click(remove);
    press('Escape');
    expect(button('Remove Member')).toBeDefined();
    expect(dialog()).not.toBeNull();
    expect(removePerson).not.toHaveBeenCalled();
  });

  test('the member sees Activity and Sign out only', () => {
    render(MEMBER);
    open();
    expect(switches()).toHaveLength(0);
    expect(container.querySelector('input')).toBeNull();
    expect(button('Remove Member')).toBeUndefined();
    expect(container.textContent).not.toContain('Sharing');
    expect(dialog()?.querySelector('h2')?.textContent).toBe('Activity');
    expect([...dialog()!.querySelectorAll('button')].map((b) => b.textContent?.trim() || b.getAttribute('aria-label'))).toEqual([
      'Close',
      'Sign out',
    ]);
    expect(container.textContent).toContain('Signed in as member@example.com');
  });

  test('Sign out closes the panel and signs out', () => {
    render(MEMBER);
    open();
    click(button('Sign out'));
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(appStore.getState().ui.fundPanel).toBe(false);
  });

  test('Esc closes and returns focus to the account button', () => {
    render(OWNER);
    open();
    expect(document.activeElement).not.toBe(accountButton());
    press('Escape');
    expect(appStore.getState().ui.fundPanel).toBe(false);
    expect(document.activeElement).toBe(accountButton());
  });
});

describe('the activity list', () => {
  test('shows the empty state', () => {
    render(MEMBER);
    open();
    expect(container.textContent).toContain('No changes yet. Changes either of you make appear here.');
  });

  test('names each person, calls the viewer You, and reads Just now for a pending time', () => {
    render(OWNER);
    feed({
      activity: [
        { id: 'c3', by: OWNER.uid, at: null, text: 'sealed Money Market Fund.' },
        { id: 'c2', by: MEMBER.uid, at: new Date(2026, 11, 18, 10, 42), text: 'added Rs 5,000 to Leica Q3.' },
        { id: 'c1', by: MEMBER.uid, at: new Date(2026, 11, 17, 9, 15), text: 'made Leica Q3 the primary focus.' },
      ],
    });
    open();
    const rows = [...container.querySelectorAll('li')].filter((li) => !li.querySelector('[role="switch"]'));
    expect(rows.map((li) => [...li.children].map((c) => c.textContent))).toEqual([
      ['You sealed Money Market Fund.', 'Just now'],
      ['Member added Rs 5,000 to Leica Q3.', '10:42'],
      ['Member made Leica Q3 the primary focus.', '17 Dec'],
    ]);
    expect(container.textContent).not.toContain('Invalid Date');
    expect(rows[1]!.children[1]!.className).toContain('font-mono');
    expect(container.querySelector('h3')?.textContent).toBe('Activity');
  });
});
