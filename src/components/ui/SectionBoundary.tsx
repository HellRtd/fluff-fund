import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useApp } from '../../state/store';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent';

interface SectionBoundaryProps {
  name: string;
  children: ReactNode;
}

interface BoundaryProps extends SectionBoundaryProps {
  /** The stored data. A failed section tries again when it changes, so Undo of the change that broke it brings it back. */
  resetKey: unknown;
}

interface BoundaryState {
  failed: boolean;
  key: unknown;
}

/** Catches a render error inside one section, so the rest of the page keeps working (architecture P8). */
export function SectionBoundary(props: SectionBoundaryProps) {
  return <Boundary {...props} resetKey={useApp((s) => s.data)} />;
}

class Boundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { failed: false, key: this.props.resetKey };

  // A new key clears the failure before the render; a throw on the same key keeps it, so a broken section draws once per change.
  static getDerivedStateFromProps(props: BoundaryProps, state: BoundaryState): Partial<BoundaryState> | null {
    return props.resetKey === state.key ? null : { failed: false, key: props.resetKey };
  }

  static getDerivedStateFromError(): Partial<BoundaryState> {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`Fluff Fund: ${this.props.name} could not be drawn.`, error, info.componentStack ?? '');
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div
        role="alert"
        className="flex min-h-[160px] flex-col items-start justify-center gap-3 rounded-[24px] border border-fg/8 bg-surface p-6"
      >
        <p className="m-0 text-sm text-ink">This section could not be drawn.</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className={`h-11 rounded-full border border-control px-4 text-sm text-ink hover:bg-fg/6 ${FOCUS}`}
        >
          Reload
        </button>
      </div>
    );
  }
}
