import { useState } from 'react';
import { announceBlocked, useCan } from '../hooks/useCan';
import { useApp } from '../state/store';
import { AreaNote } from './ui/AreaNote';
import { BLOCKED } from './ui/blocked';
import { BackupControls } from './BackupControls';
import { ThemeToggle } from './header/ThemeToggle';

/** Reset needs a second click. It stays armed until focus leaves or Esc, with no timer (WCAG 2.2.1). */
function ResetButton() {
  const [armed, setArmed] = useState(false);
  const resetDemo = useApp((s) => s.resetDemo);
  const announce = useApp((s) => s.announce);
  const can = useCan('backups');

  return (
    <button
      type="button"
      aria-disabled={!can || undefined}
      onClick={() => {
        if (!can) return announceBlocked('backups');
        if (!armed) return setArmed(true);
        setArmed(false);
        resetDemo();
        announce('Demo data reset');
      }}
      onBlur={() => setArmed(false)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setArmed(false);
      }}
      className={`h-11 rounded-full border px-5 text-[13px] whitespace-nowrap transition-colors ${BLOCKED} aria-disabled:hover:text-muted focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent ${
        armed ? 'border-accent text-accent' : 'border-fg/12 text-muted hover:text-ink'
      }`}
    >
      {armed ? 'Click again to reset for both of you' : 'Reset demo data'}
    </button>
  );
}

const LINE = 'A private reserve for things worth waiting for.';

export function Footer() {
  return (
    <footer className="mt-[120px] flex flex-wrap items-end justify-between gap-8 border-t border-fg/8 pt-10 pb-28 lg:pb-14">
      <div>
        {/* The scroll moment splits the hidden copy into words; the sr-only copy is what is read. */}
        <p className="m-0 max-w-[620px] font-serif text-balance text-[36px] leading-[1.05] tracking-[-0.01em] md:text-[44px]">
          <span className="sr-only">{LINE}</span>
          <span data-anim="footer-line" aria-hidden="true">
            {LINE}
          </span>
        </p>
        <p className="m-0 mt-3.5 text-[13px] text-muted">Saved in the owner's Firebase project.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <AreaNote area="backups" className="basis-full" />
        <BackupControls />
        <ThemeToggle />
        <ResetButton />
      </div>
    </footer>
  );
}
