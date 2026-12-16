import { motion } from 'framer-motion';
import { useEffect, useId, useRef, useState } from 'react';
import { formatDays } from '../../lib/dates';
import { formatMoney } from '../../lib/money';
import { planTradeoff, tradeoffDonors } from '../../lib/tradeoff';
import { springs } from '../../motion/springs';
import { appStore, useApp } from '../../state/store';
import { useToday } from '../../state/clock';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent';
/** The pull a tradeoff offers, before the cap at the donor's allocation (spec §11.3). */
export const TRADEOFF_PULL_CENTS = 2500000;

interface TradeoffGroupProps {
  goalId: string;
  /** Closes the group; the caller returns focus to the slider. */
  onClose(): void;
}

/**
 * Inline "Rebalance tradeoff": pull up to Rs 25,000 a month from a lower-priority goal. "Pull" takes focus
 * on open; Esc or "Not now" closes. Confirming moves the allocation and announces it (no toast: the
 * drawer's "Undo changes" returns it).
 */
export function TradeoffGroup({ goalId, onClose }: TradeoffGroupProps) {
  const uid = useId();
  const data = useApp((s) => s.data);
  const [donorId, setDonorId] = useState<string | undefined>(undefined);
  const confirm = useRef<HTMLButtonElement>(null);
  const donors = tradeoffDonors(data, goalId);
  // A chosen donor that is no longer a candidate falls back to the default.
  const chosen = donorId && donors.includes(donorId) ? donorId : undefined;
  const day = useToday();
  const plan = planTradeoff(data, goalId, TRADEOFF_PULL_CENTS, day, chosen);
  const name = (id: string) => data.goals.find((g) => g.id === id)?.shortName ?? '';

  useEffect(() => {
    confirm.current?.focus({ preventScroll: true });
  }, []);

  // No plan (no donor left): close, so the caller clears its state and refocuses the slider.
  const hasPlan = plan !== null;
  useEffect(() => {
    if (!hasPlan) onClose();
  }, [hasPlan, onClose]);

  if (!plan) return null;
  const donor = name(plan.donorId);
  const goal = name(goalId);
  const pull = formatMoney(plan.pullCents);
  const cost = plan.donorPaused ? `pauses ${donor}` : <span className="font-mono tnum">+{formatDays(plan.donorDelayDays)}</span>;
  const gain = !Number.isFinite(plan.gainDays) ? (
    <>to give {goal} a date.</>
  ) : plan.gainDays > 0 ? (
    <>
      to hit {goal} <span className="text-growth">{formatDays(plan.gainDays)} sooner</span>.
    </>
  ) : (
    <>for {goal}, same date.</>
  );

  return (
    <motion.div
      role="group"
      aria-label="Rebalance tradeoff"
      data-tradeoff={goalId}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={springs.soft}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      }}
      className="mt-3 mr-2 rounded-[12px] bg-plate p-4 shadow-[var(--plate-shadow)]"
    >
      <p className="m-0 text-[13px] leading-[1.5] text-ink">
        Pull <span className="font-mono tnum">{pull}</span> from {donor} ({cost}) {gain}
      </p>
      {donors.length > 1 && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <label htmlFor={`${uid}-donor`} className="text-xs text-muted">
            Pull from
          </label>
          <select
            id={`${uid}-donor`}
            value={plan.donorId}
            onChange={(e) => setDonorId(e.target.value)}
            className={`h-11 min-w-0 flex-1 rounded-full border border-control bg-surface px-4 text-sm text-ink ${FOCUS}`}
          >
            {donors.map((id) => (
              <option key={id} value={id}>
                {name(id)}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          ref={confirm}
          type="button"
          onClick={() => {
            appStore.getState().rebalance(goalId, plan.donorId, plan.pullCents);
            onClose();
          }}
          className={`h-11 rounded-full bg-accent-fill px-[18px] text-sm font-semibold whitespace-nowrap text-on-accent ${FOCUS}`}
        >
          Pull {pull}
          <span className="sr-only">
            {' '}
            from {donor} to {goal}
          </span>
        </button>
        <button
          type="button"
          onClick={onClose}
          className={`h-11 rounded-full border border-control px-[18px] text-sm whitespace-nowrap text-ink hover:bg-fg/5 ${FOCUS}`}
        >
          Not now
        </button>
      </div>
    </motion.div>
  );
}
