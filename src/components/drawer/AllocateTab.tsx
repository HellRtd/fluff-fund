import { useEffect, useRef, useState } from 'react';
import { DAYS_PER_MONTH, formatDate, monthsLabel } from '../../lib/dates';
import { ALLOCATION_STEP_CENTS, maxAllocationCents } from '../../lib/finance';
import { announceBlocked, useCan } from '../../hooks/useCan';
import { formatMoney, type Cents } from '../../lib/money';
import { appStore, useApp, useModel } from '../../state/store';
import { AreaNote } from '../ui/AreaNote';
import { BLOCKED, BLOCKED_EDGE } from '../ui/blocked';
import { Odometer } from '../ui/Odometer';
import { tradeoffDonors } from '../../lib/tradeoff';
import { AllocationSlider } from './AllocationSlider';
import { TradeoffGroup } from './TradeoffGroup';

const SHADE_PCT = [100, 72, 50, 34, 22, 14, 10, 8] as const;
export const goalShade = (i: number) =>
  `color-mix(in srgb, var(--accent) ${SHADE_PCT[i % SHADE_PCT.length]}%, var(--shade-base))`;
export const LEFTOVER_HATCH = 'repeating-linear-gradient(135deg, var(--accent) 0 3px, transparent 3px 6px)';
const RING_MS = 1200;
const sliderId = (goalId: string) => `allocate-slider-${goalId}`;

interface AllocateTabProps {
  /** Focus a slider on mount: the requested goal's, else the first. */
  autoFocus: boolean;
  focusGoalId: string | null;
  snapshot: Record<string, Cents>;
}

export function AllocateTab({ autoFocus, focusGoalId, snapshot }: AllocateTabProps) {
  const model = useModel();
  const data = useApp((s) => s.data);
  const setAllocation = useApp((s) => s.setAllocation);
  const can = useCan('goals');
  const list = useRef<HTMLUListElement>(null);
  const [ringId, setRingId] = useState<string | null>(null);
  /** The goal whose rebalance tradeoff is open; one at a time. */
  const [tradeoffId, setTradeoffId] = useState<string | null>(null);
  const closeTradeoff = () => {
    const id = tradeoffId;
    setTradeoffId(null);
    if (id) document.getElementById(sliderId(id))?.focus({ preventScroll: true });
  };

  const rows = model.goals.filter((g) => !g.funded);
  const primary = rows.find((g) => g.isPrimary);
  const leftover = Math.max(0, model.leftoverCents);
  const changed = can && data.goals.some((g) => snapshot[g.id] !== undefined && snapshot[g.id] !== g.allocationCents);

  useEffect(() => {
    if (!autoFocus) return;
    const root = list.current;
    if (!root) return;
    const row = (focusGoalId && root.querySelector<HTMLElement>(`[data-goal="${CSS.escape(focusGoalId)}"]`)) || null;
    const target = (row ?? root).querySelector<HTMLElement>('[role="slider"]');
    target?.focus({ preventScroll: true });
    if (!row) return;
    // Scroll only the drawer's own scroller; the page stays put.
    const scroller = row.closest<HTMLElement>('[data-lenis-prevent]');
    if (scroller) {
      const offset = row.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      scroller.scrollTo({ top: offset - (scroller.clientHeight - row.offsetHeight) / 2, behavior: reduce ? 'auto' : 'smooth' });
    }
    setRingId(focusGoalId);
    const t = setTimeout(() => setRingId(null), RING_MS);
    return () => clearTimeout(t);
    // Once per opening: the panel remounts each time the drawer opens.
  }, []);

  const undo = () => {
    if (!can) return announceBlocked('goals');
    if (!changed) return;
    const { restoreAllocations, announce } = appStore.getState();
    restoreAllocations(snapshot);
    announce('Allocations restored.');
  };

  return (
    <div>
      <AreaNote area="goals" className="mb-4" />
      <div className="rounded-[20px] bg-plate p-4 shadow-[var(--plate-shadow)]">
        <div aria-hidden="true" className="flex h-3 gap-[2px] overflow-hidden rounded-full">
          {rows.map((g, i) =>
            g.effectiveAllocationCents > 0 ? (
              <span key={g.goal.id} style={{ flex: g.effectiveAllocationCents, background: goalShade(i) }} />
            ) : null,
          )}
          {leftover > 0 && <span style={{ flex: leftover, backgroundImage: LEFTOVER_HATCH }} />}
        </div>
        <p className="m-0 mt-3 text-sm">
          <span className="font-mono tnum">{formatMoney(model.allocatedCents)}</span> of{' '}
          <span className="font-mono tnum">{formatMoney(model.surplusCents)}</span> allocated
        </p>
        <p className="m-0 mt-1 text-[13px] text-muted">
          {leftover <= 0 ? (
            'Every rupee of surplus is allocated.'
          ) : primary ? (
            <>
              The leftover <span className="font-mono text-ink tnum">{formatMoney(leftover)}</span> goes to{' '}
              {primary.goal.shortName}, your Primary Focus
            </>
          ) : (
            'Unassigned. Star a goal to put it to work.'
          )}
        </p>
        <button
          type="button"
          aria-disabled={!changed}
          onClick={undo}
          className={`mt-3 h-11 rounded-full border border-control px-4 text-[13px] font-medium text-ink hover:bg-fg/6 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent ${BLOCKED}`}
        >
          Undo changes
        </button>
      </div>

      {rows.length === 0 ? (
        <p className="mt-6 text-sm text-muted">Every goal is funded. Add a new goal to put your surplus to work.</p>
      ) : (
        <ul ref={list} className="m-0 mt-5 flex list-none flex-col gap-3 p-0">
          {rows.map((gm, i) => {
            const { goal, etaDays, etaDate } = gm;
            const limit = maxAllocationCents(data, goal.id);
            const atLimit = goal.allocationCents >= Math.floor(limit / ALLOCATION_STEP_CENTS) * ALLOCATION_STEP_CENTS;
            const canPull = atLimit && tradeoffDonors(data, goal.id).length > 0;
            return (
              <li
                key={goal.id}
                data-goal={goal.id}
                className={`relative rounded-[20px] border border-fg/8 py-4 pr-2 pl-4 transition-shadow duration-500 ${ringId === goal.id ? 'ring-2 ring-accent' : ''}`}
              >
                <span aria-hidden="true" className="absolute top-[22px] left-0 h-3.5 w-1 rounded-r-full" style={{ background: goalShade(i) }} />
                <div className="pr-2">
                  <AllocationSlider
                    id={sliderId(goal.id)}
                    label={goal.name}
                    valueCents={goal.allocationCents}
                    maxCents={model.surplusCents}
                    limitCents={limit}
                    onChange={(c) => setAllocation(goal.id, c)}
                    onPastLimit={() => canPull && can && setTradeoffId(goal.id)}
                  />
                </div>
                {tradeoffId === goal.id ? (
                  <TradeoffGroup goalId={goal.id} onClose={closeTradeoff} />
                ) : (
                  canPull && (
                    <button
                      type="button"
                      aria-disabled={!can || undefined}
                      onClick={can ? () => setTradeoffId(goal.id) : () => announceBlocked('goals')}
                      className={`-ml-1 inline-flex h-11 items-center rounded-full px-1 text-[13px] text-accent underline underline-offset-4 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent ${BLOCKED_EDGE} aria-disabled:hover:text-muted`}
                    >
                      Pull from another goal
                      <span className="sr-only"> into {goal.shortName}</span>
                    </button>
                  )
                )}
                <div className="mt-1 grid grid-cols-2 items-end gap-x-4 pr-2 text-xs text-muted">
                  <div>
                    <div>Months to purchase</div>
                    {Number.isFinite(etaDays) ? (
                      <Odometer
                        value={monthsLabel(etaDays)}
                        ariaLabel={`${(etaDays / DAYS_PER_MONTH).toFixed(1)} months`}
                        className="mt-1 font-mono text-[15px] text-ink tnum"
                      />
                    ) : (
                      <div className="mt-1 text-[13px]">No date yet</div>
                    )}
                  </div>
                  <div className="text-right">
                    <div>Estimated finish</div>
                    <div className="mt-1 font-mono text-[13px] text-ink tnum">{etaDate ? formatDate(etaDate) : 'Not set'}</div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
