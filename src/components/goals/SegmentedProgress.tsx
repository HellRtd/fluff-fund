import { motion, useInView } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { useOpening } from '../../motion/opening';
import { springs } from '../../motion/springs';
import { useApp } from '../../state/store';

interface SegmentedProgressProps {
  progress: number;
  segments?: number;
  label: string;
  /** Projected rollover as a share of the target: a dashed segment after the saved fill, 6 px at least. */
  rollover?: number;
  /** Read after the bar, e.g. "Projected rollover boost Rs 4,120". */
  rolloverLabel?: string;
}

/** Pill bar. Fills stagger in once the card is first seen; the leading partial pill shimmers three sweeps, then rests. */
export function SegmentedProgress({ progress, segments = 20, label, rollover = 0, rolloverLabel }: SegmentedProgressProps) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: '0px 0px -10% 0px' });
  const revealed = useOpening((s) => s.revealed);
  const paused = useApp((s) => s.ui.livePaused);
  const active = revealed && inView;
  const first = useRef(true);
  useEffect(() => {
    if (active) first.current = false;
  }, [active]);

  const pct = Math.round(progress * 100);
  const scaled = progress * segments;
  const partial = Math.floor(scaled);
  const partialFraction = scaled - partial;

  return (
    <div className="flex items-center gap-3">
      <div
        ref={ref}
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        className="relative flex h-2.5 min-w-0 flex-1 gap-[3px]"
      >
        {Array.from({ length: segments }, (_, i) => {
          const fill = Math.max(0, Math.min(1, scaled - i));
          const shimmer = active && !paused && i === partial && partialFraction > 0;
          return (
            <span key={i} className="relative h-full flex-1 overflow-hidden rounded-full bg-fg/10">
              <motion.span
                aria-hidden="true"
                className="absolute inset-0 origin-left rounded-full bg-accent"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: active ? fill : 0 }}
                transition={{ ...springs.soft, delay: first.current ? i * 0.03 : 0 }}
              />
              {shimmer && (
                <span aria-hidden="true" className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${partialFraction * 100}%` }}>
                  <span
                    key={pct + ':' + Math.round(scaled * 100)}
                    className="absolute inset-0 animate-[shimmer-sweep_2.4s_ease-in-out_3] bg-linear-to-r from-transparent via-fg/30 to-transparent motion-reduce:animate-none"
                  />
                </span>
              )}
            </span>
          );
        })}
        {rollover > 0 && progress < 1 && (
          <span
            aria-hidden="true"
            data-rollover
            className="absolute inset-y-0 rounded-full border border-dashed border-growth"
            style={{
              left: `min(${progress * 100}%, calc(100% - 6px))`,
              width: `max(6px, ${Math.min(rollover, 1 - progress) * 100}%)`,
            }}
          />
        )}
      </div>
      {rollover > 0 && rolloverLabel && <span className="sr-only">{rolloverLabel}</span>}
      <span className="w-10 shrink-0 text-right font-mono text-[13px] tnum">{pct}%</span>
    </div>
  );
}
