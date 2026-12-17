// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { idleTicker, type FrameTicker } from './idleTicker';

function fakeTicker() {
  const callbacks: Array<() => void> = [];
  let time = 0;
  const ticker: FrameTicker = {
    add: (cb) => void callbacks.push(cb),
    remove: (cb) => {
      const i = callbacks.indexOf(cb);
      if (i >= 0) callbacks.splice(i, 1);
    },
  };
  /** Advances the clock by ms, then calls each callback once. */
  const frame = (ms = 100) => {
    time += ms;
    [...callbacks].forEach((cb) => cb());
  };
  return { ticker, callbacks, frame, now: () => time };
}

describe('idleTicker', () => {
  it('init runs render each frame until the page is still for stillMs', () => {
    const { ticker, callbacks, frame, now } = fakeTicker();
    const render = vi.fn();
    idleTicker(ticker, () => true, () => {}, 300, now).init(render);
    for (let i = 0; i < 6; i++) frame();
    // Frame 1 starts the still run at 100 ms, frame 4 reaches 300 ms later.
    expect(render).toHaveBeenCalledTimes(4);
    expect(callbacks).toHaveLength(0);
  });

  it('a moving frame restarts the still count', () => {
    const { ticker, callbacks, frame, now } = fakeTicker();
    const still = [true, true, true, false, true, true, true, true];
    let n = 0;
    idleTicker(ticker, () => still[n++] ?? true, () => {}, 300, now).init(() => {});
    // Frames 1 to 3 are still for 200 ms, frame 4 moves, frames 5 to 8 are still again.
    for (let i = 0; i < 7; i++) frame();
    expect(callbacks).toHaveLength(1);
    frame();
    expect(callbacks).toHaveLength(0);
  });

  it('wake after a sleep runs render again and calls onWake once', () => {
    const { ticker, callbacks, frame, now } = fakeTicker();
    const onWake = vi.fn();
    const render = vi.fn();
    const idle = idleTicker(ticker, () => true, onWake, 100, now);
    idle.init(render);
    frame();
    frame();
    expect(callbacks).toHaveLength(0);
    const before = render.mock.calls.length;
    idle.wake();
    idle.wake();
    expect(callbacks).toHaveLength(1);
    frame(10);
    expect(render).toHaveBeenCalledTimes(before + 1);
    expect(onWake).toHaveBeenCalledTimes(2);
  });

  it('wake while running adds nothing and restarts the still count', () => {
    const { ticker, callbacks, frame, now } = fakeTicker();
    const onWake = vi.fn();
    const idle = idleTicker(ticker, () => true, onWake, 300, now);
    idle.init(() => {});
    frame();
    frame();
    idle.wake();
    frame();
    frame();
    expect(callbacks).toHaveLength(1);
    expect(onWake).toHaveBeenCalledTimes(1);
  });

  it('destroy takes the step off the ticker', () => {
    const { ticker, callbacks, frame, now } = fakeTicker();
    const render = vi.fn();
    const idle = idleTicker(ticker, () => true, () => {}, 300, now);
    idle.init(render);
    frame();
    idle.destroy(render);
    expect(callbacks).toHaveLength(0);
  });

  it('wake after destroy does nothing', () => {
    const { ticker, callbacks, frame, now } = fakeTicker();
    const render = vi.fn();
    const idle = idleTicker(ticker, () => true, () => {}, 300, now);
    idle.init(render);
    frame();
    idle.destroy(render);
    idle.wake();
    frame();
    expect(callbacks).toHaveLength(0);
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('init after destroy runs render again', () => {
    const { ticker, frame, now } = fakeTicker();
    const render = vi.fn();
    const idle = idleTicker(ticker, () => true, () => {}, 0, now);
    idle.init(render);
    frame();
    idle.destroy(render);
    render.mockClear();
    idle.init(render);
    frame();
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('a fast frame rate still waits stillMs', () => {
    const { ticker, callbacks, frame, now } = fakeTicker();
    idleTicker(ticker, () => true, () => {}, 500, now).init(() => {});
    // The first still frame is at 7 ms. 400 ms after it is not enough.
    frame(7);
    for (let t = 7; t < 400; t += 7) frame(7);
    expect(callbacks).toHaveLength(1);
    for (let t = 0; t < 120; t += 7) frame(7);
    expect(callbacks).toHaveLength(0);
  });
});
