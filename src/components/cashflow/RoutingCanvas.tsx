import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Lock, Star } from 'lucide-react';
import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { formatDate } from '../../lib/dates';
import { formatMoney, type Cents } from '../../lib/money';
import { bezierPath, formatPercent, maxDiscretionaryCents, pulseCount, routeSplits } from '../../lib/router';
import type { AppState, GoalModel } from '../../lib/types';
import { springs } from '../../motion/springs';
import { useCan } from '../../hooks/useCan';
import { appStore, useApp, useModel } from '../../state/store';
import { today } from '../../state/clock';
import { modelFor } from '../../state/model';
import { Card } from '../ui/Card';
import { SplitPill, type AdjustKind } from './SplitPill';

type Box = { l: number; t: number; r: number; b: number };
type Geometry = { w: number; h: number; boxes: Record<string, Box> };

const MD = '(min-width: 48rem)';
const EDGE_STROKE = 'color-mix(in srgb, var(--fg) 14%, transparent)';
const STROKE_MIN = 1.5;
const STROKE_MAX = 14;
/** Edge width: 1.5 px for nothing, 14 px for all of income. */
const strokeFor = (share: number) =>
  STROKE_MIN + (Number.isFinite(share) ? Math.min(1, Math.max(0, share)) : 0) * (STROKE_MAX - STROKE_MIN);
/** Gutter between stacked edges where they leave a node side by side. */
const EDGE_GAP = 2;

function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(query);
      mq.addEventListener('change', cb);
      return () => mq.removeEventListener('change', cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

const sameGeometry = (a: Geometry, b: Geometry) => JSON.stringify(a) === JSON.stringify(b);

const primaryOf = (state: AppState) => modelFor(state, today()).goals.find((g) => g.isPrimary) ?? null;

function deltaChip(days: number) {
  if (days > 0) return { text: `+${days} ${days === 1 ? 'day' : 'days'}`, cls: 'bg-fg/8 text-ink' };
  const n = -days;
  return { text: `${n} ${n === 1 ? 'day' : 'days'} sooner`, cls: 'bg-growth-soft text-growth' };
}

interface Edge {
  id: string;
  from: string;
  to: string;
  cents: Cents;
  width: number;
  /** Pulses run only on the money path to goals. */
  pulse: { count: number; tone: 'accent' | 'growth' } | null;
}

/**
 * Sequence-style routing canvas: income splits into essentials, the discretionary buffer and the goal pool, and the
 * pool feeds each unfunded goal. The buffer and pool pills share one value, `discretionaryBudgetCents`. Connectors
 * are measured from the node boxes; CSS keyframes run the pulses, so neither GSAP nor Framer touches the paths.
 */
export function RoutingCanvas() {
  const data = useApp((s) => s.data);
  const can = useCan('goals');
  const paused = useApp((s) => s.ui.livePaused);
  const model = useModel();
  const reduce = useReducedMotion();
  const wide = useMedia(MD);
  const axis: 'x' | 'y' = wide ? 'x' : 'y';

  const splits = routeSplits(data);
  const { incomeCents: income, essentialsCents: essentials, discretionaryCents: budget, goalPoolCents: pool } = splits;
  const maxBudget = maxDiscretionaryCents(data);
  const available = income - essentials;
  const goals = model.goals.filter((g) => !g.funded).sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));

  // Undo for the canvas: the budget as it stood when the page opened.
  const [startBudget, setStartBudget] = useState(() => appStore.getState().data.profile.discretionaryBudgetCents);
  // Reset demo data starts a new baseline: the budget as it stands after the reset.
  const resetId = useApp((s) => s.ui.resetId);
  const [baselineReset, setBaselineReset] = useState(resetId);
  if (baselineReset !== resetId) {
    setBaselineReset(resetId);
    setStartBudget(appStore.getState().data.profile.discretionaryBudgetCents);
  }

  // Delta chip: the primary's ETA at drag start.
  const [dragging, setDragging] = useState(false);
  const startRef = useRef<{ budget: Cents; etaDays: number | null }>({ budget, etaDays: null });

  const setBudget = (cents: Cents) => appStore.getState().setDiscretionaryBudget(cents);

  const onStart = (kind: AdjustKind) => {
    const state = appStore.getState().data;
    const p = primaryOf(state);
    startRef.current = { budget: state.profile.discretionaryBudgetCents, etaDays: p && Number.isFinite(p.etaDays) ? p.etaDays : null };
    if (kind === 'drag') setDragging(true);
  };

  const announceRoute = () => {
    const state = appStore.getState().data;
    const p = primaryOf(state);
    const head = `Goal pool ${formatMoney(routeSplits(state).goalPoolCents)} a month.`;
    if (!p) return appStore.getState().announce(head);
    const when = p.etaDate ? `now ${formatDate(p.etaDate)}` : 'has no date yet';
    appStore.getState().announce(`${head} ${p.goal.shortName} ${when}.`);
  };

  const onRelease = () => {
    setDragging(false);
    if (appStore.getState().data.profile.discretionaryBudgetCents !== startRef.current.budget) announceRoute();
  };

  const primary = goals.find((g) => g.isPrimary);
  const startEta = startRef.current.etaDays;
  const deltaDays =
    dragging && primary && startEta !== null && Number.isFinite(primary.etaDays) ? Math.round(primary.etaDays - startEta) : 0;

  // ---- Edges ----
  const edges: Edge[] = [
    { id: 'income-essentials', from: 'income', to: 'essentials', cents: essentials, width: strokeFor(essentials / income), pulse: null },
    { id: 'income-discretionary', from: 'income', to: 'discretionary', cents: budget, width: strokeFor(budget / income), pulse: null },
    {
      id: 'income-pool',
      from: 'income',
      to: 'pool',
      cents: pool,
      width: strokeFor(pool / income),
      pulse: { count: pulseCount(pool / income), tone: 'accent' },
    },
    ...goals.map<Edge>((g) => ({
      id: `pool-${g.goal.id}`,
      from: 'pool',
      to: `goal-${g.goal.id}`,
      cents: g.rateCents,
      width: strokeFor(g.rateCents / income),
      pulse: { count: pulseCount(pool > 0 ? g.rateCents / pool : 0), tone: 'growth' },
    })),
  ];

  // ---- Measurement ----
  const stage = useRef<HTMLDivElement>(null);
  const nodes = useRef(new Map<string, HTMLElement>());
  const [geo, setGeo] = useState<Geometry>({ w: 0, h: 0, boxes: {} });
  const measure = useCallback(() => {
    const root = stage.current;
    if (!root) return;
    const s = root.getBoundingClientRect();
    const boxes: Record<string, Box> = {};
    for (const [id, el] of nodes.current) {
      const r = el.getBoundingClientRect();
      boxes[id] = { l: r.left - s.left, t: r.top - s.top, r: r.right - s.left, b: r.bottom - s.top };
    }
    const next = { w: s.width, h: s.height, boxes };
    setGeo((prev) => (sameGeometry(prev, next) ? prev : next));
  }, []);
  const nodeRef = (id: string) => (el: HTMLElement | null) => {
    if (el) nodes.current.set(id, el);
    else nodes.current.delete(id);
  };
  // Observed nodes follow the goal ids, so a goal swapped at the same count is observed too.
  const goalKey = goals.map((g) => g.goal.id).join('|');
  // Every render can move a node (a longer figure, a new goal): measure after each, and on any resize.
  useLayoutEffect(measure);
  useLayoutEffect(() => {
    const ro = new ResizeObserver(measure);
    if (stage.current) ro.observe(stage.current);
    for (const el of nodes.current.values()) ro.observe(el);
    return () => ro.disconnect();
  }, [measure, goalKey]);

  // Where each edge leaves and lands. Side by side on the x axis: stacked like a Sankey band, centred on the node.
  const paths = (() => {
    const out: Record<string, string> = {};
    const { boxes } = geo;
    if (axis === 'x') {
      const bySource = new Map<string, Edge[]>();
      for (const e of edges) bySource.set(e.from, [...(bySource.get(e.from) ?? []), e]);
      for (const [from, list] of bySource) {
        const src = boxes[from];
        if (!src) continue;
        const band = list.reduce((s, e) => s + e.width, 0) + EDGE_GAP * (list.length - 1);
        let y = (src.t + src.b) / 2 - band / 2;
        for (const e of list) {
          const dst = boxes[e.to];
          const y1 = y + e.width / 2;
          y += e.width + EDGE_GAP;
          if (dst) out[e.id] = bezierPath(src.r, y1, dst.l, (dst.t + dst.b) / 2, 'x');
        }
      }
    } else {
      // Stacked: each edge drops from a point inside its source's left inset and curves into the target's left edge.
      for (const e of edges) {
        const src = boxes[e.from];
        const dst = boxes[e.to];
        if (!src || !dst) continue;
        const x1 = Math.min(src.l + 14, dst.l - 8);
        out[e.id] = bezierPath(x1, src.b, dst.l, (dst.t + dst.b) / 2, 'y');
      }
    }
    return out;
  })();

  const pct = (c: Cents) => formatPercent(c, income);

  return (
    <Card radius="card" className="flex flex-col gap-6 p-6 md:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-[560px]">
          <h3 className="m-0 font-serif text-[34px] leading-none font-normal">Where each rupee goes</h3>
          <p className="m-0 mt-1.5 text-[13px] leading-[1.6] text-muted">
            Drag the buffer or the goal pool, or use their buttons. Goal dates follow as you move them.
          </p>
        </div>
        <button
          type="button"
          aria-disabled={!can || budget === startBudget || undefined}
          onClick={() => {
            if (!can || budget === startBudget) return;
            onStart('button');
            setBudget(startBudget);
            onRelease();
          }}
          className="h-11 rounded-full border border-control px-4 text-[13px] font-medium text-ink hover:bg-fg/6 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent aria-disabled:cursor-not-allowed aria-disabled:border-fg/15 aria-disabled:text-muted aria-disabled:hover:bg-transparent"
        >
          Restore <span className="font-mono tnum">{formatMoney(startBudget)}</span>
          <span className="sr-only"> discretionary buffer</span>
        </button>
      </div>

      <div ref={stage} data-routing className="relative">
        <svg
          aria-hidden="true"
          data-paused={paused ? '' : undefined}
          width={geo.w}
          height={geo.h}
          className="pointer-events-none absolute inset-0 overflow-visible"
        >
          <g fill="none">
            {edges.map((e) =>
              paths[e.id] ? <path key={e.id} d={paths[e.id]} stroke={EDGE_STROKE} strokeWidth={e.width} /> : null,
            )}
          </g>
          {!reduce && (
            <g fill="none" strokeLinecap="round">
              {edges.map((e) => {
                if (!e.pulse || !paths[e.id]) return null;
                const color = e.pulse.tone === 'accent' ? 'var(--accent)' : 'var(--growth)';
                const gap = 100 / e.pulse.count - 4;
                return (
                  <path
                    key={e.id}
                    data-pulse
                    className="route-pulse"
                    d={paths[e.id]}
                    pathLength={100}
                    stroke={color}
                    strokeWidth={Math.max(2.5, Math.min(e.width, 5))}
                    strokeDasharray={`4 ${gap}`}
                    style={{ filter: `drop-shadow(0 0 4px ${color})` }}
                  />
                );
              })}
            </g>
          )}
        </svg>

        <div className="relative grid gap-4 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.15fr)_minmax(0,1fr)] md:items-center md:gap-x-12 lg:gap-x-20">
          {/* Income */}
          <div ref={nodeRef('income')} className={NODE}>
            <div className="text-[13px] text-muted">Net income</div>
            <div className="mt-1 font-mono text-[22px] text-ink tnum">{formatMoney(income)}</div>
            <div className="text-xs text-muted">a month</div>
          </div>

          {/* Splitters */}
          <div className="flex flex-col gap-4 pl-8 md:pl-0">
            <div ref={nodeRef('essentials')} className={`${NODE} ${SPLIT}`}>
              <NodeHead id="route-essentials" label="Fixed essentials" cents={essentials} />
              <span className="flex h-11 min-w-[72px] items-center justify-center gap-1.5 rounded-full border border-fg/15 px-3 font-mono text-sm text-muted tnum">
                <Lock size={14} strokeWidth={1.5} aria-hidden="true" />
                {pct(essentials)}
                <span className="sr-only"> of income, set by your fixed costs and bills</span>
              </span>
            </div>
            <div ref={nodeRef('discretionary')} className={`${NODE} ${SPLIT}`}>
              <NodeHead id="route-discretionary" label="Discretionary buffer" cents={budget} />
              <SplitPill
                labelId="route-discretionary"
                name="discretionary buffer"
                display={pct(budget)}
                valueCents={budget}
                minCents={0}
                maxCents={maxBudget}
                valueText={`Discretionary buffer ${formatMoney(budget)}, ${pct(budget)} of income`}
                onChange={setBudget}
                onStart={onStart}
                onRelease={onRelease}
              />
            </div>
            <div ref={nodeRef('pool')} className={`${NODE} ${SPLIT}`}>
              <NodeHead id="route-pool" label="Goal pool" cents={pool} />
              <SplitPill
                labelId="route-pool"
                name="goal pool"
                display={pct(pool)}
                valueCents={pool}
                minCents={available - maxBudget}
                maxCents={available}
                valueText={`Goal pool ${formatMoney(pool)}, ${pct(pool)} of income`}
                onChange={(c) => setBudget(available - c)}
                onStart={onStart}
                onRelease={onRelease}
              />
            </div>
          </div>

          {/* Goals */}
          <div className="flex flex-col gap-3 pl-16 md:pl-0">
            {goals.length === 0 ? (
              <p className="m-0 text-[13px] text-muted">Every goal is funded. Add one to give the pool a job.</p>
            ) : (
              goals.map((g) => (
                <GoalNode key={g.goal.id} gm={g} nodeRef={nodeRef(`goal-${g.goal.id}`)} delta={g.isPrimary && deltaDays !== 0 ? deltaDays : null} />
              ))
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}

const NODE = 'rounded-[12px] bg-plate p-3.5 shadow-[var(--plate-shadow)]';
const SPLIT = 'flex flex-wrap items-center justify-between gap-x-3 gap-y-2';

function NodeHead({ id, label, cents }: { id: string; label: string; cents: Cents }) {
  return (
    <div className="min-w-0">
      <div id={id} className="text-[13px] text-ink">
        {label}
      </div>
      <div className="mt-0.5 font-mono text-[15px] text-ink tnum">{formatMoney(cents)}</div>
    </div>
  );
}

function GoalNode({ gm, nodeRef, delta }: { gm: GoalModel; nodeRef: (el: HTMLElement | null) => void; delta: number | null }) {
  const chip = delta === null ? null : deltaChip(delta);
  return (
    <div ref={nodeRef} data-route-goal={gm.goal.id} className={`${NODE} py-3`}>
      <div className="flex items-center gap-1.5">
        {gm.isPrimary && <Star size={14} strokeWidth={1.5} fill="currentColor" aria-hidden="true" className="flex-none text-accent" />}
        <span className="min-w-0 text-[13px] break-words text-ink">
          {gm.goal.shortName}
          {gm.isPrimary && <span className="sr-only">, Primary Focus</span>}
        </span>
      </div>
      <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs text-muted">
        <span>
          <span className="font-mono tnum">{formatMoney(gm.rateCents)}</span> a month
        </span>
        <span className="flex items-center gap-2">
          <AnimatePresence initial={false}>
            {chip && (
              <motion.span
                key="delta"
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={springs.snappy}
                className={`rounded-full px-2 py-0.5 font-mono text-[11px] tnum ${chip.cls}`}
              >
                {chip.text}
              </motion.span>
            )}
          </AnimatePresence>
          <span data-eta className="font-mono text-ink tnum">
            {gm.etaDate ? formatDate(gm.etaDate) : 'No date yet'}
          </span>
        </span>
      </div>
    </div>
  );
}
