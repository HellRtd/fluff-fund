import { MotionConfig } from 'framer-motion';
import { useState } from 'react';
import { LeakAnalyzer } from './components/cashflow/LeakAnalyzer';
import { RoutingCanvas } from './components/cashflow/RoutingCanvas';
import { SurplusSplit } from './components/cashflow/SurplusSplit';
import { AllocatorDrawer } from './components/drawer/AllocatorDrawer';
import { NoiseOverlay } from './components/effects/NoiseOverlay';
import { Footer } from './components/Footer';
import { Header } from './components/header/Header';
import { HeroCard } from './components/hero/HeroCard';
import { PacingCard } from './components/overview/PacingCard';
import { GoalGrid } from './components/goals/GoalGrid';
import { VaultWall } from './components/vaults/VaultWall';
import { Announcer } from './components/ui/Announcer';
import { SectionHeader } from './components/ui/SectionHeader';
import { SkipLink } from './components/ui/SkipLink';
import { Toasts } from './components/ui/Toasts';
import { Intro, introWanted } from './motion/Intro';
import { SmoothScrollProvider } from './motion/SmoothScroll';
import { useOpeningTimeline } from './motion/useOpeningTimeline';
import { useScrollMoments } from './motion/useScrollMoments';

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
  const [intro, setIntro] = useState(introWanted);
  // The opening sets its start states at once and plays when the curtain is gone; it calls reveal().
  useOpeningTimeline(!intro);
  useScrollMoments(!intro);

  return (
    <MotionConfig reducedMotion="user">
      <SmoothScrollProvider>
        {intro && <Intro onDone={() => setIntro(false)} />}
        <NoiseOverlay />
        <SkipLink />
        <Announcer />
        <Toasts />
        <div className="mx-auto max-w-[1360px] px-5 pt-5 md:px-10">
          <Header />
          <main id="main" tabIndex={-1} className="outline-none">
            <h1 className="sr-only">Fluff Fund</h1>
            <HeroCard>
              <div className="mt-6 grid grid-cols-12 gap-6">
                <div data-rise className="col-span-12">
                  <PacingCard />
                </div>
              </div>
            </HeroCard>
            {SECTIONS.map((s) => (
              <section key={s.id} id={s.id} aria-labelledby={`${s.id}-title`}>
                <SectionHeader id={s.id} title={s.title} intro={s.intro} />
                {s.id === 'targets' ? (
                  <GoalGrid />
                ) : s.id === 'cashflow' ? (
                  <div className="grid grid-cols-12 gap-6">
                    <div data-rise className="col-span-12">
                      <RoutingCanvas />
                    </div>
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
