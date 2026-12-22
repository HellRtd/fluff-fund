// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { DEFAULT_SWITCHES } from '../../lib/access';
import { serializeBackup } from '../../lib/backup';
import { fundSummary } from '../../lib/fundDocs';
import { formatMoney } from '../../lib/money';
import { createSeedState } from '../../lib/seed';
import { signInWithGoogle as popupSignIn } from '../../firebase/auth';
import { chooseCopy, repairWithBackup, signInWithGoogle, signOut, startSession, type Choice } from '../../state/session';
import { appStore, useApp, type SessionStatus } from '../../state/store';
import { useContext } from 'react';
import { AfterGate, Gate } from './Gate';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const fake = vi.hoisted(() => ({ choice: null as Choice | null, stopped: 0 }));

// The session's own signInWithGoogle runs, so its sentences for each Firebase error code are under test.
vi.mock('../../state/session', async (importOriginal) => ({
  startSession: vi.fn(() => () => {
    fake.stopped += 1;
  }),
  signInWithGoogle: vi.fn((await importOriginal<typeof import('../../state/session')>()).signInWithGoogle),
  signOut: vi.fn(() => Promise.resolve()),
  chooseCopy: vi.fn(() => Promise.resolve()),
  repairWithBackup: vi.fn(() => Promise.resolve()),
  useChoice: () => fake.choice,
}));

// The popup sign-in. It resolves unless a test makes it fail with a Firebase error code.
vi.mock('../../firebase/auth', () => ({ signInWithGoogle: vi.fn(() => Promise.resolve()) }));

const seed = createSeedState(new Date('2026-12-18T09:00:00Z'));
const local = { ...seed, goals: seed.goals.slice(0, 2) };

/** The app slot: a figure and a goal name from the store, as the real sections show them. */
function Figures() {
  const data = useApp((s) => s.data);
  return (
    <section>
      <p>{formatMoney(fundSummary(data).savedCents)}</p>
      <p>{data.goals[0]?.name}</p>
    </section>
  );
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  fake.choice = null;
  fake.stopped = 0;
  vi.mocked(startSession).mockClear();
  vi.mocked(signInWithGoogle).mockClear();
  vi.mocked(popupSignIn).mockClear();
  vi.mocked(signOut).mockClear();
  vi.mocked(chooseCopy).mockClear();
  vi.mocked(repairWithBackup).mockClear();
  appStore.getState().setSession({ status: 'starting', role: 'owner', switches: DEFAULT_SWITCHES, online: true });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

const show = (status: SessionStatus) => {
  act(() => appStore.getState().setSession({ status }));
  act(() =>
    root.render(
      <Gate>
        <Figures />
      </Gate>,
    ),
  );
};
const buttons = () => [...container.querySelectorAll('button')].map((b) => b.textContent);
const button = (label: string) => [...container.querySelectorAll('button')].find((b) => b.textContent?.startsWith(label));
const click = (el: Element | undefined) =>
  act(() => {
    (el as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });

const COPY: [SessionStatus, string, string[]][] = [
  ['starting', 'Opening your fund.', []],
  ['signed-out', 'Sign in to see the same fund on every device.', ['Sign in with Google']],
  ['no-access', 'This Google account has no access to a fund. Ask the owner to invite you.', ['Sign out']],
  [
    'not-set-up',
    'Fluff Fund is not connected to Firebase yet. The owner adds the project settings to src/firebase/config.ts.',
    [],
  ],
  ['invalid', "The fund's data could not be read. Restore a backup to repair it.", ['Restore backup', 'Sign out']],
  ['failed', 'The fund could not be loaded. Check your connection and reload.', ['Reload']],
];

describe('the gate', () => {
  test.each(COPY)('%s shows the wordmark first, then its copy and controls', (status, text, controls) => {
    show(status);
    expect(container.querySelector('h1')?.textContent).toBe('Fluff Fund');
    expect(container.textContent).toBe(`Fluff Fund${text}${controls.join('')}`);
    expect(buttons()).toEqual(controls);
  });

  test('starting announces itself in a polite live region', () => {
    show('starting');
    const region = container.querySelector('[role="status"]');
    expect(region?.getAttribute('aria-live')).toBe('polite');
    expect(region?.textContent).toBe('Opening your fund.');
  });

  test('Sign in with Google calls signInWithGoogle', () => {
    show('signed-out');
    click(button('Sign in with Google'));
    expect(signInWithGoogle).toHaveBeenCalledTimes(1);
  });

  test('Sign out calls signOut', () => {
    show('no-access');
    click(button('Sign out'));
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  test('choose shows both figure lines and sends the choice', () => {
    fake.choice = { server: fundSummary(seed), local: fundSummary(local) };
    show('choose');
    const shared = button('Keep the shared fund');
    const mine = button("Use this browser's copy");
    expect(container.textContent).toContain('This browser holds its own copy. Which one should the fund keep?');
    expect(shared?.textContent).toBe(`Keep the shared fund5 goals, ${formatMoney(794700000)} saved`);
    expect(formatMoney(794700000)).toBe('Rs\u00a07,947,000');
    expect(mine?.textContent).toBe(`Use this browser's copy2 goals, ${formatMoney(fundSummary(local).savedCents)} saved`);
    click(mine);
    expect(chooseCopy).toHaveBeenCalledWith('local');
    click(shared);
    expect(chooseCopy).toHaveBeenCalledWith('server');
  });

  test('one goal reads in the singular', () => {
    fake.choice = { server: fundSummary(seed), local: { goals: 1, savedCents: 500000 } };
    show('choose');
    expect(button("Use this browser's copy")?.textContent).toBe(`Use this browser's copy1 goal, ${formatMoney(500000)} saved`);
  });

  test('ready renders the app slot', () => {
    show('ready');
    expect(container.querySelector('h1')).toBeNull();
    expect(container.textContent).toContain(formatMoney(fundSummary(appStore.getState().data).savedCents));
  });

  test('App mounted behind a gate screen hears AfterGate; mounted while ready it does not', () => {
    function Slot() {
      return <p data-after-gate={String(useContext(AfterGate))} />;
    }
    const slot = () => container.querySelector('[data-after-gate]')?.getAttribute('data-after-gate');
    act(() => root.render(<Gate><Slot /></Gate>));
    expect(slot()).toBeUndefined();
    act(() => appStore.getState().setSession({ status: 'ready' }));
    expect(slot()).toBe('true');
    // The root boundary's Reset demo data mounts the gate again while the session is still ready.
    act(() => root.render(<></>));
    act(() => root.render(<Gate><Slot /></Gate>));
    expect(slot()).toBe('false');
  });

  test('a status change from ready to no-access removes every figure from the page', () => {
    show('ready');
    expect(document.body.textContent).toContain('Rs\u00a0');
    act(() => appStore.getState().setSession({ status: 'no-access' }));
    expect(document.body.textContent).not.toMatch(/Rs|\d/);
    expect(document.body.textContent).not.toContain(appStore.getState().data.goals[0]!.name);
    expect(container.textContent).toContain('This Google account has no access to a fund.');
  });

  test('a member with Backups off is offered Sign out only on invalid data', () => {
    act(() => appStore.getState().setSession({ role: 'member', switches: DEFAULT_SWITCHES }));
    show('invalid');
    expect(buttons()).toEqual(['Sign out']);
  });

  test('Restore backup reads the file and sends it to the session', async () => {
    show('invalid');
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    const file = new File([serializeBackup(local)], 'fluff-fund-backup.json', { type: 'application/json' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(repairWithBackup).toHaveBeenCalledWith(local);
  });

  test('a file that is not a backup changes nothing and says so', async () => {
    show('invalid');
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, 'files', { value: [new File(['{}'], 'x.json')], configurable: true });
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(repairWithBackup).not.toHaveBeenCalled();
    expect(container.querySelector('[role="alert"]')?.textContent).toBe('That file is not a Fluff Fund backup. Nothing changed.');
  });

  describe('a sign-in that does not finish', () => {
    const failWith = (code: string) => vi.mocked(popupSignIn).mockRejectedValueOnce(Object.assign(new Error(code), { code }));
    const alert = () => container.querySelector('[role="alert"]');
    /** Presses Sign in with Google and lets the session's import and the popup settle. */
    const signIn = () =>
      act(async () => {
        button('Sign in with Google')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

    test('a blocked popup says to allow pop-ups in a 13 px alert under the button, and the next press clears it', async () => {
      show('signed-out');
      failWith('auth/popup-blocked');
      await signIn();
      expect(alert()?.tagName).toBe('P');
      expect(alert()?.textContent).toBe('Sign-in did not finish. Allow pop-ups for this site, then try again.');
      expect(alert()?.className).toContain('text-[13px]');
      expect(alert()?.querySelector('svg.lucide-circle-alert')?.getAttribute('stroke-width')).toBe('1.5');
      expect(button('Sign in with Google')!.compareDocumentPosition(alert()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      vi.mocked(popupSignIn).mockReturnValueOnce(new Promise(() => {}));
      await signIn();
      expect(alert()).toBeNull();
    });

    test('a network failure says to check the connection', async () => {
      show('signed-out');
      failWith('auth/network-request-failed');
      await signIn();
      expect(alert()?.textContent).toBe('Sign-in did not finish. Check your connection and try again.');
    });

    test('closing the popup, or a second popup replacing it, says nothing', async () => {
      show('signed-out');
      for (const code of ['auth/popup-closed-by-user', 'auth/cancelled-popup-request']) {
        failWith(code);
        await signIn();
        expect(alert(), code).toBeNull();
      }
      expect(popupSignIn).toHaveBeenCalledTimes(2);
    });
  });

  test('the gate starts the session once and stops it when it unmounts', () => {
    show('starting');
    expect(startSession).toHaveBeenCalledTimes(1);
    act(() => root.unmount());
    expect(fake.stopped).toBe(1);
    root = createRoot(container);
  });
});
