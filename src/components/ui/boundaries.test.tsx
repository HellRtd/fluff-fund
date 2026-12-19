// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { appStore, useApp } from '../../state/store';
import { RootBoundary } from './RootBoundary';
import { SectionBoundary } from './SectionBoundary';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const Boom = (): never => {
  throw new Error('boom');
};

let container: HTMLDivElement;
let root: Root;
let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

const click = (el: Element | null | undefined) =>
  act(() => {
    (el as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
const button = (label: string) => [...container.querySelectorAll('button')].find((b) => b.textContent === label);

test('shows the fallback for the failing section only', () => {
  act(() =>
    root.render(
      <>
        <SectionBoundary name="Purchase targets">
          <Boom />
        </SectionBoundary>
        <SectionBoundary name="Vaults">
          <button type="button">Still here</button>
        </SectionBoundary>
      </>,
    ),
  );
  expect(container.querySelectorAll('[role="alert"]')).toHaveLength(1);
  expect(container.textContent).toContain('This section could not be drawn.');
  expect(button('Still here')).toBeDefined();
});

test('keeps a sibling section interactive', () => {
  const spy = vi.fn();
  act(() =>
    root.render(
      <>
        <SectionBoundary name="Purchase targets">
          <Boom />
        </SectionBoundary>
        <SectionBoundary name="Vaults">
          <button type="button" onClick={spy}>
            Still here
          </button>
        </SectionBoundary>
      </>,
    ),
  );
  click(button('Still here'));
  expect(spy).toHaveBeenCalledTimes(1);
});

test('logs the section name', () => {
  act(() =>
    root.render(
      <SectionBoundary name="Purchase targets">
        <Boom />
      </SectionBoundary>,
    ),
  );
  expect(errorSpy).toHaveBeenCalledWith(
    'Fluff Fund: Purchase targets could not be drawn.',
    expect.any(Error),
    expect.any(String),
  );
});

test('root fallback resets demo data on the second press', () => {
  const reset = vi.spyOn(appStore.getState(), 'resetDemo').mockImplementation(() => {});
  act(() =>
    root.render(
      <RootBoundary>
        <Boom />
      </RootBoundary>,
    ),
  );
  expect(container.querySelector('h1')?.textContent).toBe('Fluff Fund could not be drawn.');
  expect(container.textContent).toContain("Your data is still saved in the owner's Firebase project.");
  click(button('Reset demo data'));
  expect(button('Click again to reset')).toBeDefined();
  expect(reset).not.toHaveBeenCalled();
  click(button('Click again to reset'));
  expect(reset).toHaveBeenCalledTimes(1);
});

test('a failed section draws again after Undo of the change that broke it', () => {
  const before = appStore.getState().data;
  const Flaky = () => {
    if (useApp((s) => s.data) !== before) throw new Error('boom');
    return <p>Drawn</p>;
  };
  act(() =>
    root.render(
      <SectionBoundary name="Purchase targets">
        <Flaky />
      </SectionBoundary>,
    ),
  );
  act(() => {
    appStore.getState().quickFund('leica', 5000000);
  });
  expect(container.textContent).toContain('This section could not be drawn.');
  act(() => appStore.getState().undoToast(appStore.getState().toasts.at(-1)!.id));
  expect(container.textContent).toBe('Drawn');
});
