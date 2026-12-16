// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { appStore } from '../../state/store';
import { LiveFigure } from './LiveFigure';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let visibility: DocumentVisibilityState = 'visible';

beforeEach(() => {
  vi.useFakeTimers();
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  act(() => appStore.getState().setLivePaused(false));
  visibility = 'visible';
  vi.useRealTimers();
});

const setVisibility = (state: DocumentVisibilityState) => {
  visibility = state;
  document.dispatchEvent(new Event('visibilitychange'));
};

test('writes once a second and stops while paused', () => {
  const read = vi.fn(() => 100);
  act(() => root.render(<LiveFigure read={read} decimals={6} />));
  expect(container.textContent).toBe('Rs 1.000000');
  act(() => vi.advanceTimersByTime(3000));
  expect(read).toHaveBeenCalledTimes(4);
  act(() => appStore.getState().setLivePaused(true));
  act(() => vi.advanceTimersByTime(3000));
  expect(read).toHaveBeenCalledTimes(4);
  expect(vi.getTimerCount()).toBe(0);
});

test('two figures share one interval', () => {
  act(() =>
    root.render(
      <>
        <LiveFigure read={() => 100} decimals={6} />
        <LiveFigure read={() => 200} decimals={2} sign hidden />
      </>,
    ),
  );
  expect(vi.getTimerCount()).toBe(1);
  expect(container.querySelectorAll('[aria-hidden="true"]')).toHaveLength(1);
});

test('stays stopped across visibility changes while paused', () => {
  act(() => appStore.getState().setLivePaused(true));
  const read = vi.fn(() => 100);
  act(() => root.render(<LiveFigure read={read} decimals={6} />));
  expect(read).toHaveBeenCalledTimes(1);
  act(() => setVisibility('hidden'));
  act(() => setVisibility('visible'));
  act(() => vi.advanceTimersByTime(3000));
  expect(read).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
});

test('a new read function writes at once without a second interval', () => {
  act(() => root.render(<LiveFigure read={() => 100} decimals={2} />));
  act(() => root.render(<LiveFigure read={() => 500} decimals={2} />));
  expect(container.textContent).toBe('Rs 5.00');
  expect(vi.getTimerCount()).toBe(1);
});
