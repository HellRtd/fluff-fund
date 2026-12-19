import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import { useMemo, useRef, useState } from 'react';
import { formatDays, formatShortDate } from '../../lib/dates';
import { computeModel, daysFaster } from '../../lib/finance';
import { formatMoney } from '../../lib/money';
import { pendingRoundUp, ruleMatches } from '../../lib/rules';
import type { LedgerItem, SavingsRule } from '../../lib/types';
import { EASE_OUT_EXPO, springs } from '../../motion/springs';
import { announceBlocked, useCan } from '../../hooks/useCan';
import { appStore, useApp } from '../../state/store';
import { useToday } from '../../state/clock';
import { modelFor } from '../../state/model';
import { BLOCKED, BLOCKED_EDGE } from '../ui/blocked';
import { Card } from '../ui/Card';
import { RulesPanel, useChipFlights } from './RulesPanel';
import { SkipButton } from './SkipButton';

type Filter = 'all' | LedgerItem['kind'];

/** Rows entering or leaving together fade 0.06 s apart. */
const fade = (index: number) => ({ duration: 0.4, ease: EASE_OUT_EXPO, delay: index * 0.06 });

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent';

export function LeakAnalyzer() {
  const data = useApp((s) => s.data);
  const can = useCan('goals');
  const [filter, setFilter] = useState<Filter>('all');
  const now = useToday();
  const counterRef = useRef<HTMLDivElement>(null);
  const { fly, layer, held } = useChipFlights();

  const primary = data.goals.find((g) => g.id === data.primaryGoalId) ?? null;
  const sorted = useMemo(() => [...data.ledger].sort((a, b) => b.date.localeCompare(a.date)), [data.ledger]);
  const rows = filter === 'all' ? sorted : sorted.filter((i) => i.kind === filter);
  const counts = {
    all: data.ledger.length,
    recurring: data.ledger.filter((i) => i.kind === 'recurring').length,
    impulse: data.ledger.filter((i) => i.kind === 'impulse').length,
  };
  const pills: { id: Filter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'recurring', label: 'Recurring' },
    { id: 'impulse', label: 'Impulse' },
  ];

  const redirected = data.ledger.filter((i) => data.redirectedIds.includes(i.id));
  const monthly = redirected.filter((i) => i.kind === 'recurring').reduce((s, i) => s + i.amountCents, 0);
  const once = redirected.filter((i) => i.kind === 'impulse').reduce((s, i) => s + i.amountCents, 0);
  const summary = useMemo(() => {
    if (!primary) return 'Set a Primary Focus to redirect leaks.';
    if (redirected.length === 0) return `Redirect a leak to bring ${primary.shortName} closer.`;
    const parts = [
      ...(monthly ? [`${formatMoney(monthly)} a month`] : []),
      ...(once ? [`${formatMoney(once)} once`] : []),
    ];
    const none = computeModel({ ...data, redirectedIds: [] }, now).goals.find((g) => g.isPrimary);
    const cur = modelFor(data, now).goals.find((g) => g.isPrimary);
    const gain = none && cur && Number.isFinite(none.etaDays) && Number.isFinite(cur.etaDays) ? Math.round(none.etaDays - cur.etaDays) : 0;
    return `Redirecting ${parts.join(' and ')} brings ${primary.shortName} ${formatDays(gain)} sooner.`;
  }, [data, primary, redirected.length, monthly, once, now]);

  const toggle = (item: LedgerItem, gain: number | null) => {
    const wasOn = data.redirectedIds.includes(item.id);
    const ok = appStore.getState().toggleRedirect(item.id);
    if (!ok || !primary) return;
    const text = wasOn
      ? `${item.merchant} redirect undone.`
      : `${item.merchant} redirected. ${primary.shortName} is ${gain !== null ? `${formatDays(gain)} sooner` : 'closer'}.`;
    appStore.getState().announce(text);
  };

  const onRun = (rule: SavingsRule, _item: LedgerItem, origin: HTMLElement) => {
    const before = primary?.savedCents ?? null;
    if (appStore.getState().triggerRule(rule.id)) fly(origin, counterRef.current, `+ ${formatMoney(rule.amountCents)}`, before);
  };
  const onTrigger = (rule: SavingsRule, origin: HTMLElement, moved: HTMLElement | null) => {
    const waiting = pendingRoundUp(data, rule.id, now).cents;
    if (appStore.getState().triggerRule(rule.id)) fly(origin, moved, `+ ${formatMoney(waiting)}`, null);
  };

  return (
    <Card radius="card" className="col-span-12 p-6 md:p-7 lg:col-span-7">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="m-0 font-serif text-[34px] leading-none font-normal">Leak analyzer</h3>
          <p className="m-0 mt-1.5 text-[13px] text-muted">Discretionary spending over the last three weeks</p>
        </div>
        <LayoutGroup id="leak-filter">
          <div role="group" aria-label="Filter spending" className="flex gap-0.5 rounded-full border border-fg/8 bg-fg/5 p-1">
            {pills.map((p) => {
              const on = filter === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setFilter(p.id)}
                  className={`relative h-11 rounded-full px-4 text-xs font-medium ${FOCUS} ${on ? 'text-ink' : 'text-muted hover:text-ink'}`}
                >
                  {on && (
                    <motion.span
                      layoutId="leak-filter-pill"
                      transition={springs.snappy}
                      className="absolute inset-0 rounded-full bg-fg/10 ring-1 ring-control"
                    />
                  )}
                  <span className="relative">
                    {p.label} <span className="font-mono tnum text-ink">{counts[p.id]}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </LayoutGroup>
      </div>

      <ul className="m-0 mt-4 list-none p-0">
        <AnimatePresence initial={false}>
          {rows.map((item, index) => {
            const on = data.redirectedIds.includes(item.id);
            const gain = primary ? daysFaster(data, item.id, now) : null;
            const amount = formatMoney(item.amountCents, { decimals: 2 });
            return (
              <motion.li
                key={item.id}
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: fade(index) }}
                exit={{ opacity: 0, transition: fade(index) }}
                transition={{ layout: springs.soft }}
                className="grid min-h-[60px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-1 border-b border-fg/6 py-2.5 md:grid-cols-[64px_minmax(0,1fr)_120px_176px] md:py-0"
              >
                <span className="col-start-1 row-start-2 font-mono text-xs text-muted tnum md:row-start-1">
                  {formatShortDate(new Date(item.date))}
                </span>
                <div className={`col-start-1 row-start-1 min-w-0 md:col-start-2 ${on ? 'opacity-45' : ''}`}>
                  <div className={`text-sm font-medium break-words ${on ? 'line-through' : ''}`}>{item.merchant}</div>
                  <div className="mt-[3px] flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                    <span className="min-w-0 break-words">{item.note}</span>
                    <span className="flex-none rounded-full border border-fg/10 px-[7px] py-px text-[11px]">
                      {item.kind === 'recurring' ? 'Monthly' : 'One-off'}
                    </span>
                  </div>
                </div>
                <span
                  className={`col-start-2 row-start-1 text-right font-mono text-sm tnum md:col-start-3 ${on ? 'line-through opacity-45' : ''}`}
                >
                  {amount}
                </span>
                <div className="col-start-2 row-start-2 flex max-w-[11.5rem] flex-wrap items-center justify-end gap-2 md:col-start-4 md:max-w-none md:row-start-1">
                  {item.kind === 'impulse' &&
                    data.rules
                      .filter((r) => r.kind === 'skip' && r.enabled && ruleMatches(r, item))
                      .map((r) => <SkipButton key={r.id} rule={r} item={item} data={data} now={now} onRun={onRun} />)}
                  {on ? (
                    <button
                      type="button"
                      aria-disabled={!can || undefined}
                      onClick={can ? () => toggle(item, gain) : () => announceBlocked('goals')}
                      className={`min-h-11 rounded-full bg-growth-soft px-3 text-xs whitespace-nowrap text-growth ${BLOCKED_EDGE} ${FOCUS}`}
                    >
                      {gain !== null ? `${formatDays(gain)} sooner, undo` : 'Redirected, undo'}
                      <span className="sr-only"> redirect of {item.merchant}</span>
                    </button>
                  ) : !can ? (
                    <button
                      type="button"
                      aria-disabled="true"
                      onClick={() => announceBlocked('goals')}
                      className={`min-h-11 rounded-full border border-fg/12 px-3 text-xs whitespace-nowrap ${BLOCKED} ${FOCUS}`}
                    >
                      Redirect
                    </button>
                  ) : !primary ? (
                    <button
                      type="button"
                      disabled
                      className="min-h-11 rounded-full border border-fg/12 px-3 text-xs whitespace-nowrap text-muted disabled:cursor-not-allowed"
                    >
                      Set a Primary Focus first
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => toggle(item, gain)}
                      className={`min-h-11 rounded-full border border-fg/12 px-3 text-xs whitespace-nowrap hover:border-control ${FOCUS}`}
                    >
                      Redirect
                      {gain !== null && <span className="font-mono text-growth tnum"> {formatDays(gain)}</span>}
                      <span className="sr-only">
                        {' '}
                        sooner: {item.merchant}, {amount}
                      </span>
                    </button>
                  )}
                </div>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>

      <p className="m-0 pt-4 text-[13px] text-muted">{summary}</p>

      <RulesPanel now={now} counterRef={counterRef} held={held} onTrigger={onTrigger} />
      {layer}
    </Card>
  );
}
