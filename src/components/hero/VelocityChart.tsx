import { motion, useReducedMotion, useSpring, useTransform } from 'framer-motion';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { addDays, DAYS_PER_MONTH, formatDate, formatMonthLabel } from '../../lib/dates';
import { formatCompact, formatMoney } from '../../lib/money';
import { monotonePath, projectedTotalAt, projectionSeries } from '../../lib/projection';
import type { Model } from '../../lib/types';
import { springs } from '../../motion/springs';
import { appStore } from '../../state/store';
import { useToday } from '../../state/clock';

const STEP = 50000000; // y-axis rounds to Rs 500,000
const SNAP_PX = 24;
const CROSSHAIR = { stiffness: springs.snappy.stiffness, damping: springs.snappy.damping };
const pct = (f: number) => `${(f * 100).toFixed(3)}%`;

export function VelocityChart({ model }: { model: Model }) {
  const ids = useId();
  const helpId = `${ids}-help`;
  const listId = `${ids}-list`;
  const reduce = useReducedMotion();
  const now = useToday();
  // Same rule as finance etaDate: a goal funded part-way through a day is funded by its end.
  const dateAt = (day: number) => addDays(now, Math.ceil(day));

  const { horizonDays, points, markers } = useMemo(() => projectionSeries(model), [model]);
  const first = points[0]!.cents;
  const last = points[points.length - 1]!.cents;
  const yMin = Math.floor((first * 0.85) / STEP) * STEP;
  const yMax = Math.max(yMin + STEP, Math.ceil((last * 1.08) / STEP) * STEP);
  const fx = (day: number) => day / horizonDays;
  const fy = (cents: number) => 1 - (cents - yMin) / (yMax - yMin);

  const line = monotonePath(points.map((p) => [fx(p.day) * 1000, fy(p.cents) * 300] as [number, number]));
  const area = `${line} L1000,300 L0,300 Z`;

  const grid = [0.25, 0.5, 0.75].map((f) => ({ f, label: formatCompact(yMax - f * (yMax - yMin)) }));
  const months: { f: number; label: string; even: boolean }[] = [];
  for (let k = 1; k * 3 * DAYS_PER_MONTH < horizonDays * 0.97; k++) {
    const day = k * 3 * DAYS_PER_MONTH;
    months.push({ f: fx(day), label: formatMonthLabel(dateAt(day)), even: k % 2 === 0 });
  }

  const restDay = markers.find((m) => m.goalId === model.primaryGoalId)?.day ?? horizonDays * 0.3;
  const [hoverDay, setHoverDay] = useState<number | null>(null);
  const [tipHidden, setTipHidden] = useState(false);
  const speak = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(speak.current), []);
  const [pointerInside, setPointerInside] = useState(false);
  // Below md the resting tooltip would cover most markers, so it waits for a tap or a key.
  const [engaged, setEngaged] = useState(false);
  const day = Math.min(hoverDay ?? restDay, horizonDays);
  const onMarker = markers.find((m) => Math.abs(m.day - day) < 0.5);
  const value = projectedTotalAt(model, day);

  // The crosshair glides on a spring; the tooltip text jumps straight to the snapped point.
  const target = fx(day);
  const x = useSpring(target, CROSSHAIR);
  useEffect(() => {
    if (reduce) x.jump(target);
    else x.set(target);
  }, [x, target, reduce]);
  // Transforms read the latest render through a ref, so a model change never leaves a stale closure.
  const latest = useRef({ model, horizonDays, fy, flip: false });
  latest.current = { model, horizonDays, fy, flip: target > 0.62 };
  const left = useTransform(x, pct);
  const dotTop = useTransform(x, (f) => {
    const l = latest.current;
    return pct(l.fy(projectedTotalAt(l.model, f * l.horizonDays)));
  });
  const tipLeft = useTransform(x, (f) =>
    latest.current.flip
      ? `clamp(0px, calc(${pct(f)} - 28px - var(--tip-w)), calc(100% - var(--tip-w)))`
      : `clamp(0px, calc(${pct(f)} + 28px), calc(100% - var(--tip-w)))`,
  );
  const tipTop = useTransform(dotTop, (t) => `max(0px, calc(${t} - 112px))`);

  // Esc hides the tooltip while the pointer rests on the chart without focus (WCAG 1.4.13).
  useEffect(() => {
    if (!pointerInside) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setTipHidden(true);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [pointerInside]);

  // Axis labels give way to goal labels: any that overlaps one is hidden (the tooltip still reads values).
  const chart = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = chart.current;
    if (!el) return;
    const resolve = () => {
      // Measure goal labels at rest: the opening scales their marker wrappers up from 0.
      const wraps = [...el.querySelectorAll<HTMLElement>('[data-anim="marker"]')];
      const held = wraps.map((w) => w.style.transform);
      wraps.forEach((w) => (w.style.transform = 'none'));
      const goals = [...el.querySelectorAll('[data-goal-label]')].map((n) => n.getBoundingClientRect());
      wraps.forEach((w, i) => (w.style.transform = held[i] ?? ''));
      for (const node of el.querySelectorAll<HTMLElement>('[data-axis-label]')) {
        node.style.visibility = '';
        const a = node.getBoundingClientRect();
        const hit = goals.some((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom);
        node.style.visibility = hit ? 'hidden' : '';
      }
    };
    const observer = new ResizeObserver(resolve);
    observer.observe(el);
    const settle = setTimeout(resolve, 900); // after the marker springs land
    return () => {
      observer.disconnect();
      clearTimeout(settle);
    };
  }, [markers]);

  const scrub = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (r.width === 0) return;
    const px = Math.max(0, Math.min(r.width, e.clientX - r.left));
    let best: (typeof markers)[number] | undefined;
    for (const m of markers) {
      const d = Math.abs(fx(m.day) * r.width - px);
      if (d < SNAP_PX && (!best || d < Math.abs(fx(best.day) * r.width - px))) best = m;
    }
    const sample = points[Math.round((px / r.width) * (points.length - 1))]!;
    setHoverDay(best ? best.day : sample.day);
    setEngaged(true);
  };

  const stepTo = (m: (typeof markers)[number]) => {
    setHoverDay(m.day);
    setTipHidden(false);
    setEngaged(true);
    // The page has one live region (the Announcer); stepping waits 400 ms so held arrows speak only where they stop.
    clearTimeout(speak.current);
    speak.current = setTimeout(
      () => appStore.getState().announce(`${formatDate(dateAt(m.day))}: ${formatMoney(m.cents)}, ${m.label} fully funded`),
      400,
    );
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      setTipHidden(true);
      return;
    }
    if (!markers.length) return;
    const at = markers.findIndex((m) => Math.abs(m.day - day) < 0.5);
    let next: (typeof markers)[number] | undefined;
    if (e.key === 'Home') next = markers[0];
    else if (e.key === 'End') next = markers[markers.length - 1];
    else if (e.key === 'ArrowRight')
      next = at >= 0 ? markers[Math.min(markers.length - 1, at + 1)] : (markers.find((m) => m.day > day) ?? markers[markers.length - 1]);
    else if (e.key === 'ArrowLeft')
      next = at >= 0 ? markers[Math.max(0, at - 1)] : ([...markers].reverse().find((m) => m.day < day) ?? markers[0]);
    else return;
    e.preventDefault();
    if (next) stepTo(next);
  };

  const months0 = Math.round(horizonDays / DAYS_PER_MONTH);
  const summary =
    last > first
      ? `Projected savings rising from ${formatMoney(first)} to ${formatMoney(last)} over ${months0} months`
      : `Projected savings holding at ${formatMoney(first)} over ${months0} months`;

  return (
    <div className="mt-8 md:mt-11">
      <div
        ref={chart}
        tabIndex={0}
        role="group"
        aria-label={summary}
        aria-describedby={`${helpId} ${listId}`}
        onKeyDown={onKeyDown}
        onPointerDown={scrub}
        onPointerMove={scrub}
        onPointerEnter={() => {
          setPointerInside(true);
          // A tooltip dismissed with Esc returns only on a fresh entry (WCAG 1.4.13).
          setTipHidden(false);
        }}
        onPointerLeave={(e) => {
          setPointerInside(false);
          // A tap keeps its reading; a mouse leaving returns the crosshair to rest.
          if (e.pointerType === 'mouse') setHoverDay(null);
        }}
        className="relative h-[220px] cursor-crosshair [--tip-w:168px] md:[--tip-w:200px] touch-pan-y rounded-xl select-none focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent lg:h-[300px]"
      >
        <p id={helpId} className="sr-only">
          Use the left and right arrow keys to step through goal milestones.
        </p>
        <ul id={listId} className="sr-only">
          {markers.length ? (
            markers.map((m) => (
              <li key={m.goalId}>
                {m.label} fully funded by {formatDate(dateAt(m.day))}
              </li>
            ))
          ) : (
            <li>No goal has a funding date yet.</li>
          )}
        </ul>

        {grid.map((g) => (
          <div key={g.f} className="absolute inset-x-0 border-t border-dashed border-fg/8" style={{ top: pct(g.f) }}>
            <span data-axis-label className="absolute top-1 right-0 font-mono text-[10px] text-muted tnum">
              {g.label}
            </span>
          </div>
        ))}

        <svg
          viewBox="0 0 1000 300"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="absolute inset-0 size-full overflow-visible"
        >
          <motion.path
            data-anim="curve-area"
            className="fill-accent"
            fillOpacity={0.06}
            initial={false}
            animate={{ d: area }}
            transition={springs.soft}
          />
          <motion.path
            data-anim="curve-line"
            // vector-effect as CSS, not an attribute: DrawSVG then measures the plain user length
            // (no non-uniform-scale warning) and the opening fits the dash to the screen itself.
            className="stroke-accent [vector-effect:non-scaling-stroke]"
            fill="none"
            strokeWidth={2.2}
            strokeLinecap="round"
            initial={false}
            animate={{ d: line }}
            transition={springs.soft}
          />
        </svg>

        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute -top-2 bottom-0 w-px bg-linear-to-b from-fg/0 via-fg/55 via-30% to-fg/10"
          style={{ left }}
        />
        {markers.map((m, i) => (
          <motion.div
            key={m.goalId}
            className="absolute size-0"
            initial={false}
            animate={{ left: pct(fx(m.day)), top: pct(fy(m.cents)) }}
            transition={springs.soft}
          >
            {/* Framer Motion moves the anchor; GSAP scales this plain wrapper in the opening. */}
            <div data-anim="marker" data-x={fx(m.day).toFixed(4)} className="absolute top-0 left-0 size-0">
              <span className="absolute top-0 left-0 size-[11px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] border-accent bg-surface" />
              <span
                data-goal-label
                className={`absolute left-0 -translate-x-1/2 text-[11px] whitespace-nowrap text-muted ${i % 2 ? 'top-3' : '-top-7'}`}
              >
                {m.label}
              </span>
            </div>
          </motion.div>
        ))}

        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute size-[13px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink shadow-[0_0_0_6px_color-mix(in_srgb,var(--fg)_12%,transparent)]"
          style={{ left, top: dotTop }}
        />
        {!tipHidden && (
          <motion.div
            aria-hidden="true"
            className={`pointer-events-none absolute w-(--tip-w) rounded-2xl ${engaged ? '' : 'max-md:hidden'} border border-fg/12 bg-glass px-3 py-2.5 backdrop-blur-md md:px-3.5 md:py-3`}
            style={{ left: tipLeft, top: tipTop }}
          >
            <div className="font-mono text-[11px] text-muted tnum">{formatDate(dateAt(day))}</div>
            <div className="mt-1 font-mono text-base tnum md:text-lg">{formatMoney(value)}</div>
            {onMarker && <div className="mt-1.5 text-xs text-accent">{onMarker.label} fully funded</div>}
          </motion.div>
        )}
      </div>

      <div aria-hidden="true" className="relative mt-3 h-[18px]">
        {months.map((mo) => (
          <span
            key={mo.label}
            className={`absolute -translate-x-1/2 font-mono text-[10px] whitespace-nowrap text-muted tnum ${mo.even ? '' : 'max-md:hidden'}`}
            style={{ left: pct(mo.f) }}
          >
            {mo.label}
          </span>
        ))}
      </div>
    </div>
  );
}
