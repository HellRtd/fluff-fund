import { Component, type ErrorInfo, type ReactNode } from 'react';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent';

interface SectionBoundaryProps {
  name: string;
  children: ReactNode;
}

/** Catches a render error inside one section, so the rest of the page keeps working (architecture P8). */
export class SectionBoundary extends Component<SectionBoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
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
