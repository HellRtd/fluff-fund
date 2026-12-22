import { CircleAlert, LogIn } from 'lucide-react';
import { formatMoney } from '../../lib/money';
import type { AppState } from '../../lib/types';
import type { Choice, FundSummary } from '../../state/session';
import type { SessionStatus } from '../../state/store';
import { BackupPicker } from '../BackupPicker';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent';
const SENTENCE = 'm-0 max-w-[40ch] text-[16px] leading-[1.5] text-balance text-muted';
const FILLED = `h-11 rounded-full bg-accent-fill px-[18px] text-sm font-semibold whitespace-nowrap text-on-accent ${FOCUS}`;
const OUTLINE = `h-11 rounded-full border border-control px-5 text-sm whitespace-nowrap text-ink transition-colors hover:bg-fg/6 ${FOCUS}`;
/** The one glowing button: the accent fill lit from below, brighter under the pointer. */
const GLOW =
  'shadow-[0_8px_28px_color-mix(in_srgb,var(--accent-fill)_50%,transparent),0_0_12px_color-mix(in_srgb,var(--accent-fill)_18%,transparent)] hover:shadow-[0_10px_40px_color-mix(in_srgb,var(--accent-fill)_68%,transparent),0_0_18px_color-mix(in_srgb,var(--accent-fill)_28%,transparent)] transition-shadow duration-400 ease-[var(--ease-out-expo)] motion-reduce:transition-none';

const summaryLine = ({ goals, savedCents }: FundSummary): string =>
  `${goals} ${goals === 1 ? 'goal' : 'goals'}, ${formatMoney(savedCents)} saved`;

export interface GateScreenProps {
  status: Exclude<SessionStatus, 'ready'>;
  /** Both copies' figures while the status is 'choose'. */
  choice: Choice | null;
  /** True when the signed-in person may restore a backup. */
  canRestore: boolean;
  /** The sentence for a sign-in that did not finish, shown under the button while signed out. */
  signInError: string | null;
  onSignIn(): void;
  onSignOut(): void;
  onChoose(which: 'server' | 'local'): void;
  onRestore(state: AppState): void;
}

function ChoiceButton({ label, summary, onClick }: { label: string; summary: FundSummary; onClick(): void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-h-[104px] flex-col items-start gap-2 rounded-[20px] border border-control bg-surface p-6 text-left text-ink transition-colors hover:border-accent ${FOCUS}`}
    >
      <span className="text-[16px] font-semibold">{label}</span>
      <span className="font-mono text-[13px] text-muted tnum">{summaryLine(summary)}</span>
    </button>
  );
}

function Body({ status, choice, canRestore, signInError, onSignIn, onSignOut, onChoose, onRestore }: GateScreenProps) {
  switch (status) {
    case 'starting':
      return (
        <p role="status" aria-live="polite" className={SENTENCE}>
          Opening your fund.
        </p>
      );
    case 'signed-out':
      return (
        <>
          <p className={SENTENCE}>Sign in to see the same fund on every device.</p>
          <button
            type="button"
            onClick={onSignIn}
            className={`mt-8 inline-flex h-[52px] items-center gap-2.5 rounded-full bg-accent-fill px-7 text-[16px] font-semibold whitespace-nowrap text-on-accent ${GLOW} ${FOCUS}`}
          >
            Sign in with Google
            <LogIn size={18} strokeWidth={1.5} aria-hidden="true" />
          </button>
          {signInError && (
            <p role="alert" className="m-0 mt-4 flex items-center gap-2 text-[13px] leading-[1.5] text-ink">
              <CircleAlert size={16} strokeWidth={1.5} aria-hidden="true" className="flex-none" />
              {signInError}
            </p>
          )}
        </>
      );
    case 'no-access':
      return (
        <>
          <p className={SENTENCE}>This Google account has no access to a fund. Ask the owner to invite you.</p>
          <button type="button" onClick={onSignOut} className={`mt-7 ${OUTLINE}`}>
            Sign out
          </button>
        </>
      );
    case 'not-set-up':
      return (
        <p className={SENTENCE}>
          Fluff Fund is not connected to Firebase yet. The owner adds the project settings to{' '}
          <code className="font-mono text-[15px] text-ink">src/firebase/config.ts</code>.
        </p>
      );
    case 'invalid':
      return (
        <>
          <p className={SENTENCE}>The fund&apos;s data could not be read. Restore a backup to repair it.</p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            {canRestore && <BackupPicker onRestore={onRestore} className={FILLED} />}
            <button type="button" onClick={onSignOut} className={OUTLINE}>
              Sign out
            </button>
          </div>
        </>
      );
    case 'failed':
      return (
        <>
          <p className={SENTENCE}>The fund could not be loaded. Check your connection and reload.</p>
          <button type="button" onClick={() => window.location.reload()} className={`mt-7 ${FILLED}`}>
            Reload
          </button>
        </>
      );
    case 'choose':
      return (
        <>
          <p className={SENTENCE}>This browser holds its own copy. Which one should the fund keep?</p>
          {choice && (
            <div className="mt-8 grid w-full grid-cols-1 gap-4 sm:grid-cols-2">
              <ChoiceButton label="Keep the shared fund" summary={choice.server} onClick={() => onChoose('server')} />
              <ChoiceButton label="Use this browser's copy" summary={choice.local} onClick={() => onChoose('local')} />
            </div>
          )}
        </>
      );
  }
}

/**
 * The intro's curtain held open: the canvas, the wordmark at the intro's size and place, then one
 * sentence for the status and its controls. The space above the wordmark and the block below it
 * share the height equally, so the wordmark sits where the intro's does. Only content taller than
 * that share lifts it, and the page scrolls before anything overlaps. The share's boxes carry no
 * padding, since padding would count on top of the zero basis.
 */
export function GateScreen(props: GateScreenProps) {
  return (
    <main className="flex min-h-dvh flex-col items-center bg-canvas px-5 text-center">
      <div aria-hidden="true" className="grow basis-0" />
      <div className="flex flex-none flex-col">
        <h1 className="m-0 font-serif text-[64px] leading-[1.2] font-normal tracking-[-0.01em] text-ink italic">Fluff Fund</h1>
        <span aria-hidden="true" className="mt-2 block h-px bg-accent" />
      </div>
      <div className="w-full max-w-[640px] grow basis-0">
        <div className="flex flex-col items-center pt-4 pb-16">
          <Body {...props} />
        </div>
      </div>
    </main>
  );
}
