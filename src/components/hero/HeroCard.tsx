import { Pause, Play } from 'lucide-react';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { formatDate } from '../../lib/dates';
import { interestThisMonthCents } from '../../lib/finance';
import { formatMoney } from '../../lib/money';
import { gsap, MOTION_OK, useGSAP } from '../../motion/gsap';
import { useApp, useModel } from '../../state/store';
import { now } from '../../state/clock';
import { UnassignedPill } from '../header/UnassignedPill';
import { Card } from '../ui/Card';
import { Odometer } from '../ui/Odometer';
import { VelocityChart } from './VelocityChart';

const RS_PREFIX = /^Rs /;

/** Interest ticks once a second into the DOM node directly; React never re-renders for it. */
function InterestTicker() {
  const node = useRef<HTMLSpanElement>(null);
  const vaults = useApp((s) => s.data.vaults);
  const paused = useApp((s) => s.ui.livePaused);
  const { vaultTotals } = useModel();

  useEffect(() => {
    const write = () => {
      const at = now();
      const cents = vaults.reduce((sum, v) => sum + interestThisMonthCents(vaultTotals[v.id] ?? 0, v.apyBps, at), 0);
      if (node.current) node.current.textContent = formatMoney(cents, { decimals: 6, sign: true });
    };
    write();
    if (paused) return;
    const timer = setInterval(write, 1000);
    return () => clearInterval(timer);
  }, [vaults, vaultTotals, paused]);

  return <span ref={node} className="font-mono text-[15px] text-growth tnum" />;
}

/** `children` render after the card, inside the Overview section: the rows under the hero. */
export function HeroCard({ children }: { children?: ReactNode }) {
  const model = useModel();
  const paused = useApp((s) => s.ui.livePaused);
  const setLivePaused = useApp((s) => s.setLivePaused);
  const section = useRef<HTMLElement>(null);
  const figures = useRef<HTMLDivElement>(null);

  const primary = model.goals.find((g) => g.isPrimary);
  const next = useMemo(
    () =>
      model.goals
        .filter((g) => !g.funded && Number.isFinite(g.etaDays))
        .sort((a, b) => a.etaDays - b.etaDays)[0],
    [model],
  );
  const fundedCount = model.goals.filter((g) => g.funded).length;
  const total = formatMoney(model.totalSavedCents);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        gsap.fromTo(
          figures.current,
          { opacity: 1 },
          {
            opacity: 0.5,
            ease: 'none',
            scrollTrigger: { trigger: section.current, start: 'top top', end: 'bottom top', scrub: true },
          },
        );
      });
    },
    { scope: section },
  );

  return (
    <section ref={section} id="overview" aria-labelledby="overview-title" className="pt-10 md:pt-14">
      <h2 id="overview-title" tabIndex={-1} className="visually-hidden">
        Overview
      </h2>
      <Card radius="hero" className="px-5 pt-7 pb-6 md:px-10 md:pt-10 md:pb-8">
        {/* Negative speed: the figures move slower than the page, trailing it by about 40 px. */}
        {/* z-10: the pill's dialog (below md) opens over the chart that follows. */}
        <div ref={figures} data-scroll data-scroll-speed="-0.045" className="relative z-10">
          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-6">
            <div className="min-w-0">
              {/* The opening splits the hidden copy into lines; the sr-only copy is what is read. */}
              <p className="m-0 text-[13px] text-muted">
                <span className="sr-only">Total allocated capital</span>
                <span data-anim="hero-label" aria-hidden="true" className="block">
                  Total allocated capital
                </span>
              </p>
              <div className="mt-3 flex items-end font-serif text-[clamp(40px,8vw,112px)] leading-[1.05] tracking-[-0.03em] whitespace-nowrap">
                <span aria-hidden="true" className="mr-[0.2em] mb-[0.2em] text-[0.4em] text-muted">
                  Rs
                </span>
                <Odometer value={total.replace(RS_PREFIX, '')} ariaLabel={total} />
              </div>
              {/* From md the pill sits in the header instead; display: none keeps one copy in the tree. */}
              <div className="mt-4 md:hidden">
                <UnassignedPill placement="hero" />
              </div>
            </div>
            <div className="md:text-right">
              <p className="m-0 text-[13px] text-muted">
                <span className="sr-only">Monthly savings velocity</span>
                <span data-anim="hero-label" aria-hidden="true" className="block">
                  Monthly savings velocity
                </span>
              </p>
              <p className="m-0 mt-2.5 font-serif text-[44px] leading-[1.05] tracking-[-0.02em] tnum sm:text-[52px]">
                {formatMoney(model.velocityCents)}
                <span className="ml-0.5 text-xl text-muted"> a month</span>
              </p>
              <p className="m-0 mt-2 text-[13px] text-growth">
                {primary
                  ? `${formatMoney(Math.max(0, model.leftoverCents))} a month goes to ${primary.goal.shortName}`
                  : 'Star a goal to put the leftover to work'}
              </p>
            </div>
          </div>
        </div>

        <VelocityChart model={model} />

        <div className="mt-7 grid border-t border-fg/8 md:grid-cols-3">
          <div className="pt-[18px] pb-4 md:pr-5 md:pb-0">
            <p className="m-0 text-xs text-muted">Next to fund</p>
            <p className="m-0 mt-1.5 font-medium">{next ? next.goal.name : 'Nothing scheduled'}</p>
            {next?.etaDate && <p className="m-0 mt-0.5 font-mono text-xs text-muted tnum">{formatDate(next.etaDate)}</p>}
          </div>
          <div className="border-t border-fg/8 pt-[18px] pb-4 md:border-t-0 md:border-l md:px-5 md:pb-0">
            <p className="m-0 text-xs text-muted">Goals funded</p>
            <p className="m-0 mt-1.5 font-mono text-lg tnum">
              {fundedCount} of {model.goals.length}
            </p>
          </div>
          <div className="border-t border-fg/8 pt-[18px] md:border-t-0 md:border-l md:pl-5">
            <p className="m-0 text-xs text-muted">Interest this month</p>
            <div className="mt-0.5 flex flex-wrap items-center justify-between gap-3">
              <InterestTicker />
              <button
                type="button"
                onClick={() => setLivePaused(!paused)}
                className="inline-flex h-11 items-center gap-2 rounded-full border border-control px-3.5 text-xs whitespace-nowrap text-ink transition-colors hover:bg-fg/5 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent"
              >
                {paused ? (
                  <Play size={14} strokeWidth={1.5} aria-hidden="true" />
                ) : (
                  <Pause size={14} strokeWidth={1.5} aria-hidden="true" />
                )}
                {paused ? 'Resume live figures' : 'Pause live figures'}
              </button>
            </div>
          </div>
        </div>
      </Card>
      {children}
    </section>
  );
}
