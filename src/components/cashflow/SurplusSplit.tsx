import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import { formatMoney } from '../../lib/money';
import { routeSplits } from '../../lib/router';
import { EASE_OUT_EXPO, springs } from '../../motion/springs';
import { announceBlocked, useCan } from '../../hooks/useCan';
import { appStore, useApp, useModel } from '../../state/store';
import { goalShade, LEFTOVER_HATCH } from '../drawer/AllocateTab';
import { Card } from '../ui/Card';

const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '0%');

export function SurplusSplit() {
  const model = useModel();
  const profile = useApp((s) => s.data.profile);

  const surplus = Math.max(0, model.surplusCents);
  const data = useApp((s) => s.data);
  const can = useCan('goals');
  const { incomeCents: income, essentialsCents, discretionaryCents } = routeSplits(data);
  const funnelStart = income > 0 ? ((essentialsCents + discretionaryCents) / income) * 100 : 0;

  const incomeBar = [
    { key: 'fixed', label: 'Fixed essentials', cents: essentialsCents, cls: 'bg-fg/8' },
    { key: 'disc', label: 'Discretionary buffer', cents: discretionaryCents, cls: 'bg-fg/15' },
    { key: 'surplus', label: 'Surplus', cents: surplus, cls: 'bg-accent-fill' },
  ];

  const goals = model.goals.filter((g) => !g.funded);
  const primary = goals.find((g) => g.isPrimary);
  const leftover = Math.max(0, model.leftoverCents);
  const legend = [
    ...goals.map((g, i) => ({
      key: g.goal.id,
      name: g.goal.shortName,
      cents: g.effectiveAllocationCents,
      style: { background: goalShade(i) },
    })),
    {
      key: 'leftover',
      name: primary ? `Leftover for ${primary.goal.shortName}` : 'Unassigned',
      cents: leftover,
      style: { backgroundImage: LEFTOVER_HATCH },
    },
  ];

  return (
    <Card radius="card" className="col-span-12 flex flex-col gap-[22px] p-6 md:p-7 lg:col-span-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="m-0 font-serif text-[34px] leading-none font-normal">Surplus split</h3>
          <p className="m-0 mt-1.5 text-[13px] text-muted">Where each month’s surplus goes</p>
        </div>
        <div className="text-right">
          <div className="font-mono text-[22px] tnum">{formatMoney(model.surplusCents)}</div>
          <div className="text-xs text-muted">a month</div>
        </div>
      </div>

      {/* The pour's scroll trigger: the bars, so it completes while they are on screen even when the card stretches. */}
      <div data-pour>
        <div className="mb-2 flex justify-between text-xs text-muted">
          <span>Net income</span>
          <span className="font-mono tnum">{formatMoney(income)}</span>
        </div>
        {/* The segments can be 34 px wide, so their names live here, where they always fit. */}
        <ul className="m-0 mb-2.5 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-xs text-muted">
          {incomeBar.map((b) => (
            <li key={b.key} className="flex items-center gap-1.5">
              <span aria-hidden="true" className={`size-2.5 rounded-[3px] border border-fg/10 ${b.cls}`} />
              {b.label}
              <span className="font-mono text-ink tnum">{formatMoney(b.cents)}</span>
            </li>
          ))}
        </ul>
        <div aria-hidden="true" className="flex h-[34px] gap-[3px]">
          {incomeBar.map((b) => (
            <motion.div
              key={b.key}
              animate={{ flexGrow: Math.max(b.cents, 1) }}
              initial={false}
              transition={springs.soft}
              style={{ flexBasis: 0, minWidth: 0 }}
            >
              <div data-anim="income-seg" className={`h-full rounded-lg ${b.cls}`} />
            </motion.div>
          ))}
        </div>
        <svg
          viewBox="0 0 100 40"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="block h-12 w-full overflow-visible"
        >
          <g data-anim="funnel">
            <motion.path
              initial={false}
              animate={{ d: `M${funnelStart.toFixed(2)},0 L100,0 L100,40 L0,40 Z` }}
              transition={springs.soft}
              fill="var(--accent)"
              fillOpacity={0.1}
            />
            <motion.path
              initial={false}
              animate={{ d: `M${funnelStart.toFixed(2)},0 L0,40` }}
              transition={springs.soft}
              fill="none"
              stroke="var(--accent)"
              strokeOpacity={0.45}
              strokeWidth={0.4}
              strokeDasharray="1 1"
              vectorEffect="non-scaling-stroke"
            />
          </g>
        </svg>
        <div aria-hidden="true" className="flex h-[34px] gap-[3px]">
          {legend.map((l) => (
            <motion.div
              key={l.key}
              animate={{ flexGrow: Math.max(l.cents, 1) }}
              initial={false}
              transition={springs.soft}
              style={{ flexBasis: 0, minWidth: 0 }}
            >
              <div data-anim="split-seg" className="h-full rounded-lg" style={l.style} />
            </motion.div>
          ))}
        </div>
      </div>

      <ul className="m-0 list-none p-0">
        <AnimatePresence initial={false}>
        {legend.map((l, index) => (
          <motion.li
            key={l.key}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.4, ease: EASE_OUT_EXPO, delay: index * 0.06 } }}
            exit={{ opacity: 0, transition: { duration: 0.4, ease: EASE_OUT_EXPO, delay: index * 0.06 } }}
            className="flex items-center gap-3 border-b border-fg/5 py-[9px]"
          >
            <span aria-hidden="true" className="size-2.5 flex-none rounded-[3px]" style={l.style} />
            <span className="min-w-0 flex-1 text-[13px] break-words">{l.name}</span>
            <span className="font-mono text-[13px] tnum">{formatMoney(l.cents)}</span>
            <span className="w-10 text-right font-mono text-[11px] text-muted tnum">{pct(l.cents, surplus)}</span>
          </motion.li>
        ))}
        </AnimatePresence>
      </ul>

      <details className="group">
        <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-[13px] text-muted marker:content-none focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
          Fixed costs breakdown
          <ChevronDown
            size={16}
            strokeWidth={1.5}
            aria-hidden="true"
            className="shrink-0 transition-transform duration-300 ease-out-expo group-open:rotate-180 motion-reduce:transition-none"
          />
        </summary>
        <ul className="m-0 list-none p-0">
          {profile.fixedBreakdown.map((f) => (
            <li key={f.label} className="flex justify-between border-b border-fg/5 py-2 text-[13px]">
              <span>{f.label}</span>
              <span className="font-mono tnum">{formatMoney(f.cents)}</span>
            </li>
          ))}
        </ul>
      </details>

      <button
        type="button"
        aria-disabled={!can || undefined}
        onClick={can ? () => appStore.getState().openDrawer('allocate') : () => announceBlocked('goals')}
        className="mt-auto h-12 rounded-full border border-fg/14 bg-fg/5 font-medium text-ink hover:border-control focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent aria-disabled:cursor-not-allowed aria-disabled:border-fg/15 aria-disabled:text-muted aria-disabled:hover:border-fg/15"
      >
        Adjust allocation
      </button>
    </Card>
  );
}
