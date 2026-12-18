// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, test, vi } from 'vitest';
import { Root } from './Root';
import { appStore } from './state/store';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// App's own hooks (the opening timeline and the scroll moments) run before any boundary inside it.
vi.mock('./App', () => ({
  default: () => {
    throw new Error('a motion hook failed');
  },
}));
// The gate renders App once the session reports the fund ready; no Firebase here.
vi.mock('./state/session', () => ({
  startSession: () => () => {},
  signInWithGoogle: async () => {},
  signOut: async () => {},
  chooseCopy: async () => {},
  repairWithBackup: async () => {},
  useChoice: () => null,
}));

test('a throw in App itself shows the root fallback', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  appStore.getState().setSession({ status: 'ready' });
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(<Root />));
  expect(container.querySelector('h1')?.textContent).toBe('Fluff Fund could not be drawn.');
  act(() => root.unmount());
  container.remove();
});

test('the gate stands in front of App until the fund is ready', () => {
  appStore.getState().setSession({ status: 'signed-out' });
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(<Root />));
  expect(container.querySelector('h1')?.textContent).toBe('Fluff Fund');
  expect(container.textContent).toContain('Sign in with Google');
  act(() => root.unmount());
  container.remove();
});
