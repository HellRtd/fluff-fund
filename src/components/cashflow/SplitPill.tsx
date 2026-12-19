import { Minus, Plus } from 'lucide-react';
import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { ALLOCATION_STEP_CENTS } from '../../lib/finance';
import { announceBlocked, useCan } from '../../hooks/useCan';
import { formatMoney, type Cents } from '../../lib/money';

export type AdjustKind = 'drag' | 'key' | 'button';

interface SplitPillProps {
  /** Id of the visible node label that names the slider. */
  labelId: string;
  /** Sentence-case name for the step buttons' hidden text, e.g. "discretionary buffer". */
  name: string;
  /** The pill's visible figure, e.g. "11.2%". */
  display: string;
  valueCents: Cents;
  minCents: Cents;
  maxCents: Cents;
  valueText: string;
  /** Asks for a value in this pill's own units; the owner clamps and snaps. */
  onChange(cents: Cents): void;
  onStart(kind: AdjustKind): void;
  onRelease(): void;
}

const STEP = ALLOCATION_STEP_CENTS;
const BIG_STEP = STEP * 10;
/** Pointer drag: 1 px moves Rs 500. */
const CENTS_PER_PX = 50000;
/** A touch moves under this many px to count as a tap (the drawer slider's slop). */
const SLOP_PX = 8;

const RING = 'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent';

/**
 * A draggable percentage pill (role="slider") flanked by 32 px − and + buttons with 44 px hit areas.
 * Dragging adds the pointer's travel to the value at grab time, so a grab never jumps. A touch waits for 8 px of
 * mostly sideways travel before it drags; mostly vertical travel scrolls the page. A tap only focuses the pill.
 */
export function SplitPill({ labelId, name, display, valueCents, minCents, maxCents, valueText, onChange, onStart, onRelease }: SplitPillProps) {
  const can = useCan('goals');
  const pill = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; value: Cents } | null>(null);
  const pending = useRef<{ id: number; x: number; y: number } | null>(null);
  const stepping = useRef(false);

  const begin = (el: HTMLDivElement, pointerId: number, clientX: number) => {
    el.setPointerCapture(pointerId);
    drag.current = { x: clientX, value: valueCents };
    onStart('drag');
  };

  const end = () => {
    if (!drag.current) return;
    drag.current = null;
    onRelease();
  };

  // preventDefault stops compatibility mouse events (and their focus change); scrolling follows touch-action alone.
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    pill.current?.focus({ preventScroll: true });
    if (e.pointerType === 'touch') {
      pending.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      return;
    }
    if (!can) return announceBlocked('goals');
    begin(e.currentTarget, e.pointerId, e.clientX);
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const p = pending.current;
    if (p && p.id === e.pointerId) {
      const dx = Math.abs(e.clientX - p.x);
      const dy = Math.abs(e.clientY - p.y);
      if (dx > SLOP_PX && dx > dy) {
        pending.current = null;
        if (!can) return announceBlocked('goals');
        begin(e.currentTarget, e.pointerId, p.x);
      } else if (dy > SLOP_PX) {
        pending.current = null; // a scroll: the page keeps it
        return;
      } else return;
    }
    const d = drag.current;
    if (d) onChange(d.value + (e.clientX - d.x) * CENTS_PER_PX);
  };

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (pending.current?.id === e.pointerId) {
      pending.current = null;
      // A tap only focuses the pill. On a blocked pill it also says why.
      if (!can) announceBlocked('goals');
      return;
    }
    end();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? BIG_STEP : STEP;
    const moves: Record<string, Cents> = {
      ArrowRight: valueCents + step,
      ArrowUp: valueCents + step,
      ArrowLeft: valueCents - step,
      ArrowDown: valueCents - step,
      PageUp: valueCents + BIG_STEP,
      PageDown: valueCents - BIG_STEP,
      Home: minCents,
      End: maxCents,
    };
    const next = moves[e.key];
    if (next === undefined) return;
    e.preventDefault();
    if (!can) {
      if (!e.repeat) announceBlocked('goals');
      return;
    }
    if (!stepping.current) {
      stepping.current = true;
      onStart('key');
    }
    onChange(Math.min(maxCents, Math.max(minCents, next)));
  };

  const onKeyUp = () => {
    if (!stepping.current) return;
    stepping.current = false;
    onRelease();
  };

  const stepBy = (delta: Cents) => {
    const next = Math.min(maxCents, Math.max(minCents, valueCents + delta));
    if (next === valueCents) return;
    onStart('button');
    onChange(next);
    onRelease();
  };

  const atMin = valueCents <= minCents;
  const atMax = valueCents >= maxCents;
  const stepButton = (dir: -1 | 1, disabled: boolean) => (
    <button
      type="button"
      aria-disabled={disabled || undefined}
      onClick={() => (!can ? announceBlocked('goals') : !disabled && stepBy(dir * STEP))}
      className={`group/step grid size-11 flex-none place-items-center rounded-full ${RING} aria-disabled:cursor-not-allowed`}
    >
      <span className="grid size-8 place-items-center rounded-full border border-control text-ink group-hover/step:bg-fg/6 group-aria-disabled/step:border-fg/15 group-aria-disabled/step:text-muted group-aria-disabled/step:group-hover/step:bg-transparent">
        {dir < 0 ? <Minus size={14} strokeWidth={1.5} aria-hidden="true" /> : <Plus size={14} strokeWidth={1.5} aria-hidden="true" />}
      </span>
      <span className="sr-only">
        {dir < 0 ? 'Lower' : 'Raise'} {name} by {formatMoney(STEP)}
      </span>
    </button>
  );

  return (
    <div className="flex items-center gap-0.5">
      {stepButton(-1, atMin || !can)}
      <div
        ref={pill}
        role="slider"
        tabIndex={0}
        aria-labelledby={labelId}
        aria-valuemin={minCents}
        aria-valuemax={maxCents}
        aria-valuenow={valueCents}
        aria-valuetext={valueText}
        aria-orientation="horizontal"
        aria-disabled={!can || undefined}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onBlur={onKeyUp}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          pending.current = null;
          end();
        }}
        onLostPointerCapture={end}
        className={`flex h-11 min-w-[72px] aria-disabled:cursor-not-allowed aria-disabled:border-fg/15 aria-disabled:text-muted aria-disabled:hover:bg-transparent cursor-ew-resize touch-pan-y items-center justify-center rounded-full border border-control bg-surface px-3 font-mono text-sm text-ink tnum select-none hover:bg-fg/6 ${RING}`}
      >
        {display}
      </div>
      {stepButton(1, atMax || !can)}
    </div>
  );
}
