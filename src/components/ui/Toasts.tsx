import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { EASE_OUT_EXPO } from '../../motion/springs';
import { appStore, useApp } from '../../state/store';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent';

/** Newest toast only. Toasts with Undo wait for the person; others close after 6 s unless hovered or focused. Announcing is the store's job. */

/** The toast's text and buttons fade in 0.06 s apart, after the pill itself. */
const part = (index: number) => ({
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  transition: { duration: 0.4, ease: EASE_OUT_EXPO, delay: 0.06 * (index + 1) },
});

export function Toasts() {
  const toast = useApp((s) => s.toasts.at(-1));
  const dismiss = useApp((s) => s.dismissToast);
  const undo = useApp((s) => s.undoToast);
  const el = useRef<HTMLDivElement>(null);
  const id = toast?.id;
  const sticky = Boolean(toast?.undo);

  // A new toast replaces older ones for good, and starts unheld.
  useEffect(() => {
    if (!id) return;
    const { toasts, dismissToast } = appStore.getState();
    for (const t of toasts) if (t.id !== id) dismissToast(t.id);
  }, [id]);

  useEffect(() => {
    if (!id || sticky) return;
    let t: ReturnType<typeof setTimeout>;
    const arm = () => {
      t = setTimeout(() => {
        const node = el.current;
        if (node && (node.matches(':hover') || node.contains(document.activeElement))) arm();
        else dismiss(id);
      }, 6000);
    };
    arm();
    return () => clearTimeout(t);
  }, [id, sticky, dismiss]);

  // z-70 sits above the dialogs and their scrims (z-60), so a toast from the open panel or drawer
  // stays visible and sharp; the skip link (z-90), the grain (z-100) and the intro (z-200) stay above.
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[70] flex justify-center px-4 lg:bottom-6">
      <AnimatePresence mode="wait">
        {toast && (
          <motion.div
            key={toast.id}
            ref={el}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ duration: 0.4, ease: EASE_OUT_EXPO }}
            className="pointer-events-auto flex max-w-full items-center gap-1 rounded-full border border-fg/8 bg-surface/90 py-1 pr-1 pl-5 text-sm shadow-xl backdrop-blur-md"
          >
            <motion.span {...part(0)} className="py-2 pr-2">
              {toast.text}
            </motion.span>
            {toast.undo && (
              <motion.button
                {...part(1)}
                type="button"
                onClick={() => undo(toast.id)}
                className={`h-11 rounded-full px-4 font-medium text-accent hover:bg-fg/6 ${FOCUS}`}
              >
                Undo
              </motion.button>
            )}
            <motion.button
              {...part(toast.undo ? 2 : 1)}
              type="button"
              aria-label="Dismiss"
              onClick={() => dismiss(toast.id)}
              className={`grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-fg/6 hover:text-ink ${FOCUS}`}
            >
              <X size={18} strokeWidth={1.5} aria-hidden="true" />
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
