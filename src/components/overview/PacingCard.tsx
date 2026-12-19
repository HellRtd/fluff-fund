import { motion } from 'framer-motion';
import { useId, useMemo } from 'react';
import { announceBlocked, useCan } from '../../hooks/useCan';
import { formatCompact, formatMoney } from '../../lib/money';
import { monthPacing, type MonthPacing } from '../../lib/pacing';
import { springs } from '../../motion/springs';
import { useApp, useModel } from '../../state/store';
import { useToday } from '../../state/clock';
import { BLOCKED } from '../ui/blocked';
import { Card } from '../ui/Card';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent';
const W = 1000;
const H = 160;
/** Top and bottom room inside the 160 px, so 1.5 px strokes at the edges are not cut. */
const PAD = 6;

/** Ideal pace, actual cumulative steps through today, the projection at pace slope, and today's hairline. */
function PacingChart({ p, over, label }: { p: MonthPacing; over: boolean; label: string }) {
  const yMax = Math.max(p.budgetCents, p.projectedSpendCents, 1) * 1.1;
  const x = (day: number) => (day / p.daysInMonth) * W;
  const y = (cents: number) => H - PAD - (cents / yMax) * (H - PAD * 2);

  // A purchase lands mid-day, so the step rises halfway through its day.
  let actual = `M${x(0)},${y(0)}`;
  for (let i = 1; i < p.series.length; i++) {
    const prev = p.series[i - 1]!.cents;
    const cur = p.series[i]!;
    if (cur.cents !== prev) actual += ` H${x(cur.day - 0.5)} V${y(cur.cents)}`;
  }
  actual += ` H${x(p.dayOfMonth)}`;
  const projection = `M${x(p.dayOfMonth)},${y(p.spentCents)} L${x(p.daysInMonth)},${y(p.projectedSpendCents)}`;
  const tone = over ? 'stroke-accent' : 'stroke-growth';
  const todayPct = (p.dayOfMonth / p.daysInMonth) * 100;
  const ticks = [0, p.budgetCents];

  return (
    <div className="relative">
      <svg role="img" aria-label={label} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-40 w-full overflow-visible">
        {ticks.map((c) => (
          <line key={c} x1={0} x2={W} y1={y(c)} y2={y(c)} className="stroke-fg/8" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        ))}
        <line
          x1={x(0)}
          y1={y(0)}
          x2={x(p.daysInMonth)}
          y2={y(p.budgetCents)}
          className="stroke-muted"
          strokeWidth={1}
          strokeDasharray="5 5"
          vectorEffect="non-scaling-stroke"
        />
        <line x1={x(p.dayOfMonth)} x2={x(p.dayOfMonth)} y1={0} y2={H} className="stroke-fg/25" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <path d={projection} fill="none" className={tone} strokeWidth={1.5} strokeDasharray="1.5 4" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        <path d={actual} fill="none" className={tone} strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 font-mono text-[11px] text-muted tnum">
        <span className="absolute left-0 -translate-y-full pb-0.5" style={{ top: `${(y(p.budgetCents) / H) * 100}%` }}>
          {formatCompact(p.budgetCents)} budget
        </span>
        <span
          className={`absolute bottom-0 translate-y-full pt-1.5 whitespace-nowrap ${todayPct > 70 ? '-translate-x-full' : ''}`}
          style={{ left: `${todayPct}%` }}
        >
          Day {p.dayOfMonth}
        </span>
      </div>
    </div>
  );
}

/** Monthly pacing of discretionary spend, with the auto-sweep switch (spec §11.4). */
export function PacingCard() {
  const uid = useId();
  const data = useApp((s) => s.data);
  const setAutoSweep = useApp((s) => s.setAutoSweep);
  const can = useCan('goals');
  const model = useModel();
  const day = useToday();
  const p = useMemo(() => monthPacing(data, day), [data, day]);
  const primary = model.goals.find((g) => g.isPrimary);
  const on = data.autoSweep && Boolean(primary);
  const over = p.overPaceCents > 0;
  const status = over
    ? `${formatMoney(p.overPaceCents)} over pace`
    : `${formatMoney(Math.max(0, p.paceCents - p.spentCents))} under pace`;
  const summary = `${formatMoney(p.spentCents)} spent of ${formatMoney(p.budgetCents)} by day ${p.dayOfMonth} of ${p.daysInMonth}. ${status}.`;

  const mono = (cents: number) => <span className="font-mono tnum">{formatMoney(cents)}</span>;
  const note = !on ? null : p.rolloverCents > 0 ? (
    <>
      Projected rollover boost {mono(p.rolloverCents)} to {primary!.goal.shortName}
    </>
  ) : (
    'Nothing to sweep while spending runs over pace.'
  );

  return (
    <Card radius="card" className="p-6 md:p-7">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-10">
        <div className="min-w-0">
          <h3 className="m-0 font-serif text-[34px] leading-none font-normal">Monthly pacing</h3>
          <p className="m-0 mt-1.5 text-[13px] text-muted">Discretionary spending against an even pace through the month</p>
          <div className="mt-6 mb-6">
            <PacingChart p={p} over={over} label={summary} />
          </div>
        </div>

        <div className="flex flex-col gap-5 lg:border-l lg:border-fg/8 lg:pl-10">
          <dl className="m-0 grid grid-cols-2 gap-x-6 gap-y-4">
            <div>
              <dt className="text-xs text-muted">Spent this month</dt>
              <dd className="m-0 mt-1 font-mono text-lg tnum">{formatMoney(p.spentCents)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Budget</dt>
              <dd className="m-0 mt-1 font-mono text-lg tnum">{formatMoney(p.budgetCents)}</dd>
            </div>
          </dl>
          <p data-pace className={`m-0 text-[15px] ${over ? 'text-accent' : 'text-growth'}`}>
            {mono(over ? p.overPaceCents : Math.max(0, p.paceCents - p.spentCents))} {over ? 'over pace' : 'under pace'}
          </p>

          <div className="border-t border-fg/8 pt-4">
            <button
              type="button"
              role="switch"
              aria-checked={on}
              aria-describedby={`${uid}-desc`}
              aria-disabled={!can || undefined}
              disabled={can && !primary}
              onClick={can ? () => setAutoSweep(!data.autoSweep) : () => announceBlocked('goals')}
              className={`group/sweep flex min-h-11 w-full items-center justify-between gap-4 rounded-full text-left text-sm text-ink ${BLOCKED} ${FOCUS}`}
            >
              Auto-sweep unspent buffer
              <span
                aria-hidden="true"
                className={`relative h-6 w-11 flex-none rounded-full border transition-colors group-aria-disabled/sweep:border-fg/15 group-aria-disabled/sweep:bg-transparent ${on ? 'border-accent-fill bg-accent-fill' : 'border-control bg-fg/5'}`}
              >
                <motion.span
                  className={`absolute top-[3px] left-[3px] size-4 rounded-full group-aria-disabled/sweep:bg-muted ${on ? 'bg-on-accent' : 'bg-muted'}`}
                  animate={{ x: on ? 20 : 0 }}
                  transition={springs.snappy}
                />
              </span>
            </button>
            <p id={`${uid}-desc`} className="m-0 mt-1 text-[13px] text-muted">
              {primary ? `Projected leftover goes to ${primary.goal.shortName} at month end.` : 'Star a goal to receive the sweep.'}
            </p>
            {note && (
              <p data-sweep-note className={`m-0 mt-2 text-[13px] ${p.rolloverCents > 0 ? 'text-growth' : 'text-muted'}`}>
                {note}
              </p>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}
