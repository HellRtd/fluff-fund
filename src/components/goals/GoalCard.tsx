import { motion } from 'framer-motion';
import { Star } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatDate, monthsLabel } from '../../lib/dates';
import { formatMoney } from '../../lib/money';
import type { GoalModel } from '../../lib/types';
import { announceBlocked, useCan } from '../../hooks/useCan';
import { springs } from '../../motion/springs';
import { appStore, useApp } from '../../state/store';
import { BLOCKED_EDGE } from '../ui/blocked';
import { Card } from '../ui/Card';
import { Odometer } from '../ui/Odometer';
import { focusAfterRemoval } from './focusAfterRemoval';
import { GoalMenu } from './GoalMenu';
import { QuickFundRow } from './QuickFundButton';
import { SegmentedProgress } from './SegmentedProgress';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent';

function PurchaseButton({ goalId, shortName }: { goalId: string; shortName: string }) {
  const [armed, setArmed] = useState(false);
  const can = useCan('goals');
  return (
    <button
      type="button"
      aria-disabled={!can || undefined}
      onBlur={() => setArmed(false)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setArmed(false);
      }}
      onClick={() => {
        if (!can) return announceBlocked('goals');
        if (!armed) {
          setArmed(true);
          appStore.getState().announce(`Press again to confirm purchasing ${shortName}.`);
          return;
        }
        focusAfterRemoval(goalId);
        appStore.getState().markPurchased(goalId);
      }}
      className={`h-11 rounded-full bg-accent-fill px-[18px] text-sm font-semibold text-on-accent ${BLOCKED_EDGE} ${FOCUS}`}
    >
      {armed ? 'Confirm purchase' : 'Mark purchased'}
      <span className="sr-only"> for {shortName}</span>
    </button>
  );
}

export function GoalCard({ gm }: { gm: GoalModel }) {
  const { goal, funded, isPrimary, rateCents, effectiveAllocationCents, etaDays, etaDate } = gm;
  const highlighted = useApp((s) => s.ui.highlightGoalId === goal.id);
  const title = useRef<HTMLHeadingElement>(null);
  const [pulsing, setPulsing] = useState(false);
  const can = useCan('goals');

  useEffect(() => {
    if (!highlighted) return;
    title.current?.focus();
    setPulsing(true);
    appStore.getState().clearHighlight();
  }, [highlighted]);

  useEffect(() => {
    if (!pulsing) return;
    const t = setTimeout(() => setPulsing(false), 1400);
    return () => clearTimeout(t);
  }, [pulsing]);

  const titleId = `goal-${goal.id}-title`;
  const saved = formatMoney(goal.savedCents);
  const ring = pulsing
    ? 'animate-[ring-pulse_1.2s_ease-out_1] motion-reduce:animate-none motion-reduce:ring-2 motion-reduce:ring-accent'
    : isPrimary
      ? 'ring-1 ring-accent'
      : '';

  return (
    <motion.article
      layout
      aria-labelledby={titleId}
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.94 }}
      transition={springs.soft}
      style={{ borderRadius: 24 }}
      className="relative h-full focus-within:z-20"
    >
      <Card radius="card" className={`flex h-full flex-col ${isPrimary ? 'p-6 md:p-8' : 'p-6'} ${ring}`}>
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-2.5">
            <span className="rounded-full border border-fg/15 px-2.5 py-0.5 text-xs text-muted">{goal.category}</span>
            {isPrimary && <span className="text-xs text-accent">Primary focus</span>}
          </div>
          <div className="-mt-1 -mr-2 flex shrink-0 items-center">
            <button
              type="button"
              aria-pressed={isPrimary}
              aria-label={`Make ${goal.name} your Primary Focus`}
              aria-disabled={!can || undefined}
              disabled={can && funded}
              onClick={can ? () => appStore.getState().setPrimary(isPrimary ? null : goal.id) : () => announceBlocked('goals')}
              className={`grid size-11 place-items-center rounded-full hover:bg-fg/6 ${isPrimary ? 'text-accent' : 'text-muted hover:text-ink'} ${BLOCKED_EDGE} ${FOCUS}`}
            >
              <Star size={20} strokeWidth={1.5} fill={isPrimary ? 'currentColor' : 'none'} aria-hidden="true" />
            </button>
            <GoalMenu goalId={goal.id} name={goal.name} />
          </div>
        </div>

        <h3
          ref={title}
          id={titleId}
          tabIndex={-1}
          className={`m-0 mt-3 font-serif font-normal tracking-[-0.01em] break-words outline-none ${isPrimary ? 'text-[40px] leading-[1] md:text-[52px]' : 'text-[30px] leading-[1.05]'}`}
        >
          {goal.name}
        </h3>

        <p className="m-0 mt-3 flex items-baseline gap-2 text-[13px] text-muted">
          Target
          <span className="font-mono tnum text-ink">{formatMoney(goal.targetCents)}</span>
        </p>

        <div className="mt-6">
          <SegmentedProgress
            progress={gm.progress}
            label={`${goal.shortName} saved`}
            rollover={goal.targetCents > 0 ? gm.rolloverCents / goal.targetCents : 0}
            rolloverLabel={`Projected rollover boost ${formatMoney(gm.rolloverCents)}`}
          />
        </div>

        <div className="mt-3 flex items-baseline gap-2 text-[13px] text-muted">
          Saved
          <Odometer value={saved} ariaLabel={saved} className="font-mono text-[22px] text-ink tnum" />
        </div>

        <div className="mt-auto pt-6">
          {funded ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="flex-1 text-[13px] text-accent">Fully funded</span>
              <PurchaseButton goalId={goal.id} shortName={goal.shortName} />
            </div>
          ) : (
            <>
              <div className="mb-5 flex flex-wrap items-start justify-between gap-x-4 gap-y-3 border-t border-fg/8 pt-4">
                <div>
                  <div className="text-xs text-muted">Estimated finish</div>
                  {etaDate ? (
                    <div className="mt-1 text-sm">
                      <span className="font-mono tnum">{formatDate(etaDate)}</span>
                      <span className="text-muted"> {etaDays < 1 ? 'today' : `in ${monthsLabel(etaDays)}`}</span>
                    </div>
                  ) : (
                    <div className="mt-1 text-sm text-muted">No date yet</div>
                  )}
                </div>
                <div className="sm:text-right">
                  {rateCents > 0 ? (
                    <>
                      <div className="font-mono text-sm tnum">{formatMoney(rateCents)} a month</div>
                      {isPrimary && (
                        <div className="mt-1 text-xs text-muted">
                          {formatMoney(effectiveAllocationCents)} plus {formatMoney(rateCents - effectiveAllocationCents)} leftover
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="text-xs text-muted">Allocate a monthly amount to set a date</div>
                  )}
                </div>
              </div>
              <QuickFundRow goalId={goal.id} />
            </>
          )}
        </div>
      </Card>
    </motion.article>
  );
}
