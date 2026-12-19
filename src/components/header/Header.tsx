import { motion } from 'framer-motion';
import { Plus } from 'lucide-react';
import { useRef, type MouseEvent } from 'react';
import { useActiveSection } from '../../hooks/useActiveSection';
import { announceBlocked, useCan } from '../../hooks/useCan';
import { ScrollTrigger, useGSAP } from '../../motion/gsap';
import { useSmoothScroll } from '../../motion/SmoothScroll';
import { springs } from '../../motion/springs';
import { useApp } from '../../state/store';
import { AccountButton } from '../fund/AccountButton';
import { BLOCKED_EDGE } from '../ui/blocked';
import { NavPill, SECTIONS } from './NavPill';
import { SafeToSpend } from './SafeToSpend';
import { ThemeToggle } from './ThemeToggle';
import { UnassignedPill } from './UnassignedPill';

const SECTION_IDS = SECTIONS.map((s) => s.id);
const RING = 'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent';

export function Header() {
  const header = useRef<HTMLElement>(null);
  const active = useActiveSection(SECTION_IDS);
  const { scrollTo } = useSmoothScroll();
  const openDrawer = useApp((s) => s.openDrawer);
  const can = useCan('goals');
  const newGoal = () => (can ? openDrawer('new') : announceBlocked('goals'));

  // Compact state, not motion: it applies under reduced motion too (the CSS transition is off there).
  useGSAP(
    () => {
      const el = header.current;
      if (!el) return;
      ScrollTrigger.create({
        start: 80,
        end: 'max',
        onEnter: () => el.setAttribute('data-compact', ''),
        onLeaveBack: () => el.removeAttribute('data-compact'),
      });
    },
    { scope: header },
  );

  // Scroll to the section title itself, so it lands just below the header with focus on it.
  const go = (id: string) => {
    scrollTo(`#${id}-title`);
    document.getElementById(`${id}-title`)?.focus({ preventScroll: true });
  };

  return (
    <>
      <header
        ref={header}
        className={`sticky top-4 z-40 flex items-center justify-between gap-3 rounded-full border border-fg/8 bg-glass py-3 pr-3 pl-4 backdrop-blur-md transition-[padding,background-color] duration-[400ms] ease-out-expo motion-reduce:transition-none sm:gap-4 sm:pl-6 lg:gap-3 xl:gap-4 data-[compact]:bg-[color-mix(in_srgb,var(--glass),var(--surface)_40%)] data-[compact]:py-2 data-[compact]:pr-2`}
      >
        <a
          href="#overview"
          onClick={(e: MouseEvent) => {
            e.preventDefault();
            go('overview');
          }}
          className={`flex flex-col rounded-lg leading-none text-ink no-underline ${RING}`}
        >
          <span className="font-serif text-[22px] tracking-[-0.01em] italic sm:text-[27px]">Fluff Fund</span>
          {/* The decorative line gives way where the row is tight: below 440 px, and from lg to xl beside the nav bar. */}
          <span aria-hidden="true" className="mt-[5px] font-mono text-[9px] tracking-[0.24em] whitespace-nowrap text-muted max-[439px]:hidden lg:max-xl:hidden">
            PRIVATE RESERVE // 01
          </span>
        </a>

        <NavPill variant="bar" active={active} onSelect={go} />

        {/* From lg to xl the nav bar shares the row: New goal drops to its icon and the gaps tighten. */}
        <div className="flex items-center gap-2.5 sm:gap-3.5 lg:gap-2.5 xl:gap-3.5">
          {/* Below md the pill sits in the hero card instead; display: none keeps one copy in the tree. */}
          <div className="hidden md:block">
            <UnassignedPill placement="header" />
          </div>
          <SafeToSpend />
          <div className="hidden md:block">
            <ThemeToggle />
          </div>
          <AccountButton />
          <motion.button
            type="button"
            aria-disabled={!can || undefined}
            onClick={newGoal}
            whileTap={can ? { scale: 0.94 } : undefined}
            transition={springs.bouncy}
            className={`hidden h-11 flex-none items-center gap-2 rounded-full bg-accent-fill px-[22px] font-semibold whitespace-nowrap text-on-accent ${BLOCKED_EDGE} md:inline-flex lg:hidden xl:inline-flex ${RING}`}
          >
            <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
            New goal
          </motion.button>
          <motion.button
            type="button"
            aria-disabled={!can || undefined}
            onClick={newGoal}
            whileTap={can ? { scale: 0.94 } : undefined}
            transition={springs.bouncy}
            aria-label="New goal"
            className={`grid size-11 flex-none place-items-center rounded-full bg-accent-fill text-on-accent ${BLOCKED_EDGE} md:hidden lg:grid xl:hidden ${RING}`}
          >
            <Plus size={20} strokeWidth={1.5} aria-hidden="true" />
          </motion.button>
        </div>
      </header>
      <NavPill variant="float" active={active} onSelect={go} />
    </>
  );
}
