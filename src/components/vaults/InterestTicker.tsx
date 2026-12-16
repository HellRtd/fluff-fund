import { useCallback, useMemo } from 'react';
import { interestThisMonthCents } from '../../lib/finance';
import { formatMoney, type Cents } from '../../lib/money';
import { now } from '../../state/clock';
import { LiveFigure } from '../ui/LiveFigure';

interface InterestTickerProps {
  totalCents: Cents;
  apyBps: number;
}

/** The vault's interest this month on the shared tick. Hidden from assistive tech: `useInterestReading` carries an hourly reading. */
export function InterestTicker({ totalCents, apyBps }: InterestTickerProps) {
  const read = useCallback((at: Date) => interestThisMonthCents(totalCents, apyBps, at), [totalCents, apyBps]);
  return <LiveFigure read={read} decimals={6} sign hidden className="font-mono tnum" />;
}

/** "Interest this month: Rs 12,894", rounded to the hour so it changes at most hourly. */
export function useInterestReading(totalCents: Cents, apyBps: number): string {
  const hour = Math.floor(now().getTime() / 3_600_000);
  return useMemo(
    () => formatMoney(Math.round(interestThisMonthCents(totalCents, apyBps, new Date(hour * 3_600_000)))),
    [totalCents, apyBps, hour],
  );
}
