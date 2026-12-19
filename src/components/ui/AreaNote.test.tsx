// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { DEFAULT_SWITCHES } from '../../lib/access';
import { appStore } from '../../state/store';
import { QuickFundRow } from '../goals/QuickFundButton';
import { VaultBox } from '../vaults/VaultBox';
import { AreaNote } from './AreaNote';
import { OfflineBar } from './OfflineBar';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
const { data } = appStore.getState();
const vault = data.vaults.find((v) => !v.sealed)!;
const goalId = data.goals[0]!.id;

const asMember = (patch: Partial<ReturnType<typeof appStore.getState>['session']> = {}) =>
  act(() => appStore.getState().setSession({ role: 'member', switches: DEFAULT_SWITCHES, online: true, ...patch }));

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root.render(
      <>
        <OfflineBar />
        <AreaNote area="vaults" />
        <QuickFundRow goalId={goalId} />
        <VaultBox vault={vault} totalCents={vault.freeCashCents} goals={[]} />
      </>,
    ),
  );
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  act(() => appStore.getState().setSession({ role: 'owner', switches: DEFAULT_SWITCHES, online: true }));
});

const seal = () => [...container.querySelectorAll('button')].find((b) => b.textContent?.startsWith('Seal vault'))!;
const quickFund = () => container.querySelector<HTMLButtonElement>('button[aria-describedby], span.relative button')!;

test('a member with Vaults off sees the note and a disabled seal button', () => {
  asMember();
  expect(container.textContent).toContain('The owner has turned off vault changes.');
  expect(seal().disabled).toBe(true);
});

test('a member with Deposits on keeps quick-fund enabled and sees no deposit note', () => {
  asMember();
  expect(quickFund().getAttribute('aria-disabled')).toBeNull();
});

test('the owner sees no note and an enabled seal button', () => {
  expect(container.textContent).not.toContain('The owner has turned off');
  expect(seal().disabled).toBe(false);
});

test('offline shows the bar without a live region, and disables quick-fund', () => {
  asMember({ online: false });
  const bar = container.querySelector('p')!;
  expect(bar.textContent).toBe('Offline. Changes are paused until you reconnect.');
  expect(bar.getAttribute('role')).toBeNull();
  expect(bar.getAttribute('aria-live')).toBeNull();
  expect(quickFund().getAttribute('aria-disabled')).toBe('true');
  expect(appStore.getState().ui.announcement).toBe('Offline. Changes are paused until you reconnect.');
});

test('going offline announces once', () => {
  const before = appStore.getState().ui.announcementId;
  asMember({ online: false });
  expect(appStore.getState().ui.announcementId).toBe(before + 1);
});
