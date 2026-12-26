import { MotionConfig } from 'framer-motion';
import { lazy, Suspense, useState } from 'react';
import { LeakAnalyzer } from './components/cashflow/LeakAnalyzer';
import { RoutingCanvas } from './components/cashflow/RoutingCanvas';
import { SurplusSplit } from './components/cashflow/SurplusSplit';
import { AllocatorDrawer } from './components/drawer/AllocatorDrawer';
import { NoiseOverlay } from './components/effects/NoiseOverlay';
import { FundPanel } from './components/fund/FundPanel';
import { Footer } from './components/Footer';
import { Header } from './components/header/Header';
import { HeroCard } from './components/hero/HeroCard';
import { PacingCard } from './components/overview/PacingCard';
import { GoalGrid } from './components/goals/GoalGrid';
import { VaultWall } from './components/vaults/VaultWall';
import { Announcer } from './components/ui/Announcer';
import { AreaNote } from './components/ui/AreaNote';
import { OfflineBar } from './components/ui/OfflineBar';
import { SectionBoundary } from './components/ui/SectionBoundary';
import { SectionHeader } from './components/ui/SectionHeader';
import { SkipLink } from './components/ui/SkipLink';
import { Toasts } from './components/ui/Toasts';
import { Intro, introWanted } from './motion/Intro';
import type { Area } from './lib/access';
import { SmoothScrollProvider } from './motion/SmoothScroll';
import { useOpeningTimeline } from './motion/useOpeningTimeline';
import { useScrollMoments } from './motion/useScrollMoments';

// Its own chunk, over the first-load budget otherwise (P9). It mounts closed with the page, so the chunk
// arrives during the load and a click never waits for it or sends a request (P10).
const GoalDialogs = lazy(() => import('./components/goals/GoalDialogs'));

const SECTIONS: { id: string; name: string; title: string; intro: string; areas: Area[] }[] = [
  {
    id: 'targets',
    areas: ['deposits', 'goals'],
    name: 'Purchase targets',
    title: 'Purchase targets',
    intro:
      'Star one goal as your Primary Focus and every unassigned rupee of surplus goes to it. Quick deposits come out of what is safe to spend.',
  },
  {
    id: 'cashflow',
    areas: ['goals', 'rules'],
    name: 'Cashflow',
    title: 'Cashflow',
    intro: 'Every leak you plug goes to your Primary Focus. The ledger shows how many days each one buys back.',
  },
  {
    id: 'vaults',
    areas: ['vaults'],
    name: 'Vaults',
    title: 'Vaults',
    intro:
      'Where the money actually sleeps. Seal a vault to keep its cash out of what is safe to spend. To break a seal, slide it all the way across.',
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
        <div className="mx-auto max-w-[1360px] px-5 pt-5 md:px-10">
          <SectionBoundary name="Header">
            <Header />
          </SectionBoundary>
          <OfflineBar />
          <main id="main" tabIndex={-1} className="outline-none">
            <h1 className="sr-only">Fluff Fund</h1>
            <SectionBoundary name="Overview">
              <HeroCard>
                <div className="mt-6 grid grid-cols-12 gap-6">
                  <div data-rise className="col-span-12">
                    <PacingCard />
                  </div>
                </div>
              </HeroCard>
            </SectionBoundary>
            {SECTIONS.map((s) => (
              <section key={s.id} id={s.id} aria-labelledby={`${s.id}-title`}>
                <SectionHeader id={s.id} title={s.title} intro={s.intro} />
                {/* Empty while every switch is on; the negative margin tucks a note under the header's rule. */}
                <div className="-mt-3 mb-6 flex flex-col gap-1 empty:hidden">
                  {s.areas.map((a) => (
                    <AreaNote key={a} area={a} />
                  ))}
                </div>
                <SectionBoundary name={s.name}>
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
                </SectionBoundary>
              </section>
            ))}
          </main>
          <Footer />
        </div>
        <SectionBoundary name="Notifications">
          <Toasts />
        </SectionBoundary>
        <SectionBoundary name="Allocator drawer">
          <AllocatorDrawer />
        </SectionBoundary>
        <SectionBoundary name="Edit and delete goal">
          <Suspense fallback={null}>
            <GoalDialogs />
          </Suspense>
        </SectionBoundary>
        <SectionBoundary name="Sharing and activity">
          <FundPanel />
        </SectionBoundary>
      </SmoothScrollProvider>
    </MotionConfig>
  );
}
