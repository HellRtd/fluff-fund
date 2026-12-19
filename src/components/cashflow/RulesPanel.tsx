import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Plus } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useCallback, useId, useRef, useState, type RefObject } from 'react';
import { formatMoney } from '../../lib/money';
import { MAX_RULES, pendingRoundUp, planTrigger } from '../../lib/rules';
import type { SavingsRule } from '../../lib/types';
import { springs } from '../../motion/springs';
import { announceBlocked, useCan } from '../../hooks/useCan';
import { appStore, useApp } from '../../state/store';
import { BLOCKED, BLOCKED_EDGE } from '../ui/blocked';
import { Odometer } from '../ui/Odometer';
import { RuleForm } from './RuleForm';

const FOCUS =
  'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent';

interface Flight {
  id: number;
  text: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
  /** The counter shows this saved amount until the chip lands, so the odometer rolls on landing. */
  hold: number | null;
}

const center = (el: Element) => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

/**
 * Chip flights: a "+ Rs 1,500" chip flies from the pressed button to a target. The overlay is fixed and
 * aria-hidden. Under reduced motion no flight is created, so no overlay element exists.
 */
export function useChipFlights() {
  const reduce = useReducedMotion();
  const [flights, setFlights] = useState<Flight[]>([]);
  const seq = useRef(0);
  const fly = useCallback(
    (from: Element, to: Element | null, text: string, hold: number | null) => {
      if (reduce || !to) return;
      setFlights((f) => [
        ...f,
        { id: ++seq.current, text, from: center(from), to: center(to), hold },
      ]);
    },
    [reduce],
  );
  const held = flights.find((f) => f.hold !== null)?.hold ?? null;
  const layer =
    flights.length === 0
      ? null
      : createPortal(
          <div
            aria-hidden="true"
            data-chip-flight
            className="pointer-events-none fixed inset-0 z-40"
          >
            <AnimatePresence>
              {flights.map((f) => (
                <motion.span
                  key={f.id}
                  initial={{ x: f.from.x, y: f.from.y, opacity: 1, scale: 1 }}
                  animate={{ x: f.to.x, y: f.to.y, opacity: 1, scale: 0.9 }}
                  transition={springs.soft}
                  onAnimationComplete={() =>
                    setFlights((all) => all.filter((x) => x.id !== f.id))
                  }
                  className="absolute top-0 left-0 -mt-4 -ml-12 flex h-8 w-24 items-center justify-center rounded-full bg-accent-fill font-mono text-xs font-semibold text-on-accent tnum"
                >
                  {f.text}
                </motion.span>
              ))}
            </AnimatePresence>
          </div>,
          document.body,
        );
  return { fly, layer, held };
}

function Switch({
  on,
  label,
  onToggle,
}: {
  on: boolean;
  label: string;
  onToggle(): void;
}) {
  const can = useCan('rules');
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-disabled={!can || undefined}
      onClick={can ? onToggle : () => announceBlocked('rules')}
      className={`group/switch flex size-11 flex-none items-center justify-center rounded-full aria-disabled:cursor-not-allowed ${FOCUS}`}
    >
      <span className="sr-only">{label}</span>
      <span
        aria-hidden="true"
        className={`relative h-6 w-11 rounded-full border transition-colors group-aria-disabled/switch:border-fg/15 group-aria-disabled/switch:bg-transparent ${on ? 'border-accent-fill bg-accent-fill' : 'border-control bg-fg/5'}`}
      >
        <motion.span
          className={`absolute top-[3px] left-[3px] size-4 rounded-full group-aria-disabled/switch:bg-muted ${on ? 'bg-on-accent' : 'bg-muted'}`}
          animate={{ x: on ? 20 : 0 }}
          transition={springs.snappy}
        />
      </span>
    </button>
  );
}

interface RuleRowProps {
  rule: SavingsRule;
  now: Date;
  onTrigger(
    rule: SavingsRule,
    origin: HTMLElement,
    moved: HTMLElement | null,
  ): void;
  /** The row is gone: the caller moves focus somewhere that still exists. */
  onDeleted(): void;
}

function RuleRow({ rule, now, onTrigger, onDeleted }: RuleRowProps) {
  const row = useRef<HTMLLIElement>(null);
  const can = useCan('rules');
  const data = useApp((s) => s.data);
  const [confirming, setConfirming] = useState(false);
  const del = useRef<HTMLButtonElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const moved = useRef<HTMLSpanElement>(null);
  const primary = data.goals.find((g) => g.id === data.primaryGoalId);
  const vault = data.vaults.find((v) => v.id === rule.targetVaultId);
  const waiting =
    rule.kind === 'roundup' ? pendingRoundUp(data, rule.id, now).cents : 0;
  const destination =
    rule.kind === 'skip'
      ? `Moves to ${primary ? primary.shortName : 'your Primary Focus'}`
      : `Sweeps into ${vault?.name ?? 'a vault'}`;
  const canSweep = planTrigger(data, rule.id, now) !== null;

  return (
    <li
      ref={row}
      className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-fg/6 py-2"
    >
      <Switch
        on={rule.enabled}
        label={rule.label}
        onToggle={() => appStore.getState().toggleRule(rule.id)}
      />
      <div
        className={`min-w-0 flex-1 basis-48 ${rule.enabled ? '' : 'opacity-60'}`}
      >
        <div className="text-sm font-medium break-words">{rule.label}</div>
        <div className="mt-0.5 text-xs text-muted">
          {destination}.{' '}
          <span ref={moved} className="font-mono tnum" data-moved>
            {formatMoney(rule.movedCents)} moved so far
          </span>
        </div>
        {rule.kind === 'roundup' && (
          <div className="mt-0.5 text-xs text-muted">
            <span className="font-mono tnum">{formatMoney(waiting)}</span>{' '}
            waiting
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {rule.kind === 'roundup' && canSweep && (
          <button
            type="button"
            aria-disabled={!can || undefined}
            onClick={(e) => {
              if (!can) return announceBlocked('rules');
              onTrigger(rule, e.currentTarget, moved.current);
              // The button leaves once the round-ups are swept: focus moves to the row's switch.
              requestAnimationFrame(() =>
                row.current
                  ?.querySelector<HTMLElement>('[role="switch"]')
                  ?.focus(),
              );
            }}
            className={`min-h-11 rounded-full border border-control px-4 text-xs whitespace-nowrap hover:bg-fg/5 ${BLOCKED} ${FOCUS}`}
          >
            Trigger rule now (+{' '}
            <span className="font-mono tnum">{formatMoney(waiting)}</span>)
          </button>
        )}
        {confirming ? (
          <>
            <span className="text-xs text-muted">Delete this rule?</span>
            <button
              type="button"
              aria-disabled={!can || undefined}
              onClick={() => {
                if (!can) return announceBlocked('rules');
                appStore.getState().deleteRule(rule.id);
                onDeleted();
              }}
              className={`min-h-11 rounded-full bg-accent-fill px-4 text-xs font-semibold text-on-accent ${BLOCKED_EDGE} ${FOCUS}`}
            >
              Delete rule<span className="sr-only">: {rule.label}</span>
            </button>
            <button
              ref={keep}
              type="button"
              onClick={() => {
                setConfirming(false);
                requestAnimationFrame(() => del.current?.focus());
              }}
              className={`min-h-11 rounded-full border border-fg/15 px-4 text-xs ${FOCUS}`}
            >
              Keep
            </button>
          </>
        ) : (
          <button
            ref={del}
            type="button"
            aria-disabled={!can || undefined}
            onClick={() => {
              if (!can) return announceBlocked('rules');
              setConfirming(true);
              requestAnimationFrame(() => keep.current?.focus());
            }}
            className={`min-h-11 rounded-full px-3 text-xs text-muted hover:text-ink ${BLOCKED_EDGE} aria-disabled:hover:text-muted ${FOCUS}`}
          >
            Delete<span className="sr-only"> rule: {rule.label}</span>
          </button>
        )}
      </div>
    </li>
  );
}

interface RulesPanelProps {
  now: Date;
  counterRef: RefObject<HTMLDivElement | null>;
  /** The saved amount the counter shows while a chip is still in flight, or null for the live one. */
  held: number | null;
  onTrigger(
    rule: SavingsRule,
    origin: HTMLElement,
    moved: HTMLElement | null,
  ): void;
}

/** "Savings rules" (spec §11.5): the primary counter, one row per rule, and the inline form. */
export function RulesPanel({
  now,
  counterRef,
  held,
  onTrigger,
}: RulesPanelProps) {
  const uid = useId();
  const can = useCan('rules');
  const data = useApp((s) => s.data);
  const [adding, setAdding] = useState(false);
  const add = useRef<HTMLButtonElement>(null);
  const primary = data.goals.find((g) => g.id === data.primaryGoalId);
  const full = data.rules.length >= MAX_RULES;
  const saved = held ?? primary?.savedCents ?? 0;

  return (
    <section
      aria-labelledby={`${uid}-h`}
      className="mt-6 border-t border-fg/8 pt-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h4
          id={`${uid}-h`}
          className="m-0 font-serif text-[26px] leading-none font-normal"
        >
          Savings rules
        </h4>
        <div
          ref={counterRef}
          data-rules-counter
          className="flex items-baseline gap-2 text-sm"
        >
          {primary ? (
            <>
              <span className="text-muted">{primary.shortName} saved</span>
              <Odometer
                value={formatMoney(saved)}
                ariaLabel={`${primary.shortName} saved ${formatMoney(saved)}`}
                className="font-mono text-[18px] tnum"
              />
            </>
          ) : (
            <span className="text-muted">
              Set a Primary Focus to receive skips.
            </span>
          )}
        </div>
      </div>

      <ul className="m-0 mt-2 list-none p-0">
        {data.rules.map((r) => (
          <RuleRow
            key={r.id}
            rule={r}
            now={now}
            onTrigger={onTrigger}
            onDeleted={() => requestAnimationFrame(() => add.current?.focus())}
          />
        ))}
      </ul>
      {data.rules.length === 0 && (
        <p className="m-0 mt-3 text-[13px] text-muted">
          No rules yet. Add one to move money when you skip a purchase.
        </p>
      )}

      <AnimatePresence initial={false}>
        {adding ? (
          <motion.div
            key="form"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
          >
            <RuleForm
              onClose={() => {
                setAdding(false);
                requestAnimationFrame(() => add.current?.focus());
              }}
            />
          </motion.div>
        ) : (
          <motion.div key="add" initial={false} className="mt-3">
            <button
              ref={add}
              type="button"
              aria-disabled={!can || undefined}
              disabled={can && full}
              aria-describedby={full ? `${uid}-full` : undefined}
              onClick={can ? () => setAdding(true) : () => announceBlocked('rules')}
              className={`inline-flex min-h-11 items-center gap-2 rounded-full border border-control px-4 text-sm hover:bg-fg/5 ${BLOCKED} ${FOCUS}`}
            >
              <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
              Add a rule
            </button>
            {full && (
              <p id={`${uid}-full`} className="m-0 mt-2 text-[13px] text-muted">
                You can hold {MAX_RULES} rules at once. Delete one first.
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
