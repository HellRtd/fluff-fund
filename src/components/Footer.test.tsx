// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { DEFAULT_SWITCHES } from '../lib/access';
import { appStore } from '../state/store';
import { Footer } from './Footer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(<Footer />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  act(() => appStore.getState().setSession({ role: 'owner', switches: DEFAULT_SWITCHES, online: true }));
});

const button = (label: string) => [...container.querySelectorAll('button')].find((b) => b.textContent === label)!;

test('a member without Backups sees the note, and Reset and Restore are disabled', () => {
  act(() => appStore.getState().setSession({ role: 'member', switches: DEFAULT_SWITCHES, online: true }));
  expect(container.textContent).toContain('The owner has turned off backup restores.');
  expect(button('Reset demo data').disabled).toBe(true);
  expect(button('Restore backup').disabled).toBe(true);
  expect(button('Download backup').disabled).toBe(false);
});

test('the owner arms Reset with the two-person label and sees no note', () => {
  expect(container.textContent).not.toContain('The owner has turned off');
  expect(button('Restore backup').disabled).toBe(false);
  act(() => button('Reset demo data').dispatchEvent(new MouseEvent('click', { bubbles: true })));
  expect(button('Click again to reset for both of you')).toBeDefined();
});
