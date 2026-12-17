// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { gsap } from './gsap';
import { STILL_MS } from './idleTicker';
import { SmoothScrollProvider, useSmoothScroll, type SmoothScroll } from './SmoothScroll';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

interface FakeLenis {
  time: number;
  isScrolling: false | 'smooth' | 'native';
  on(event: string, cb: () => void): void;
}
interface LocoOptions {
  initCustomTicker(render: () => void): void;
  destroyCustomTicker(render: () => void): void;
}

const made = vi.hoisted(() => ({ options: null as unknown, lenis: null as unknown, scrollTo: null as unknown }));

vi.mock('locomotive-scroll/dist/locomotive-scroll.css', () => ({}));
vi.mock('locomotive-scroll', () => ({
  default: class {
    lenisInstance: FakeLenis;
    constructor(options: LocoOptions) {
      const handlers = new Map<string, Array<() => void>>();
      this.lenisInstance = {
        time: 0,
        isScrolling: false,
        on: (event, cb) => void handlers.set(event, [...(handlers.get(event) ?? []), cb]),
      };
      (this.lenisInstance as FakeLenis & { emit(e: string): void }).emit = (e) => handlers.get(e)?.forEach((cb) => cb());
      made.options = options;
      made.lenis = this.lenisInstance;
      made.scrollTo = vi.fn();
    }
    scrollTo = (...args: unknown[]) => (made.scrollTo as (...a: unknown[]) => void)(...args);
    destroy() {}
    stop() {}
    start() {}
  },
}));

type Emitting = FakeLenis & { emit(e: string): void };
const lenis = () => made.lenis as Emitting;
const options = () => made.options as LocoOptions;

let steps: Array<() => void>;
let clock: number;
let rafs: Array<() => void>;
let resizeCallback: (() => void) | null;
let root: Root;
let container: HTMLElement;
let api: SmoothScroll;
let unmounted: boolean;

function Grab() {
  api = useSmoothScroll();
  return null;
}

/** Runs the frames the provider waits for before it builds Locomotive. */
function flushFrames() {
  act(() => {
    while (rafs.length) rafs.splice(0).forEach((cb) => cb());
  });
}

/** Starts the ticker with a render, then runs steps with a still page until it sleeps. */
function startAndSleep() {
  const render = vi.fn();
  options().initCustomTicker(render);
  expect(steps).toHaveLength(1);
  for (const ms of [0, STILL_MS + 100]) {
    clock += ms;
    [...steps].forEach((s) => s());
  }
  expect(steps).toHaveLength(0);
  return render;
}

beforeEach(() => {
  unmounted = false;
  steps = [];
  clock = 1000;
  rafs = [];
  resizeCallback = null;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  vi.spyOn(gsap.ticker, 'add').mockImplementation(((cb: () => void) => void steps.push(cb)) as unknown as typeof gsap.ticker.add);
  vi.spyOn(gsap.ticker, 'remove').mockImplementation(((cb: () => void) => {
    const i = steps.indexOf(cb);
    if (i >= 0) steps.splice(i, 1);
  }) as unknown as typeof gsap.ticker.remove);
  vi.stubGlobal('requestAnimationFrame', (cb: () => void) => rafs.push(cb));
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: () => void) {
        resizeCallback = cb;
      }
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: true,
    media: query,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  }));
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root.render(
      <SmoothScrollProvider>
        <Grab />
      </SmoothScrollProvider>,
    ),
  );
  flushFrames();
});

afterEach(() => {
  if (!unmounted) act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('a wake after a sleep resets the Lenis clock', () => {
  startAndSleep();
  lenis().time = 5000;
  lenis().emit('virtual-scroll');
  expect(lenis().time).toBe(0);
  expect(steps).toHaveLength(1);
});

test("a 'virtual-scroll' after a sleep puts the step back on the ticker", () => {
  startAndSleep();
  lenis().emit('virtual-scroll');
  expect(steps).toHaveLength(1);
});

test("a 'scroll' after a sleep puts the step back on the ticker", () => {
  startAndSleep();
  lenis().emit('scroll');
  expect(steps).toHaveLength(1);
});

test('a window resize after a sleep puts the step back on the ticker', () => {
  startAndSleep();
  window.dispatchEvent(new Event('resize'));
  expect(steps).toHaveLength(1);
});

test('a page size change after a sleep puts the step back on the ticker', () => {
  startAndSleep();
  expect(resizeCallback).not.toBeNull();
  resizeCallback?.();
  expect(steps).toHaveLength(1);
});

test('scrollTo after a sleep puts the step back on the ticker before Lenis starts the scroll', () => {
  startAndSleep();
  lenis().time = 5000;
  api.scrollTo(400);
  expect(steps).toHaveLength(1);
  expect(made.scrollTo).toHaveBeenCalledTimes(1);
  expect(lenis().time).toBe(0);
});

test('unmount removes the resize wake', () => {
  startAndSleep();
  act(() => root.unmount());
  unmounted = true;
  window.dispatchEvent(new Event('resize'));
  expect(steps).toHaveLength(0);
});
