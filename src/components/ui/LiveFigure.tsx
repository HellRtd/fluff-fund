import { useEffect, useLayoutEffect, useRef } from 'react';
import { formatMoney } from '../../lib/money';
import { useApp } from '../../state/store';
import { now, subscribeTick } from '../../state/clock';

interface LiveFigureProps {
  /** The figure in cents at a given time. A new function rewrites the figure without resubscribing. */
  read: (at: Date) => number;
  decimals: 0 | 2 | 6;
  sign?: boolean;
  className?: string;
  /** Hides the ticking text from assistive tech; the caller supplies a steadier reading. */
  hidden?: boolean;
}

/**
 * A money figure that rewrites its own text node on the shared 1 s tick (architecture P6).
 * React never re-renders for a tick. It stops while live figures are paused or the tab is hidden.
 */
export function LiveFigure({ read, decimals, sign = false, className, hidden = false }: LiveFigureProps) {
  const node = useRef<HTMLSpanElement>(null);
  const format = useRef({ read, decimals, sign });
  const paused = useApp((s) => s.ui.livePaused);

  const write = (at: Date) => {
    const { read: readAt, decimals: places, sign: signed } = format.current;
    if (node.current) node.current.textContent = formatMoney(readAt(at), { decimals: places, sign: signed });
  };

  // Mount, and any change to what the figure reads: write before paint, paused or not.
  useLayoutEffect(() => {
    format.current = { read, decimals, sign };
    write(now());
  }, [read, decimals, sign]);

  useEffect(() => {
    if (paused) return;
    return subscribeTick(write);
  }, [paused]);

  return <span ref={node} aria-hidden={hidden ? 'true' : undefined} className={className} />;
}
