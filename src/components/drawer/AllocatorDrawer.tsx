import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import type { Cents } from '../../lib/money';
import { useSmoothScroll } from '../../motion/SmoothScroll';
import { EASE_OUT_EXPO, springs } from '../../motion/springs';
import { appStore, useApp } from '../../state/store';
import { AllocateTab } from './AllocateTab';
import { NewGoalForm } from './NewGoalForm';

type Tab = 'allocate' | 'new';
const TABS: { id: Tab; label: string }[] = [
  { id: 'allocate', label: 'Allocate surplus' },
  { id: 'new', label: 'New goal' },
];
const MD = '(min-width: 48rem)';
const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent';

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const m = window.matchMedia(query);
      m.addEventListener('change', onChange);
      return () => m.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
  );
}

function Panel() {
  const uid = useId();
  const titleId = `${uid}-title`;
  const panel = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const { open, tab, focusGoalId } = useApp((s) => s.ui.drawer);
  const wide = useMediaQuery(MD);

  // Fixed for this opening: the allocations "Undo changes" returns to, and the tab that takes first focus.
  const [snapshot] = useState<Record<string, Cents>>(() =>
    Object.fromEntries(appStore.getState().data.goals.map((g) => [g.id, g.allocationCents])),
  );
  const [initialTab] = useState(tab);

  useFocusTrap(panel, open);

  // Runs after the tabs' own first focus; if neither took it (no unfunded goals), the selected tab does.
  useEffect(() => {
    if (!panel.current?.contains(document.activeElement)) tabs.current[TABS.findIndex((t) => t.id === initialTab)]?.focus();
  }, [initialTab]);

  const select = (next: Tab, focus: boolean) => {
    if (next !== tab) scroller.current?.scrollTo({ top: 0 });
    appStore.getState().setDrawerTab(next);
    if (focus) tabs.current[TABS.findIndex((t) => t.id === next)]?.focus();
  };

  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const at = TABS.findIndex((t) => t.id === tab);
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      select(TABS[e.key === 'Home' ? 0 : TABS.length - 1]!.id, true);
    } else if (step) {
      e.preventDefault();
      select(TABS[(at + step + TABS.length) % TABS.length]!.id, true);
    }
  };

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
        <h2 id={titleId} className="m-0 pt-1.5 font-serif text-[30px] leading-none font-normal tracking-[-0.01em] md:text-[34px]">
          Cashflow allocator
        </h2>
        <button
          type="button"
          aria-label="Close"
          onClick={() => appStore.getState().closeDrawer()}
          className={`-mr-1.5 grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-fg/6 hover:text-ink ${FOCUS}`}
        >
          <X size={20} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>

      <LayoutGroup id="drawer-tabs">
        <div
          role="tablist"
          aria-labelledby={titleId}
          onKeyDown={onTabKey}
          className="mx-5 mt-5 flex gap-1 rounded-full border border-fg/8 bg-fg/[0.035] p-1 md:mx-8"
        >
          {TABS.map((t, i) => {
            const selected = t.id === tab;
            return (
              <button
                key={t.id}
                ref={(el) => {
                  tabs.current[i] = el;
                }}
                id={`${uid}-tab-${t.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`${uid}-panel-${t.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => select(t.id, false)}
                className={`relative h-11 flex-1 rounded-full px-3 text-[13px] font-medium whitespace-nowrap ${selected ? 'text-ink' : 'text-muted hover:text-ink'} ${FOCUS}`}
              >
                {selected && (
                  <motion.span
                    layoutId="drawer-tab"
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full bg-fg/10 shadow-[inset_0_0_0_1px_var(--control)]"
                    transition={springs.snappy}
                  />
                )}
                <span className="relative">{t.label}</span>
              </button>
            );
          })}
        </div>
      </LayoutGroup>

      <div
        ref={scroller}
        data-lenis-prevent
        className="mt-5 min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[max(2rem,env(safe-area-inset-bottom))] md:px-8"
      >
        {TABS.map((t) => (
          <div
            key={t.id}
            id={`${uid}-panel-${t.id}`}
            role="tabpanel"
            aria-labelledby={`${uid}-tab-${t.id}`}
            hidden={t.id !== tab}
          >
            {t.id === 'allocate' ? (
              <AllocateTab autoFocus={initialTab === 'allocate'} focusGoalId={focusGoalId} snapshot={snapshot} />
            ) : (
              <NewGoalForm autoFocus={initialTab === 'new'} />
            )}
          </div>
        ))}
      </div>
    </motion.div>
  );
}

/** Spec §5.4: a focus-trapped dialog, a right-hand slide-over from `md`, a bottom sheet below it. */
export function AllocatorDrawer() {
  const open = useApp((s) => s.ui.drawer.open);
  const { stop, start } = useSmoothScroll();

  // The page holds still while the drawer is open; the drawer's scroller keeps its own wheel (data-lenis-prevent).
  useEffect(() => {
    if (!open) return;
    stop();
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = 'hidden';
    return () => {
      html.style.overflow = before;
      start();
    };
  }, [open, stop, start]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="scrim"
          aria-hidden="true"
          onClick={() => appStore.getState().closeDrawer()}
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
