import { Component, useState, type ErrorInfo, type ReactNode } from 'react';
import { appStore } from '../../state/store';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent';

/** Two presses, like the footer's reset: the first arms it, blur or Esc disarms it. */
function ResetAfterFailure({ onReset }: { onReset: () => void }) {
  const [armed, setArmed] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        if (!armed) return setArmed(true);
        setArmed(false);
        appStore.getState().resetDemo();
        onReset();
      }}
      onBlur={() => setArmed(false)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setArmed(false);
      }}
      className={`h-11 rounded-full border px-5 text-sm ${FOCUS} ${armed ? 'border-accent text-accent' : 'border-control text-ink hover:bg-fg/6'}`}
    >
      {armed ? 'Click again to reset' : 'Reset demo data'}
    </button>
  );
}

/** The last net: if the whole tree fails to draw, offer a reload and a reset of the stored data (architecture P8). */
export class RootBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Fluff Fund could not be drawn.', error, info.componentStack ?? '');
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="mx-auto flex min-h-screen max-w-[560px] flex-col justify-center gap-4 px-5">
        <h1 className="m-0 font-serif text-[44px] leading-[1.05] font-normal tracking-[-0.02em]">
          Fluff Fund could not be drawn.
        </h1>
        <p className="m-0 text-sm leading-[1.6] text-muted">Your data is still saved in the owner's Firebase project.</p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className={`h-11 rounded-full bg-accent-fill px-[18px] text-sm font-semibold text-on-accent ${FOCUS}`}
          >
            Reload
          </button>
          <ResetAfterFailure onReset={() => this.setState({ failed: false })} />
        </div>
      </main>
    );
  }
}
