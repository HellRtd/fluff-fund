/** Time the page must be still before the render leaves the ticker. It outlasts Lenis's 250 ms resize debounce at any frame rate. */
export const STILL_MS = 500;

/** The part of gsap.ticker the render runs on. */
export interface FrameTicker {
  add(callback: () => void): void;
  remove(callback: () => void): void;
}

export interface IdleTicker {
  /** Locomotive's initCustomTicker. */
  init(render: () => void): void;
  /** Locomotive's destroyCustomTicker. */
  destroy(render: () => void): void;
  /** Puts the render back on the ticker after a sleep. */
  wake(): void;
}

/** Runs Locomotive's render on the ticker, and takes it off after stillMs of frames with no scroll motion. */
export function idleTicker(
  ticker: FrameTicker,
  isStill: () => boolean,
  onWake: () => void,
  stillMs = STILL_MS,
  now: () => number = () => performance.now(),
): IdleTicker {
  let render: (() => void) | null = null;
  let running = false;
  // Time of the first still frame in the current run of still frames, or null.
  let stillSince: number | null = null;

  const step = () => {
    render?.();
    if (!isStill()) {
      stillSince = null;
      return;
    }
    const t = now();
    stillSince ??= t;
    if (t - stillSince >= stillMs) sleep();
  };

  function sleep() {
    if (!running) return;
    running = false;
    ticker.remove(step);
  }

  const wake = () => {
    if (!render) return;
    stillSince = null;
    if (running) return;
    running = true;
    onWake();
    ticker.add(step);
  };

  return {
    init(next) {
      render = next;
      wake();
    },
    destroy() {
      render = null;
      sleep();
    },
    wake,
  };
}
