import { animate, motion, useMotionValue, useReducedMotion } from 'framer-motion';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { ALLOCATION_STEP_CENTS } from '../../lib/finance';
import { announceBlocked, useCan } from '../../hooks/useCan';
import { formatMoney, type Cents } from '../../lib/money';
import { springs } from '../../motion/springs';

interface AllocationSliderProps {
  label: string;
  valueCents: Cents;
  /** Full track width. */
  maxCents: Cents;
  /** Travel stops here; the track beyond it is hatched. Floored to a whole step. */
  limitCents: Cents;
  onChange(cents: Cents): void;
  /** Id of the thumb, so a form can focus it. */
  id?: string;
  describedBy?: string;
  invalid?: boolean;
  /** At the limit, the person tried to go higher: a drag or tap past it, or ArrowRight/ArrowUp/PageUp/End there. */
  onPastLimit?(): void;
}

const STEP = ALLOCATION_STEP_CENTS;
const BIG_STEP = STEP * 10;
const TICKS = 11;
const OVERSHOOT_PX = 14;
const RESISTANCE = 0.3;
const FLASH_MS = 180;
/** A tick flashes at most three times a second. */
const FLASH_GAP_MS = 340;
/** A pointer this far past the limit counts as an attempt to go higher. */
const PAST_PX = 6;
/** A touch on the track moves under this many px to count as a tap. */
const SLOP_PX = 8;
const HATCH = 'repeating-linear-gradient(135deg, color-mix(in srgb, var(--muted) 55%, transparent) 0 2px, transparent 2px 6px)';

const snap = (cents: Cents) => Math.round(cents / STEP) * STEP;

function Tick({ left, flash }: { left: number; flash: number }) {
  const [lit, setLit] = useState(false);
  useEffect(() => {
    if (!flash) return;
    setLit(true);
    const t = setTimeout(() => setLit(false), FLASH_MS);
    return () => clearTimeout(t);
  }, [flash]);
  return (
    <motion.span
      aria-hidden="true"
      className={`absolute top-[calc(50%+9px)] h-2 w-0.5 rounded-full transition-colors duration-150 ${lit ? 'bg-accent' : 'bg-fg/25'}`}
      style={{ left: `calc(${left}% - 1px)` }}
      animate={{ scale: lit ? 1.6 : 1 }}
      transition={springs.bouncy}
    />
  );
}

/**
 * Custom slider: tap anywhere on the track to set a value (no drag needed), drag to scrub, or use the keys.
 * A touch on the track becomes a tap (under 8 px of travel), a drag (mostly sideways) or a scroll of the sheet (mostly vertical).
 * Grabbing the thumb keeps the value; dragging it adds the pointer's travel.
 * Values snap to Rs 1,000 and never pass `limitCents`; a drag past it stretches the thumb up to 14 px, then springs back.
 */
export function AllocationSlider({ label, valueCents, maxCents, limitCents, onChange, id, describedBy, invalid, onPastLimit }: AllocationSliderProps) {
  const labelId = useId();
  const can = useCan('goals');
  const rail = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLDivElement>(null);
  const over = useMotionValue(0);
  const reduce = useReducedMotion();
  const dragging = useRef(false);
  const pending = useRef<{ id: number; x: number; y: number } | null>(null);
  /** Pointer x minus thumb centre at the start of a thumb drag; 0 for a track drag. */
  const grab = useRef(0);
  /** The pointer went past the limit during this press; reported on release. */
  const pushedPast = useRef(false);

  const limit = Math.max(0, Math.floor(Math.min(limitCents, maxCents) / STEP) * STEP);
  const value = Math.min(limit, Math.max(0, valueCents));
  const pct = (c: Cents) => (maxCents > 0 ? (c / maxCents) * 100 : 0);
  const valuePct = pct(value);
  const limitPct = pct(limit);
  const valueText = `${formatMoney(value)} a month`;

  // Ticks the value lands on or passes flash, buzz once, and rest.
  const [flashes, setFlashes] = useState<number[]>(() => Array(TICKS).fill(0));
  const lastFlash = useRef<number[]>(Array(TICKS).fill(0));
  const prev = useRef(value);
  useEffect(() => {
    const from = prev.current;
    prev.current = value;
    if (from === value || maxCents <= 0) return;
    const now = performance.now();
    const hit: number[] = [];
    for (let i = 0; i < TICKS; i++) {
      const t = (maxCents * i) / (TICKS - 1);
      const crossed = value > from ? t > from && t <= value : t < from && t >= value;
      if (crossed && now - (lastFlash.current[i] ?? 0) >= FLASH_GAP_MS) hit.push(i);
    }
    if (!hit.length) return;
    for (const i of hit) lastFlash.current[i] = now;
    setFlashes((f) => f.map((n, i) => (hit.includes(i) ? n + 1 : n)));
    navigator.vibrate?.(4);
  }, [value, maxCents]);

  const commit = (cents: Cents) => {
    const next = Math.min(limit, Math.max(0, snap(cents)));
    if (can && next !== value) onChange(next);
  };

  const fromPointer = (clientX: number) => {
    const r = rail.current?.getBoundingClientRect();
    if (!r || r.width === 0) return;
    const ratio = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    commit(ratio * maxCents);
    const limitX = r.left + (limitPct / 100) * r.width;
    if (clientX > limitX + PAST_PX) pushedPast.current = true;
    over.set(clientX > limitX ? Math.min(OVERSHOOT_PX, (clientX - limitX) * RESISTANCE) : 0);
  };

  const reportPast = () => {
    if (!pushedPast.current) return;
    pushedPast.current = false;
    onPastLimit?.();
  };

  const settle = () => {
    if (reduce) over.set(0);
    else animate(over, 0, springs.bouncy);
  };

  const release = () => {
    if (!dragging.current) return;
    dragging.current = false;
    settle();
    reportPast();
  };

  // A track drag sets the value under the pointer at once. A thumb drag changes nothing until the pointer moves,
  // then follows the pointer's travel from where it grabbed the thumb.
  const beginDrag = (el: HTMLDivElement, pointerId: number, clientX: number, onThumb: boolean) => {
    thumb.current?.focus({ preventScroll: true });
    pushedPast.current = false;
    el.setPointerCapture(pointerId);
    dragging.current = true;
    const r = rail.current?.getBoundingClientRect();
    grab.current = onThumb && r ? clientX - (r.left + (valuePct / 100) * r.width) : 0;
    if (!onThumb) fromPointer(clientX);
  };

  /** A press on a blocked slider moves nothing: focus goes to the thumb and the reason is announced. */
  const blockedPress = () => {
    thumb.current?.focus({ preventScroll: true });
    announceBlocked('goals');
  };

  // preventDefault stops compatibility mouse events (and their focus change); scrolling follows touch-action alone.
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const onThumb = e.target === thumb.current;
    // A touch on the track may start a scroll of the sheet, so it commits nothing yet. The thumb (touch-none) drags at once.
    if (e.pointerType === 'touch' && !onThumb) {
      pending.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      return;
    }
    if (!can) return blockedPress();
    beginDrag(e.currentTarget, e.pointerId, e.clientX, onThumb);
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const p = pending.current;
    if (p && p.id === e.pointerId) {
      const dx = Math.abs(e.clientX - p.x);
      const dy = Math.abs(e.clientY - p.y);
      if (dx > SLOP_PX && dx > dy) {
        pending.current = null;
        if (!can) return blockedPress();
        beginDrag(e.currentTarget, e.pointerId, e.clientX, false);
      } else if (dy > SLOP_PX) {
        pending.current = null; // a scroll: the sheet keeps it
      }
      return;
    }
    if (dragging.current) fromPointer(e.clientX - grab.current);
  };

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const p = pending.current;
    if (p && p.id === e.pointerId) {
      pending.current = null;
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) <= SLOP_PX) {
        if (!can) return blockedPress();
        thumb.current?.focus({ preventScroll: true });
        pushedPast.current = false;
        fromPointer(p.x);
        settle();
        reportPast();
      }
      return;
    }
    release();
  };

  const onPointerCancel = () => {
    pending.current = null;
    release();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const big = e.shiftKey ? BIG_STEP : STEP;
    const moves: Record<string, Cents> = {
      ArrowRight: value + big,
      ArrowUp: value + big,
      ArrowLeft: value - big,
      ArrowDown: value - big,
      PageUp: value + BIG_STEP,
      PageDown: value - BIG_STEP,
      Home: 0,
      End: limit,
    };
    const next = moves[e.key];
    if (next === undefined) return;
    e.preventDefault();
    if (!can) {
      if (!e.repeat) announceBlocked('goals');
      return;
    }
    if (value >= limit && next >= limit && ['ArrowRight', 'ArrowUp', 'PageUp', 'End'].includes(e.key)) {
      // A held key scrubbing up to the limit stops there; only a fresh press asks to go higher.
      if (!e.repeat) onPastLimit?.();
      return;
    }
    commit(next);
  };

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span id={labelId} className="text-sm text-ink">
          {label}
        </span>
        <span aria-hidden="true" className={`font-mono text-sm tnum ${can ? 'text-ink' : 'text-muted'}`}>
          {valueText}
        </span>
      </div>
      <div
        data-track
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        // A child's implicit touch capture moves to the track when a drag starts; only the track's own loss ends the drag.
        onLostPointerCapture={(e) => e.target === e.currentTarget && release()}
        className={`relative h-11 touch-pan-y px-3 select-none ${can ? 'cursor-pointer' : 'cursor-not-allowed'}`}
      >
        <div ref={rail} data-rail className="absolute inset-x-3 top-1/2 h-2 -translate-y-1/2 rounded-full bg-fg/10">
          {limit < maxCents && (
            <div
              aria-hidden="true"
              className="absolute inset-y-0 right-0 rounded-r-full bg-fg/5"
              style={{ left: `${limitPct}%`, backgroundImage: HATCH }}
            />
          )}
          <div aria-hidden="true" className={`absolute inset-y-0 left-0 rounded-full ${can ? 'bg-accent' : 'bg-muted'}`} style={{ width: `${valuePct}%` }} />
        </div>
        <div aria-hidden="true" className="absolute inset-x-3 inset-y-0">
          {flashes.map((n, i) => (
            <Tick key={i} left={(i / (TICKS - 1)) * 100} flash={n} />
          ))}
        </div>
        <div className="pointer-events-none absolute inset-x-3 inset-y-0">
          <motion.div className="absolute top-1/2 -mt-3 size-6" style={{ left: `calc(${valuePct}% - 12px)`, x: over }}>
            <div
              ref={thumb}
              id={id}
              role="slider"
              tabIndex={0}
              aria-labelledby={labelId}
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
              aria-disabled={!can || undefined}
              aria-valuemin={0}
              aria-valuemax={limit}
              aria-valuenow={value}
              aria-valuetext={valueText}
              onKeyDown={onKeyDown}
              className="pointer-events-auto size-6 touch-none rounded-full bg-surface shadow-md ring-2 ring-accent aria-disabled:ring-fg/15 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent"
            />
          </motion.div>
        </div>
      </div>
    </div>
  );
}
