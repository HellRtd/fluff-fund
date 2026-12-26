// @vitest-environment happy-dom
import { MotionGlobalConfig } from 'framer-motion';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { DEFAULT_SWITCHES } from '../../lib/access';
import { createSeedState } from '../../lib/seed';
import { appStore } from '../../state/store';
import GoalDialogs from './GoalDialogs';
import { GoalGrid } from './GoalGrid';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
const s = () => appStore.getState();
const text = (el: Element | null | undefined) => el?.textContent?.replace(/\u00a0/g, ' ');
const button = (label: string) =>
  [...container.querySelectorAll<HTMLElement>('button')].filter((b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label).at(-1)!;
const click = (el: HTMLElement) => act(() => el.click());
const press = (key: string) =>
  act(() => {
    (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  });
const field = (label: string) =>
  document.getElementById([...container.querySelectorAll('label')].find((l) => l.textContent === label)!.htmlFor) as HTMLInputElement;
const type = (input: HTMLInputElement, value: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
const submit = () =>
  act(() => {
    container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
const confirm = () => container.querySelector('[role="alertdialog"]');
const panel = () => container.querySelector('[role="dialog"]');
const goal = (id: string) => s().data.goals.find((g) => g.id === id);
const MENU = 'More options for Leica Q3 Camera';
const choose = (item: string) => {
  act(() => button(MENU).focus());
  click(button(MENU));
  click(button(item));
};

beforeEach(() => {
  MotionGlobalConfig.skipAnimations = true;
  s().setSession({ status: 'ready', uid: 'owner', role: 'owner', online: true, switches: DEFAULT_SWITCHES });
  // Set directly: receive() holds a snapshot back while the last test's write is still on its way.
  const seed = createSeedState(new Date(2026, 11, 10, 12));
  appStore.setState({ data: seed, serverData: seed, toasts: [] });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root.render(
      <>
        <h2 id="targets-title" tabIndex={-1} />
        <section id="targets">
          <GoalGrid />
        </section>
        <GoalDialogs />
      </>,
    ),
  );
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  MotionGlobalConfig.skipAnimations = false;
});

describe('Delete goal', () => {
  test('opens a confirm that says where the money goes, with focus on Keep goal, and deletes nothing', () => {
    choose('Delete goal');
    expect(text(confirm()!.querySelector('h2'))).toBe('Delete Leica Q3 Camera?');
    expect(text(document.getElementById(confirm()!.getAttribute('aria-describedby')!))).toBe(
      'The Rs 1,985,000 saved goes back to Fixed Deposit Reserve.Its Rs 40,000 a month becomes unassigned.',
    );
    expect(document.activeElement).toBe(button('Keep goal'));
    expect(goal('leica')).toBeDefined();
  });

  test('Keep goal and Esc close it, keep the goal and refocus the menu button', async () => {
    for (const leave of [() => click(button('Keep goal')), () => press('Escape')]) {
      choose('Delete goal');
      leave();
      expect(s().ui.goalDialog).toBeNull();
      expect(document.activeElement).toBe(button(MENU));
      await act(() => new Promise((r) => setTimeout(r, 50)));
      expect(confirm()).toBeNull();
    }
    expect(goal('leica')).toBeDefined();
  });

  test('Delete goal deletes it, moves focus to the next card and leaves Undo', () => {
    choose('Delete goal');
    click(confirm()!.querySelectorAll('button')[1]!);
    expect(goal('leica')).toBeUndefined();
    expect(document.activeElement?.id).toBe('goal-tokyo-title');
    expect(s().toasts.at(-1)).toMatchObject({ text: 'Leica Q3 deleted.', undo: expect.anything() });
  });

  test('closes when the goal goes meanwhile, and its return does not reopen it', () => {
    choose('Delete goal');
    act(() => s().deleteGoal('leica'));
    expect(s().ui.goalDialog).toBeNull();
    act(() => s().undoToast(s().toasts.at(-1)!.id));
    expect(goal('leica')).toBeDefined();
    expect(s().ui.goalDialog).toBeNull();
  });

  test('is blocked, with the reason announced, once the connection drops', () => {
    choose('Delete goal');
    act(() => s().setSession({ online: false }));
    click(confirm()!.querySelectorAll('button')[1]!);
    expect(goal('leica')).toBeDefined();
    expect(s().ui.announcement).toBe('Offline. Changes are paused until you reconnect.');
  });
});

describe('Edit goal', () => {
  test('opens on the goal’s own values, with focus on Name', () => {
    choose('Edit goal');
    expect(text(panel()!.querySelector('h2'))).toBe('Edit goal');
    expect(document.activeElement).toBe(field('Name'));
    expect(field('Name').value).toBe('Leica Q3 Camera');
    expect(field('Target price').value).toBe('2,150,000');
    expect(field('Vault').value).toBe('fixed-deposit');
    expect(panel()!.querySelector<HTMLInputElement>('input[type="radio"]:checked')!.value).toBe('Equipment');
  });

  test('saves the changed fields, closes, refocuses the menu button and leaves Undo', () => {
    choose('Edit goal');
    type(field('Name'), 'Leica M11 Body');
    type(field('Target price'), '2,500,000');
    submit();
    expect(goal('leica')).toMatchObject({ name: 'Leica M11 Body', shortName: 'Leica M11', targetCents: 250_000_000, savedCents: 198_500_000 });
    expect(s().ui.goalDialog).toBeNull();
    expect(document.activeElement?.getAttribute('aria-label')).toBe('More options for Leica M11 Body');
    expect(s().toasts.at(-1)).toMatchObject({ text: 'Leica M11 updated.', undo: expect.anything() });
  });

  test('keeps a change the other person made to another field while it was open', () => {
    choose('Edit goal');
    act(() => {
      s().editGoal('leica', { category: 'Studio' });
    });
    type(field('Name'), 'Leica M11');
    submit();
    expect(goal('leica')).toMatchObject({ name: 'Leica M11', category: 'Studio' });
  });

  test('an invalid target shows its error, takes focus and saves nothing', () => {
    choose('Edit goal');
    type(field('Target price'), '1000');
    submit();
    expect(text(document.getElementById(`${field('Target price').id}-error`))).toBe('Enter Rs 1,985,000 or more. That much is already saved.');
    expect(document.activeElement).toBe(field('Target price'));
    expect(goal('leica')!.targetCents).toBe(215_000_000);
    expect(panel()).not.toBeNull();
  });

  test('saving with nothing changed closes without a toast', () => {
    choose('Edit goal');
    submit();
    expect(s().ui.goalDialog).toBeNull();
    expect(s().toasts).toHaveLength(0);
  });
});
