import { useId } from 'react';
import { planTrigger } from '../../lib/rules';
import { announceBlocked, useCan } from '../../hooks/useCan';
import { formatMoney } from '../../lib/money';
import type { AppState, LedgerItem, SavingsRule } from '../../lib/types';
import { BLOCKED } from '../ui/blocked';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent';

interface SkipButtonProps {
  rule: SavingsRule;
  item: LedgerItem;
  data: AppState;
  now: Date;
  /** Runs the rule; the caller flies the chip from `origin`. */
  onRun(rule: SavingsRule, item: LedgerItem, origin: HTMLElement): void;
}

/** "+ Rs 1,500" on an impulse row: logs a skipped purchase and moves the rule's amount to the primary goal. */
export function SkipButton({ rule, item, data, now, onRun }: SkipButtonProps) {
  const reasonId = useId();
  const can = useCan('rules');
  const primary = data.goals.find((g) => g.id === data.primaryGoalId);
  const planBlocked = planTrigger(data, rule.id, now) === null;
  const reason = !primary
    ? 'Set a Primary Focus first.'
    : primary.savedCents >= primary.targetCents
      ? `${primary.shortName} is fully funded.`
      : 'Not enough free cash to move this.';
  return (
    <>
      <button
        type="button"
        aria-disabled={!can || undefined}
        disabled={can && planBlocked}
        aria-describedby={planBlocked ? reasonId : undefined}
        onClick={can ? (e) => onRun(rule, item, e.currentTarget) : () => announceBlocked('rules')}
        // 32 px box, with the hit area padded to 44 px so the target stays tappable.
        className={`relative h-8 rounded-full border border-control px-3 font-mono text-xs whitespace-nowrap text-ink tnum before:absolute before:-inset-y-1.5 before:inset-x-0 before:content-[''] hover:bg-fg/5 ${BLOCKED} ${FOCUS}`}
      >
        + {formatMoney(rule.amountCents)}
        <span className="sr-only">
          {' '}
          moves to {primary ? primary.shortName : 'your Primary Focus'} for a skipped {item.merchant} purchase
        </span>
      </button>
      {planBlocked && (
        <span id={reasonId} className="sr-only">
          {reason}
        </span>
      )}
    </>
  );
}
