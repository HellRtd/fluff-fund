import { motion } from 'framer-motion';
import { useState } from 'react';
import { formatLongDate } from '../../lib/dates';
import { planDeposit, QUICK_FUND_CENTS } from '../../lib/finance';
import { formatMoney, type Cents } from '../../lib/money';
import { EASE_OUT_EXPO, springs } from '../../motion/springs';
import { announceBlocked, useCan } from '../../hooks/useCan';
import { appStore, useApp } from '../../state/store';
import { today } from '../../state/clock';
import { modelFor } from '../../state/model';

interface QuickFundButtonProps {
  goalId: string;
  cents: Cents;
  describedBy?: string;
}

export function QuickFundButton({ goalId, cents, describedBy }: QuickFundButtonProps) {
  const data = useApp((s) => s.data);
  const goal = data.goals.find((g) => g.id === goalId);
  const can = useCan('deposits');
  const [ghost, setGhost] = useState<{ n: number; text: string } | null>(null);
  if (!goal) return null;
  const blocked = !can || planDeposit(data, goalId, cents) === null;

  const fund = () => {
    if (!can) return announceBlocked('deposits');
    if (blocked) return;
    const state = appStore.getState();
    const plan = planDeposit(state.data, goalId, cents);
    if (!plan || !state.quickFund(goalId, cents)) return;
    setGhost((g) => ({ n: (g?.n ?? 0) + 1, text: formatMoney(plan.amountCents, { sign: true }) }));
    const next = modelFor(appStore.getState().data, today()).goals.find((m) => m.goal.id === goalId);
    const tail = !next || next.funded ? 'Fully funded.' : next.etaDate ? `New ETA ${formatLongDate(next.etaDate)}.` : 'No ETA yet.';
    state.announce(`Added ${formatMoney(plan.amountCents)} to ${goal.shortName}. ${tail}`);
  };

  return (
    <span className="relative inline-flex">
      <motion.button
        type="button"
        aria-disabled={blocked || undefined}
        aria-describedby={blocked && can ? describedBy : undefined}
        onClick={fund}
        whileTap={blocked ? undefined : { scale: 0.94 }}
        transition={springs.bouncy}
        className={`h-11 rounded-full border border-control px-4 font-mono text-[13px] tnum whitespace-nowrap text-ink hover:bg-fg/6 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent aria-disabled:cursor-not-allowed aria-disabled:border-fg/15 aria-disabled:text-muted aria-disabled:hover:bg-transparent`}
      >
        + {formatMoney(cents)}
        <span className="sr-only"> to {goal.shortName}</span>
      </motion.button>
      {ghost && (
        <motion.span
          key={ghost.n}
          aria-hidden="true"
          initial={{ opacity: 1, y: 0 }}
          animate={{ opacity: 0, y: -30 }}
          transition={{ duration: 1.1, ease: EASE_OUT_EXPO }}
          className="pointer-events-none absolute -top-1 right-3 font-mono text-[13px] font-medium text-growth tnum"
        >
          {ghost.text}
        </motion.span>
      )}
    </span>
  );
}

export function QuickFundRow({ goalId }: { goalId: string }) {
  const data = useApp((s) => s.data);
  const can = useCan('deposits');
  const anyBlocked = can && QUICK_FUND_CENTS.some((c) => planDeposit(data, goalId, c) === null);
  const reasonId = `qf-reason-${goalId}`;
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {QUICK_FUND_CENTS.map((c) => (
          <QuickFundButton key={c} goalId={goalId} cents={c} describedBy={reasonId} />
        ))}
      </div>
      {anyBlocked && (
        <p id={reasonId} className="mt-2 mb-0 text-xs text-muted">
          Not enough safe to spend.
        </p>
      )}
    </div>
  );
}
