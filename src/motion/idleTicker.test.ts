// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { idleTicker, type FrameTicker } from './idleTicker';

function fakeTicker() {
  const callbacks: Array<() => void> = [];
  const ticker: FrameTicker = {
    add: (cb) => void callbacks.push(cb),
    remove: (cb) => {
      const i = callbacks.indexOf(cb);
      if (i >= 0) callbacks.splice(i, 1);
    },
  };
  const frame = () => [...callbacks].forEach((cb) => cb());
  return { ticker, callbacks, frame };
}

describe('idleTicker', () => {
  it('init runs render each frame until the page is still for stillFrames', () => {
    const { ticker, callbacks, frame } = fakeTicker();
    const render = vi.fn();
    idleTicker(ticker, () => true, () => {}, 3).init(render);
    for (let i = 0; i < 5; i++) frame();
    expect(render).toHaveBeenCalledTimes(3);
    expect(callbacks).toHaveLength(0);
  });

  it('a moving frame restarts the still count', () => {
    const { ticker, callbacks, frame } = fakeTicker();
    const still = [true, true, false, true, true, true];
    let n = 0;
    idleTicker(ticker, () => still[n++] ?? true, () => {}, 3).init(() => {});
    for (let i = 0; i < 5; i++) frame();
    expect(callbacks).toHaveLength(1);
    frame();
    expect(callbacks).toHaveLength(0);
  });

  it('wake after a sleep runs render again and calls onWake once', () => {
    const { ticker, callbacks, frame } = fakeTicker();
    const onWake = vi.fn();
    const idle = idleTicker(ticker, () => true, onWake, 2);
    idle.init(() => {});
    frame();
    frame();
    expect(callbacks).toHaveLength(0);
    idle.wake();
    idle.wake();
    expect(callbacks).toHaveLength(1);
    expect(onWake).toHaveBeenCalledTimes(2);
  });

  it('wake while running adds nothing and restarts the still count', () => {
    const { ticker, callbacks, frame } = fakeTicker();
    const onWake = vi.fn();
    const idle = idleTicker(ticker, () => true, onWake, 3);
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
    const { ticker, callbacks, frame } = fakeTicker();
    const render = vi.fn();
    const idle = idleTicker(ticker, () => true, () => {}, 3);
    idle.init(render);
    frame();
    idle.destroy(render);
    expect(callbacks).toHaveLength(0);
  });

  it('wake after destroy does nothing', () => {
    const { ticker, callbacks, frame } = fakeTicker();
    const render = vi.fn();
    const idle = idleTicker(ticker, () => true, () => {}, 3);
    idle.init(render);
    frame();
    idle.destroy(render);
    idle.wake();
    frame();
    expect(callbacks).toHaveLength(0);
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('init after destroy runs render again', () => {
    const { ticker, frame } = fakeTicker();
    const render = vi.fn();
    const idle = idleTicker(ticker, () => true, () => {}, 1);
    idle.init(render);
    frame();
    idle.destroy(render);
    render.mockClear();
    idle.init(render);
    frame();
    expect(render).toHaveBeenCalledTimes(1);
  });
});
