import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useHoldPage } from '../../hooks/useHoldPage';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { EASE_OUT_EXPO, springs } from '../../motion/springs';
import { signOut, useSignedIn } from '../../state/session';
import { appStore, useApp } from '../../state/store';
import { ActivityList } from './ActivityList';
import { SharingSection } from './SharingSection';

const MD = '(min-width: 48rem)';
const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent';
const close = () => appStore.getState().closeFundPanel();

function Panel() {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const open = useApp((s) => s.ui.fundPanel);
  const owner = useApp((s) => s.session.role === 'owner');
  const me = useSignedIn();
  const wide = useMediaQuery(MD);

  useFocusTrap(panel, open, close);

  useEffect(() => {
    closeButton.current?.focus();
  }, []);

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
          {owner ? 'Sharing' : 'Activity'}
        </h2>
        <button
          ref={closeButton}
          type="button"
          aria-label="Close"
          onClick={close}
          className={`-mr-1.5 grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-fg/6 hover:text-ink ${FOCUS}`}
        >
          <X size={20} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>

      <div data-lenis-prevent className="mt-5 min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6 md:px-8">
        {owner && (
          <div className="mb-8">
            <SharingSection />
          </div>
        )}
        <ActivityList titled={owner} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-fg/8 px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:px-8">
        <p className="m-0 min-w-0 text-[13px] break-all text-muted">Signed in as {me?.email}</p>
        <button
          type="button"
          onClick={() => {
            close();
            void signOut();
          }}
          className={`h-11 rounded-full border border-control px-5 text-sm whitespace-nowrap text-ink transition-colors hover:bg-fg/6 ${FOCUS}`}
        >
          Sign out
        </button>
      </div>
    </motion.div>
  );
}

/**
 * The account button's dialog (P7): a drawer from the right at 768 px and up, a bottom sheet below,
 * on the allocator drawer's shell. The owner sees Sharing and Activity; the member, Activity alone.
 */
export function FundPanel() {
  const open = useApp((s) => s.ui.fundPanel);
  useHoldPage(open);

  // The panel closes with App, as on sign-out or a lost access, so the next sign-in opens without it.
  useEffect(() => close, []);

  return (
    <AnimatePresence>
      {open && (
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
      {open && <Panel key="panel" />}
    </AnimatePresence>
  );
}
