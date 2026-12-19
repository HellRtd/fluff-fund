import { AnimatePresence, motion } from 'framer-motion';
import { Ellipsis } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { announceBlocked, useCan } from '../../hooks/useCan';
import { springs } from '../../motion/springs';
import { appStore } from '../../state/store';
import { BLOCKED_EDGE } from '../ui/blocked';
import { focusAfterRemoval } from './focusAfterRemoval';

interface GoalMenuProps {
  goalId: string;
  name: string;
}

const ITEM =
  'flex h-11 w-full items-center rounded-xl px-3 text-left text-sm whitespace-nowrap text-ink hover:bg-fg/6 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent';

export function GoalMenu({ goalId, name }: GoalMenuProps) {
  const [open, setOpen] = useState(false);
  const [armed, setArmed] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const menuId = useId();
  const can = useCan('goals');

  const close = (refocus: boolean) => {
    setOpen(false);
    setArmed(false);
    if (refocus) button.current?.focus();
  };

  useEffect(() => {
    if (open) items.current[0]?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) close(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const list = items.current.filter((b): b is HTMLButtonElement => b !== null);
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      list[(at + 1) % list.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      list[(at - 1 + list.length) % list.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      list[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      list[list.length - 1]?.focus();
    }
  };

  return (
    <div
      ref={root}
      className="relative"
      onBlur={(e) => {
        if (open && !e.currentTarget.contains(e.relatedTarget as Node | null)) close(false);
      }}
    >
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`More options for ${name}`}
        aria-disabled={!can || undefined}
        onClick={() => (!can ? announceBlocked('goals') : open ? close(false) : setOpen(true))}
        className={`grid size-11 place-items-center rounded-full text-muted hover:bg-fg/6 hover:text-ink ${BLOCKED_EDGE} focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent`}
      >
        <Ellipsis size={20} strokeWidth={1.5} aria-hidden="true" />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            id={menuId}
            role="menu"
            aria-label={`Options for ${name}`}
            onKeyDown={onKeyDown}
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={springs.snappy}
            className="absolute top-full right-0 z-30 mt-1 min-w-[190px] origin-top-right rounded-2xl border border-fg/8 bg-surface/90 p-1 shadow-xl backdrop-blur-md"
          >
            <button
              ref={(el) => {
                items.current[0] = el;
              }}
              type="button"
              role="menuitem"
              className={ITEM}
              onClick={() => {
                close(false);
                appStore.getState().openDrawer('allocate', goalId);
              }}
            >
              Adjust allocation
            </button>
            <button
              ref={(el) => {
                items.current[1] = el;
              }}
              type="button"
              role="menuitem"
              onBlur={() => setArmed(false)}
              className={`${ITEM} ${armed ? 'font-medium text-accent' : ''}`}
              onClick={() => {
                if (!armed) {
                  setArmed(true);
                  appStore.getState().announce(`Press again to confirm deleting ${name}.`);
                  return;
                }
                close(false);
                focusAfterRemoval(goalId);
                appStore.getState().deleteGoal(goalId);
              }}
            >
              {armed ? 'Confirm delete' : 'Delete goal'}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
