import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { flushSync } from 'react-dom';
import { announceBlocked, useCan } from '../../hooks/useCan';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useHoldPage } from '../../hooks/useHoldPage';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { formatMoney } from '../../lib/money';
import type { Goal } from '../../lib/types';
import { EASE_OUT_EXPO, springs } from '../../motion/springs';
import { appStore, useApp } from '../../state/store';
import { BLOCKED_EDGE } from '../ui/blocked';
import { EditGoalForm } from './EditGoalForm';
import { focusAfterRemoval } from './focusAfterRemoval';
import { FOCUS } from './GoalFields';

const MD = '(min-width: 48rem)';
const close = () => appStore.getState().closeGoalDialog();

/** The edit form on the allocator drawer's shell: a drawer from the right from `md`, a bottom sheet below. */
function EditPanel({ goal }: { goal: Goal }) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const open = useApp((s) => s.ui.goalDialog !== null);
  const wide = useMediaQuery(MD);
  useFocusTrap(panel, open, close);

  const from = wide ? { x: '100%' } : { y: '100%' };
  return (
    <motion.div
      ref={panel}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      initial={from}
      animate={{ x: 0, y: 0 }}
      exit={from}
      transition={springs.soft}
      className="fixed inset-x-0 bottom-0 z-[60] flex max-h-[88vh] flex-col rounded-t-[24px] border-t border-fg/8 bg-surface shadow-2xl md:inset-y-0 md:right-0 md:left-auto md:h-dvh md:max-h-none md:w-[480px] md:rounded-tr-none md:rounded-l-[24px] md:border-t-0 md:border-l"
    >
      <div className="flex items-start justify-between gap-4 px-5 pt-5 md:px-8 md:pt-8">
        <h2 id={titleId} className="m-0 pt-1.5 font-serif text-[26px] leading-none font-normal tracking-[-0.01em] md:text-[34px]">
          Edit goal
        </h2>
        <button
          type="button"
          aria-label="Close"
          onClick={close}
          className={`-mr-1.5 grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-fg/6 hover:text-ink ${FOCUS}`}
        >
          <X size={20} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>
      <div
        data-lenis-prevent
        className="mt-5 min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-1 pb-[max(2rem,env(safe-area-inset-bottom))] md:px-8"
      >
        <EditGoalForm goal={goal} />
      </div>
    </motion.div>
  );
}

/** The delete confirm: a centred card that says where the money goes. Focus starts on "Keep goal". */
function DeleteConfirm({ goal }: { goal: Goal }) {
  const uid = useId();
  const panel = useRef<HTMLDivElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const open = useApp((s) => s.ui.goalDialog !== null);
  const vault = useApp((s) => s.data.vaults.find((v) => v.id === goal.vaultId)?.name ?? 'its vault');
  const can = useCan('goals');
  useFocusTrap(panel, open, close);

  useEffect(() => {
    keep.current?.focus({ preventScroll: true });
  }, []);

  const onDelete = () => {
    if (!can) return announceBlocked('goals');
    // Closed before the goal goes: the trap hands focus back to the card's menu button, and
    // focusAfterRemoval then moves it off the card that is leaving.
    flushSync(close);
    focusAfterRemoval(goal.id);
    appStore.getState().deleteGoal(goal.id);
  };

  const button = 'h-11 rounded-full px-5 text-sm whitespace-nowrap';
  return (
    <div className="pointer-events-none fixed inset-0 z-[60] grid place-items-center overflow-y-auto p-5">
      <motion.div
        ref={panel}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${uid}-title`}
        aria-describedby={`${uid}-text`}
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.97 }}
        transition={springs.snappy}
        className="pointer-events-auto w-full max-w-[440px] rounded-[24px] border border-fg/8 bg-surface p-6"
      >
        <h2 id={`${uid}-title`} className="m-0 font-serif text-[26px] leading-tight font-normal tracking-[-0.01em] break-words">
          Delete {goal.name}?
        </h2>
        <div id={`${uid}-text`} className="mt-3 flex flex-col gap-2 text-sm text-muted">
          <p className="m-0">
            {goal.savedCents > 0 ? (
              <>
                The <span className="font-mono tnum text-ink">{formatMoney(goal.savedCents)}</span> saved goes back to {vault}.
              </>
            ) : (
              'Nothing is saved in it yet.'
            )}
          </p>
          {goal.allocationCents > 0 && (
            <p className="m-0">
              Its <span className="font-mono tnum text-ink">{formatMoney(goal.allocationCents)}</span> a month becomes unassigned.
            </p>
          )}
        </div>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button ref={keep} type="button" onClick={close} className={`${button} border border-control text-ink hover:bg-fg/6 ${FOCUS}`}>
            Keep goal
          </button>
          <button
            type="button"
            aria-disabled={!can || undefined}
            onClick={onDelete}
            className={`${button} bg-accent-fill font-semibold text-on-accent ${BLOCKED_EDGE} ${FOCUS}`}
          >
            Delete goal
          </button>
        </div>
      </motion.div>
    </div>
  );
}

/** The card menu's two dialogs (P7). App loads this file as its own chunk while the page loads (P9, P10). */
export default function GoalDialogs() {
  const dialog = useApp((s) => s.ui.goalDialog);
  const goal = useApp((s) => s.data.goals.find((g) => g.id === s.ui.goalDialog?.goalId));
  useHoldPage(goal !== undefined);

  // The other person can delete the goal while its dialog is open. Closing then keeps an Undo from reopening it.
  const gone = dialog !== null && !goal;
  useEffect(() => {
    if (gone) close();
  }, [gone]);
  // The dialog closes with App, as on sign-out.
  useEffect(() => close, []);

  return (
    <AnimatePresence>
      {goal && (
        <motion.div
          key="scrim"
          aria-hidden="true"
          onClick={close}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.4, ease: EASE_OUT_EXPO }}
          className="fixed inset-0 z-[60] bg-scrim backdrop-blur-sm"
        />
      )}
      {goal && dialog?.kind === 'edit' && <EditPanel key="edit" goal={goal} />}
      {goal && dialog?.kind === 'delete' && <DeleteConfirm key="delete" goal={goal} />}
    </AnimatePresence>
  );
}
