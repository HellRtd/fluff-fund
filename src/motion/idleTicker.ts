/** Frames the page must be still before the render leaves the ticker: 0.5 s at 60 Hz, longer than Lenis's 250 ms resize debounce. */
export const STILL_FRAMES = 30;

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

/** Runs Locomotive's render on the ticker, and takes it off after stillFrames frames with no scroll motion. */
export function idleTicker(ticker: FrameTicker, isStill: () => boolean, onWake: () => void, stillFrames = STILL_FRAMES): IdleTicker {
  let render: (() => void) | null = null;
  let running = false;
  let still = 0;

  const step = () => {
    render?.();
    still = isStill() ? still + 1 : 0;
    if (still >= stillFrames) sleep();
  };

  function sleep() {
    if (!running) return;
    running = false;
    ticker.remove(step);
  }

  const wake = () => {
    if (!render) return;
    still = 0;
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
