import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { formatDays } from '../../lib/dates';
import { formatMoney } from '../../lib/money';
import { assignPreview } from '../../lib/tradeoff';
import type { AppState, GoalModel } from '../../lib/types';
import { springs } from '../../motion/springs';
import { appStore, useApp, useModel } from '../../state/store';
import { useToday } from '../../state/clock';
import { Odometer } from '../ui/Odometer';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent';

interface UnassignedPillProps {
  /** Header copy (md and up) or hero copy (below md). The wrapper hides the other one. */
  placement: 'header' | 'hero';
}

/** The effect of assigning everything to one goal: "Tokyo, 158 days sooner. Leica Q3 55 days later." */
function OptionCopy({ data, gm, primary }: { data: AppState; gm: GoalModel; primary: GoalModel | undefined }) {
  const day = useToday();
  const p = assignPreview(data, gm.goal.id, day);
  const name = gm.goal.shortName;
  if (!p) return <>{name}</>;
  if (gm.isPrimary) return <>{name}, same date. Locks it in.</>;
  const gain: ReactNode = !Number.isFinite(p.gainDays) ? (
    <span className="text-growth">gets a date</span>
  ) : p.gainDays > 0 ? (
    <span className="text-growth">{formatDays(p.gainDays)} sooner</span>
  ) : (
    'same date'
  );
  let cost = '';
  if (primary && p.primaryDelayDays !== 0) {
    cost = Number.isFinite(p.primaryDelayDays)
      ? ` ${primary.goal.shortName} ${formatDays(p.primaryDelayDays)} later.`
      : ` ${primary.goal.shortName} pauses.`;
  }
  return (
    <>
      {name}, {gain}.{cost}
    </>
  );
}

/**
 * Unassigned cash (the positive leftover) as a button. Above Rs 0 it wears a 1 px accent ring that pulses
 * (CSS, `.unassigned-pulse`) unless live figures are paused or motion is reduced. It opens a non-modal
 * "Give it a job" dialog: one button per unfunded goal assigns the whole amount to it.
 */
export function UnassignedPill({ placement }: UnassignedPillProps) {
  const uid = useId();
  const model = useModel();
  const data = useApp((s) => s.data);
  const paused = useApp((s) => s.ui.livePaused);
  const [open, setOpen] = useState(false);
  const pill = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const cents = Math.max(0, model.leftoverCents);
  const value = formatMoney(cents);
  const primary = model.goals.find((g) => g.isPrimary);
  const options = [...model.goals.filter((g) => g.isPrimary), ...model.goals.filter((g) => !g.funded && !g.isPrimary)];

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) pill.current?.focus();
  };

  // Focus moves to the first option on open.
  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>('button')?.focus();
  }, [open]);

  // An outside press closes it. Focus returns to the pill unless the press focused something else.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (panel.current?.contains(t) || pill.current?.contains(t)) return;
      setOpen(false);
      requestAnimationFrame(() => {
        const a = document.activeElement;
        if (!a || a === document.body || panel.current?.contains(a)) pill.current?.focus({ preventScroll: true });
      });
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const assign = (goalId: string) => {
    appStore.getState().assignUnassigned(goalId);
    close(true);
  };

  const line =
    cents > 0
      ? `${value} a month has no job. ${primary ? `It goes to ${primary.goal.shortName} until you assign it.` : 'It sits idle until you assign it.'}`
      : 'Every rupee of surplus has a job.';

  return (
    <div className="relative">
      <button
        ref={pill}
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? `${uid}-dialog` : undefined}
        data-unassigned={placement}
        data-paused={paused || undefined}
        onClick={() => (open ? close(false) : setOpen(true))}
        onKeyDown={(e) => {
          // Shift+Tab from the panel lands here with the dialog still open; Esc closes it from the pill too.
          if (e.key === 'Escape' && open) {
            e.stopPropagation();
            close(true);
          }
        }}
        className={`relative flex h-11 flex-col items-start justify-center rounded-full px-3 leading-[1.1] text-ink transition-colors hover:bg-fg/5 ${
          cents > 0 ? 'unassigned-pulse ring-1 ring-accent' : 'ring-1 ring-fg/12'
        } ${FOCUS}`}
      >
        <span className="text-[11px] whitespace-nowrap text-muted">Unassigned</span>
        <Odometer value={value} ariaLabel={value} className="mt-[3px] font-mono text-[15px] tnum" />
        <span className="sr-only">{cents > 0 ? ' a month' : ', all assigned'}</span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            ref={panel}
            id={`${uid}-dialog`}
            role="dialog"
            aria-labelledby={`${uid}-title`}
            aria-describedby={`${uid}-line`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={springs.soft}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                close(true);
              }
            }}
            onBlur={(e) => {
              const to = e.relatedTarget as Node | null;
              if (to && !panel.current?.contains(to) && !pill.current?.contains(to)) setOpen(false);
            }}
            className={`absolute top-full z-50 mt-3 w-[min(340px,calc(100vw-80px))] rounded-[24px] border border-fg/8 bg-surface p-5 text-left shadow-2xl ${
              placement === 'header' ? 'right-0' : 'left-0'
            }`}
          >
            <h2 id={`${uid}-title`} className="m-0 font-serif text-[26px] leading-[1.05] font-normal tracking-[-0.01em]">
              Give it a job
            </h2>
            <p id={`${uid}-line`} className="m-0 mt-2 text-[13px] text-muted">
              {line}
            </p>
            {cents > 0 && options.length > 0 && (
              <ul className="m-0 mt-4 flex list-none flex-col gap-2 p-0">
                {options.map((gm) => (
                  <li key={gm.goal.id}>
                    <button
                      type="button"
                      data-assign={gm.goal.id}
                      onClick={() => assign(gm.goal.id)}
                      className={`min-h-11 w-full rounded-[12px] border border-fg/8 bg-plate px-3.5 py-2.5 text-left text-[13px] leading-snug text-ink hover:bg-fg/5 ${FOCUS}`}
                    >
                      <OptionCopy data={data} gm={gm} primary={primary} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
