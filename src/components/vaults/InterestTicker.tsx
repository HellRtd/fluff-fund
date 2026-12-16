import { useEffect, useMemo, useRef } from 'react';
import { interestThisMonthCents } from '../../lib/finance';
import { formatMoney, type Cents } from '../../lib/money';
import { appStore } from '../../state/store';
import { now } from '../../state/clock';

interface InterestTickerProps {
  totalCents: Cents;
  apyBps: number;
}

/**
 * Writes the interest earned this month into its own text node once a second. React never
 * re-renders for a tick. Hidden from assistive tech: `srText` carries an hourly-rounded reading.
 */
export function InterestTicker({ totalCents, apyBps }: InterestTickerProps) {
  const node = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const write = () => {
      if (node.current) {
        node.current.textContent = formatMoney(interestThisMonthCents(totalCents, apyBps, now()), {
          decimals: 6,
          sign: true,
        });
      }
    };
    write();
    const timer = setInterval(() => {
      if (!appStore.getState().ui.livePaused) write();
    }, 1000);
    return () => clearInterval(timer);
  }, [totalCents, apyBps]);

  return <span ref={node} aria-hidden="true" className="font-mono tnum" />;
}

/** "Interest this month: Rs 12,894", rounded to the hour so it changes at most hourly. */
export function useInterestReading(totalCents: Cents, apyBps: number): string {
  const hour = Math.floor(now().getTime() / 3_600_000);
  return useMemo(
    () => formatMoney(Math.round(interestThisMonthCents(totalCents, apyBps, new Date(hour * 3_600_000)))),
    [totalCents, apyBps, hour],
  );
}
