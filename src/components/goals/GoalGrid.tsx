import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import { Plus } from 'lucide-react';
import { bentoSpans, LG_SPAN } from '../../lib/layout';
import { springs } from '../../motion/springs';
import { appStore, useModel } from '../../state/store';
import { GoalCard } from './GoalCard';

type Span = keyof typeof LG_SPAN;
const spanClass = (n: number) => `col-span-12 md:col-span-6 ${LG_SPAN[n as Span]}`;

export function GoalGrid() {
  const model = useModel();
  const goals = [...model.goals].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
  const spans = bentoSpans(goals.length, model.primaryGoalId !== null);

  return (
    <LayoutGroup id="goal-grid">
      <div className="grid grid-cols-12 gap-6">
        <AnimatePresence initial={false}>
          {goals.map((gm, i) => (
            <div key={gm.goal.id} data-rise className={spanClass(spans.goals[i] ?? 12)}>
              <GoalCard gm={gm} />
            </div>
          ))}
          {spans.slot !== null && (
            <div key="new-goal-slot" data-rise className={spanClass(spans.slot)}>
              <motion.button
                layout
                type="button"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={springs.soft}
                style={{ borderRadius: 24 }}
                onClick={() => appStore.getState().openDrawer('new')}
                className="flex h-full min-h-[280px] w-full flex-col items-center justify-center gap-3 border border-dashed border-fg/20 p-6 text-center text-muted hover:border-control focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent"
              >
                <span className="grid size-[52px] place-items-center rounded-full border border-fg/20">
                  <Plus size={20} strokeWidth={1.5} aria-hidden="true" />
                </span>
                <span className="font-serif text-[26px] leading-tight text-ink">Something worth waiting for</span>
                <span className="text-[13px]">Add a purchase target</span>
              </motion.button>
            </div>
          )}
        </AnimatePresence>
      </div>
    </LayoutGroup>
  );
}
