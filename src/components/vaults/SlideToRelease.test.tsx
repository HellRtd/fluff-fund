// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { SlideToRelease } from './SlideToRelease';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let done: ReturnType<typeof vi.fn<() => void>>;

beforeEach(() => {
  // A 240 px track: the knob travels 240 - 44 - 2 * 4 = 188 px.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 240, height: 52, x: 0, y: 0, top: 0, left: 0, right: 240, bottom: 52, toJSON: () => ({}) } as DOMRect);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  done = vi.fn<() => void>();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

const draw = (releaseCents = 40_000_000) =>
  act(() => root.render(<SlideToRelease name="Treasury Bill Ladder" releaseCents={releaseCents} stamp={false} onComplete={done} />));
const control = () => container.querySelector<HTMLButtonElement>('button[data-release]')!;
const knob = () => container.querySelector<HTMLElement>('[data-knob]')!;
const pointer = (el: Element, type: string, clientX: number) =>
  act(() => {
    el.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX, pointerId: 1, pointerType: 'mouse', button: 0 }));
  });
const click = (el: Element) =>
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
  });
const confirmGroup = () => container.querySelector('[role="group"][aria-label="Break the seal on Treasury Bill Ladder?"]');

test('names the money the slide releases', () => {
  draw();
  expect(control().textContent).toBe('Slide to release Rs 400,000 from Treasury Bill Ladder');
});

test('says break seal when the vault holds no free cash', () => {
  draw(0);
  expect(control().textContent).toBe('Slide to break seal on Treasury Bill Ladder');
});

test('a drag past 85% of the track breaks the seal', () => {
  draw();
  pointer(knob(), 'pointerdown', 10);
  pointer(control(), 'pointermove', 100);
  pointer(control(), 'pointermove', 175);
  pointer(control(), 'pointerup', 175);
  click(control());
  expect(done).toHaveBeenCalledTimes(1);
  expect(confirmGroup()).toBeNull();
});

test('a short drag springs back and changes nothing', () => {
  draw();
  pointer(knob(), 'pointerdown', 10);
  pointer(control(), 'pointermove', 60);
  pointer(control(), 'pointerup', 60);
  click(control());
  expect(done).not.toHaveBeenCalled();
  expect(confirmGroup()).toBeNull();
});

test('a tap opens the confirm, so no drag is ever required', () => {
  draw();
  pointer(knob(), 'pointerdown', 10);
  pointer(control(), 'pointerup', 11);
  click(control());
  expect(confirmGroup()).not.toBeNull();
  expect(document.activeElement?.textContent).toBe('Break seal');
  expect(done).not.toHaveBeenCalled();
});

test('Break seal in the confirm breaks the seal', () => {
  draw();
  click(control());
  click([...container.querySelectorAll('button')].find((b) => b.textContent === 'Break seal')!);
  expect(done).toHaveBeenCalledTimes(1);
});

test('Escape closes the confirm and returns focus to the slide control', () => {
  draw();
  click(control());
  act(() => {
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
  expect(confirmGroup()).toBeNull();
  expect(document.activeElement).toBe(control());
});

test('a short touch slide sends no click, and the next tap or Enter still opens the confirm', () => {
  draw();
  const touch = (el: Element, type: string, clientX: number) =>
    act(() => {
      el.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX, pointerId: 2, pointerType: 'touch' }));
    });
  touch(knob(), 'pointerdown', 10);
  touch(control(), 'pointermove', 60);
  touch(control(), 'pointerup', 60); // A touch drag fires no click.
  touch(knob(), 'pointerdown', 10);
  touch(control(), 'pointerup', 10);
  click(control());
  expect(confirmGroup()).not.toBeNull();
  act(() => (container.querySelector('button') as HTMLButtonElement).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  touch(knob(), 'pointerdown', 10);
  touch(control(), 'pointermove', 60);
  touch(control(), 'pointerup', 60);
  act(() => control().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
  click(control()); // Enter on a button fires click.
  expect(confirmGroup()).not.toBeNull();
  expect(done).not.toHaveBeenCalled();
});
