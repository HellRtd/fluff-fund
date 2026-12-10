import { MotionConfig } from 'framer-motion';
import { useEffect } from 'react';
import { LeakAnalyzer } from './components/cashflow/LeakAnalyzer';
import { SurplusSplit } from './components/cashflow/SurplusSplit';
import { AllocatorDrawer } from './components/drawer/AllocatorDrawer';
import { Footer } from './components/Footer';
import { Header } from './components/header/Header';
import { HeroCard } from './components/hero/HeroCard';
import { GoalGrid } from './components/goals/GoalGrid';
import { VaultWall } from './components/vaults/VaultWall';
import { Announcer } from './components/ui/Announcer';
import { SectionHeader } from './components/ui/SectionHeader';
import { SkipLink } from './components/ui/SkipLink';
import { Toasts } from './components/ui/Toasts';
import { useOpening } from './motion/opening';
import { SmoothScrollProvider } from './motion/SmoothScroll';

const SECTIONS = [
  {
    id: 'targets',
    title: 'Purchase targets',
    intro:
      'Star one goal as your Primary Focus and every unassigned rupee of surplus goes to it. Quick deposits come out of what is safe to spend.',
  },
  {
    id: 'cashflow',
    title: 'Cashflow',
    intro: 'Every leak you plug goes to your Primary Focus. The ledger shows how many days each one buys back.',
  },
  {
    id: 'vaults',
    title: 'Vaults',
    intro:
      'Where the money actually sleeps. Seal a vault to keep its cash out of what is safe to spend. Breaking a seal takes a two-second hold.',
  },
];

export default function App() {
  // Task 8 moves this into the opening timeline.
  useEffect(() => useOpening.getState().reveal(), []);

  return (
    <MotionConfig reducedMotion="user">
      <SmoothScrollProvider>
        <SkipLink />
        <Announcer />
        <Toasts />
        <div className="mx-auto max-w-[1360px] px-5 pt-5 md:px-10">
          <Header />
          <main id="main" tabIndex={-1} className="outline-none">
            <h1 className="sr-only">Fluff Fund</h1>
            <HeroCard />
            {SECTIONS.map((s) => (
              <section key={s.id} id={s.id} aria-labelledby={`${s.id}-title`}>
                <SectionHeader id={s.id} title={s.title} intro={s.intro} />
                {s.id === 'targets' ? (
                  <GoalGrid />
                ) : s.id === 'cashflow' ? (
                  <div className="grid grid-cols-12 gap-6">
                    <LeakAnalyzer />
                    <SurplusSplit />
                  </div>
                ) : (
                  <VaultWall />
                )}
              </section>
            ))}
          </main>
          <Footer />
        </div>
        <AllocatorDrawer />
      </SmoothScrollProvider>
    </MotionConfig>
  );
}
