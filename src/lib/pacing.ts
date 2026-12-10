import type { Cents } from './money';
import type { AppState } from './types';

export interface MonthPacing {
  dayOfMonth: number;
  daysInMonth: number;
  budgetCents: Cents;
  spentCents: Cents;
  /** Budget × day / days in month: what spending on pace would have used by today. */
  paceCents: Cents;
  /** Spent so far plus the rest of the month on pace. */
  projectedSpendCents: Cents;
  rolloverCents: Cents;
  overPaceCents: Cents;
  /** Cumulative impulse spend at the end of each day, from day 0 (nothing) through today. */
  series: { day: number; cents: Cents }[];
}

/** Discretionary pacing for the current month, in local time (spec §11.4). Redirected items still count as spent. */
export function monthPacing(state: AppState, now: Date): MonthPacing {
  const dayOfMonth = now.getDate();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const start = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const budgetCents = state.profile.discretionaryBudgetCents;

  const byDay = new Array<number>(dayOfMonth + 1).fill(0);
  for (const item of state.ledger) {
    if (item.kind !== 'impulse') continue;
    const at = new Date(item.date);
    const t = at.getTime();
    if (!(t >= start && t <= now.getTime())) continue;
    byDay[at.getDate()] = (byDay[at.getDate()] ?? 0) + item.amountCents;
  }
  const series: MonthPacing['series'] = [];
  let spentCents = 0;
  for (let day = 0; day <= dayOfMonth; day++) {
    spentCents += byDay[day] ?? 0;
    series.push({ day, cents: spentCents });
  }

  const paceCents = Math.round((budgetCents * dayOfMonth) / daysInMonth);
  const projectedSpendCents = spentCents + Math.round((budgetCents * (daysInMonth - dayOfMonth)) / daysInMonth);
  return {
    dayOfMonth,
    daysInMonth,
    budgetCents,
    spentCents,
    paceCents,
    projectedSpendCents,
    rolloverCents: Math.max(0, budgetCents - projectedSpendCents),
    overPaceCents: Math.max(0, spentCents - paceCents),
    series,
  };
}
