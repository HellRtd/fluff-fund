import { animate, motion, useMotionValue, useReducedMotion, useTransform, type AnimationPlaybackControls } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { springs } from '../../motion/springs';

interface HoldToBreakProps {
  label: string;
  /** Vault name: the hidden suffix of the label and the confirm's group name. */
  name: string;
  durationMs?: number;
  onComplete(): void;
}

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent';

/**
 * Pointer: hold for `durationMs` while the ring fills. A shorter press springs the ring back
 * and opens the inline confirm. Keyboard: Enter or Space opens the confirm directly, so no
 * key is ever held (WCAG 2.1.1).
 */
export function HoldToBreak({ label, name, durationMs = 2000, onComplete }: HoldToBreakProps) {
  const [confirming, setConfirming] = useState(false);
  const reduce = useReducedMotion();
  const progress = useMotionValue(0);
  const ring = useTransform(progress, (v) => Math.min(1, Math.max(0, v)));
  const run = useRef<AnimationPlaybackControls | null>(null);
  const holding = useRef(false);
  const spaceDown = useRef(false);
  const restoreFocus = useRef(false);
  const holdButton = useRef<HTMLButtonElement>(null);
  const breakButton = useRef<HTMLButtonElement>(null);

  useEffect(() => () => run.current?.stop(), []);

  useEffect(() => {
    if (confirming) breakButton.current?.focus();
    else if (restoreFocus.current) {
      restoreFocus.current = false;
      holdButton.current?.focus();
    }
  }, [confirming]);

  const springBack = () => {
    run.current?.stop();
    run.current = animate(progress, 0, reduce ? { duration: 0.15, ease: 'easeOut' } : springs.snappy);
  };

  const start = (e: React.PointerEvent) => {
    if (holding.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
    holding.current = true;
    run.current?.stop();
    run.current = animate(progress, 1, {
      duration: durationMs / 1000,
      ease: 'linear',
      onComplete: () => {
        if (!holding.current) return;
        holding.current = false;
        onComplete();
      },
    });
  };

  const release = () => {
    if (!holding.current) return;
    holding.current = false;
    springBack();
    setConfirming(true);
  };

  const cancel = () => {
    if (!holding.current) return;
    holding.current = false;
    springBack();
  };

  const closeConfirm = () => {
    restoreFocus.current = true;
    setConfirming(false);
  };

  if (confirming) {
    return (
      <div
        role="group"
        aria-label={`Break the seal on ${name}?`}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            closeConfirm();
          }
        }}
        className="flex min-w-0 flex-1 gap-1.5"
      >
        <button
          ref={breakButton}
          type="button"
          onClick={onComplete}
          className={`min-h-12 min-w-0 flex-1 rounded-full bg-accent-fill px-2 text-xs leading-tight font-semibold whitespace-nowrap text-on-accent ${FOCUS}`}
        >
          Break seal
        </button>
        <button
          type="button"
          onClick={closeConfirm}
          className={`min-h-12 min-w-0 flex-1 rounded-full border border-control px-2 text-xs leading-tight whitespace-nowrap text-ink hover:bg-fg/5 ${FOCUS}`}
        >
          Keep sealed
        </button>
      </div>
    );
  }

  return (
    <button
      ref={holdButton}
      type="button"
      onPointerDown={start}
      onPointerUp={release}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onBlur={() => {
        spaceDown.current = false;
        cancel();
      }}
      onClick={(e) => {
        // Screen readers in browse mode send a bare click (detail 0) with no key or pointer events.
        if (e.detail === 0) setConfirming(true);
      }}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (!e.repeat) setConfirming(true);
        } else if (e.key === ' ') {
          e.preventDefault();
          spaceDown.current = !e.repeat || spaceDown.current;
        }
      }}
      onKeyUp={(e) => {
        if (e.key === ' ' && spaceDown.current) {
          spaceDown.current = false;
          setConfirming(true);
        }
      }}
      className={`relative flex min-h-12 min-w-0 flex-1 touch-manipulation items-center justify-center gap-2 rounded-full border border-control bg-fg/3 px-3 text-xs leading-tight text-ink select-none hover:bg-fg/5 ${FOCUS}`}
    >
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0 -rotate-90">
        <circle cx="12" cy="12" r="9" fill="none" strokeWidth="2" className="stroke-fg/15" />
        <motion.circle
          cx="12"
          cy="12"
          r="9"
          fill="none"
          strokeWidth="2"
          strokeLinecap="round"
          className="stroke-accent"
          style={{ pathLength: ring }}
        />
      </svg>
      <span className="whitespace-nowrap">
        {label}
        <span className="sr-only"> on {name}</span>
      </span>
    </button>
  );
}
