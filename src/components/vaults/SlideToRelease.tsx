import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion';
import { Lock } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { announceBlocked, useCan } from '../../hooks/useCan';
import { formatMoney, type Cents } from '../../lib/money';
import { springs } from '../../motion/springs';
import { BLOCKED_EDGE } from '../ui/blocked';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent';
const KNOB_PX = 44;
const INSET_PX = 4;
/** Released past this share of the track, the slide breaks the seal; short of it, the knob springs back. */
export const RELEASE_AT = 0.85;
/** Pointer movement under this many pixels is a tap, which opens the confirm (WCAG 2.5.7). */
const TAP_SLOP_PX = 4;

interface SlideToReleaseProps {
  /** Vault name: the hidden end of the label and the confirm's group name. */
  name: string;
  /** Free cash the seal keeps out of safe to spend. */
  releaseCents: Cents;
  /** True only when the person just sealed this vault: the seal presses into the track. */
  stamp: boolean;
  onComplete(): void;
}

/**
 * A sealed vault's control. Drag the seal along the track to release its free cash. A tap, Enter,
 * Space or an assistive-tech click opens an inline confirm, so breaking a seal never needs a drag.
 */
export function SlideToRelease({ name, releaseCents, stamp, onComplete }: SlideToReleaseProps) {
  const [confirming, setConfirming] = useState(false);
  const can = useCan('vaults');
  const reduce = useReducedMotion();
  const x = useMotionValue(0);
  const travel = useRef(0);
  const drag = useRef<{ startX: number; from: number; moved: boolean } | null>(null);
  const swallowClick = useRef(false);
  const restoreFocus = useRef(false);
  const track = useRef<HTMLButtonElement>(null);
  const knob = useRef<HTMLSpanElement>(null);
  const breakButton = useRef<HTMLButtonElement>(null);
  const wash = useTransform(x, (v) => v + KNOB_PX + INSET_PX * 2);
  const labelFade = useTransform(x, (v) => (travel.current > 0 ? Math.max(0, 1 - v / (travel.current * 0.6)) : 1));

  useEffect(() => {
    if (confirming) breakButton.current?.focus();
    else if (restoreFocus.current) {
      restoreFocus.current = false;
      track.current?.focus();
    }
  }, [confirming]);

  const springBack = () => animate(x, 0, reduce ? { duration: 0.15, ease: 'easeOut' } : springs.snappy);

  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    // A touch drag sends no click, so a flag left by the last drag must not eat this press.
    swallowClick.current = false;
    // A blocked seal never moves; the click that follows says why.
    if (!can || (e.pointerType === 'mouse' && e.button !== 0) || !knob.current?.contains(e.target as Node)) return;
    travel.current = Math.max(0, e.currentTarget.getBoundingClientRect().width - KNOB_PX - INSET_PX * 2);
    drag.current = { startX: e.clientX, from: x.get(), moved: false };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    if (Math.abs(dx) > TAP_SLOP_PX) d.moved = true;
    if (d.moved) x.set(Math.min(travel.current, Math.max(0, d.from + dx)));
  };

  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return; // A tap: the click that follows opens the confirm.
    swallowClick.current = true;
    if (travel.current > 0 && x.get() / travel.current >= RELEASE_AT) {
      animate(x, travel.current, { duration: reduce ? 0 : 0.12, ease: 'easeOut' });
      onComplete();
    } else springBack();
  };

  const onPointerCancel = () => {
    drag.current = null;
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
          aria-disabled={!can || undefined}
          onClick={can ? onComplete : () => announceBlocked('vaults')}
          className={`min-h-12 min-w-0 flex-1 rounded-full bg-accent-fill px-2 text-xs leading-tight font-semibold whitespace-nowrap text-on-accent ${BLOCKED_EDGE} ${FOCUS}`}
        >
          Break seal
        </button>
        <button
          type="button"
          onClick={closeConfirm}
          className={`min-h-12 min-w-0 flex-1 rounded-full border border-control px-2 text-xs leading-tight whitespace-nowrap text-ink hover:bg-fg/6 ${FOCUS}`}
        >
          Keep sealed
        </button>
      </div>
    );
  }

  return (
    <button
      ref={track}
      type="button"
      data-release
      aria-disabled={!can || undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onKeyDown={() => {
        swallowClick.current = false; // Enter and Space click from the keyboard, never after a drag.
      }}
      onClick={() => {
        if (swallowClick.current) {
          swallowClick.current = false;
          return;
        }
        if (!can) return announceBlocked('vaults');
        setConfirming(true);
      }}
      onContextMenu={(e) => e.preventDefault()}
      style={{ boxShadow: 'var(--plate-shadow)' }}
      className={`group/release relative flex h-[52px] min-w-0 flex-1 items-center overflow-hidden rounded-full bg-plate text-left select-none forced-colors:border aria-disabled:cursor-not-allowed ${FOCUS}`}
    >
      <motion.span aria-hidden="true" style={{ width: wash }} className="absolute inset-y-0 left-0 rounded-full bg-accent-fill/15" />
      <motion.span style={{ opacity: labelFade }} className="relative ml-[60px] flex min-w-0 flex-col pr-3 leading-tight">
        <span className="truncate text-xs text-muted">{releaseCents > 0 ? 'Slide to release' : 'Slide to break seal'}</span>{' '}
        {releaseCents > 0 && (
          <span className="truncate font-mono text-[13px] text-ink tnum group-aria-disabled/release:text-muted">{formatMoney(releaseCents)}</span>
        )}
        <span className="sr-only">{releaseCents > 0 ? ` from ${name}` : `on ${name}`}</span>
      </motion.span>
      {/* The wrapper is the scroll moment's GSAP handle; Framer Motion moves only the knob inside it (P5). */}
      <span data-anim="seal" className="absolute top-1 left-1 size-11">
        {/* The accent rim keeps the knob 3:1 or more against the plate in both themes (WCAG 1.4.11) and survives forced colours. */}
        <motion.span
          ref={knob}
          data-knob
          initial={stamp && !reduce ? { scale: 1.35 } : false}
          animate={{ scale: 1 }}
          transition={springs.bouncy}
          style={{ x }}
          className="grid size-11 cursor-grab touch-none place-items-center rounded-full border border-accent bg-accent-fill text-on-accent active:cursor-grabbing group-aria-disabled/release:cursor-not-allowed group-aria-disabled/release:border-fg/15 group-aria-disabled/release:bg-plate group-aria-disabled/release:text-muted"
        >
          <Lock size={16} strokeWidth={1.5} aria-hidden="true" />
        </motion.span>
        {stamp && !reduce && (
          <motion.span
            aria-hidden="true"
            initial={{ scale: 1, opacity: 0.7 }}
            animate={{ scale: 1.8, opacity: 0 }}
            transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-none absolute inset-0 rounded-full border-2 border-accent"
          />
        )}
      </span>
    </button>
  );
}
