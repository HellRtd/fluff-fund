import { LayoutGroup, motion, useReducedMotion, useSpring } from 'framer-motion';
import type { PointerEvent } from 'react';
import { springs } from '../../motion/springs';

export const SECTIONS = [
  { id: 'overview', label: 'Overview' },
  { id: 'targets', label: 'Purchase Targets', short: 'Targets' },
  { id: 'cashflow', label: 'Cashflow' },
  { id: 'vaults', label: 'Vaults' },
] as const;

type Variant = 'bar' | 'float';

interface NavPillProps {
  variant: Variant;
  active: string;
  onSelect(id: string): void;
}

const MAGNET = { stiffness: springs.snappy.stiffness, damping: springs.snappy.damping };
const clamp6 = (n: number) => Math.max(-6, Math.min(6, n));

function Tab({
  id,
  label,
  short,
  active,
  variant,
  onSelect,
}: {
  id: string;
  label: string;
  short?: string;
  active: boolean;
  variant: Variant;
  onSelect(id: string): void;
}) {
  const reduce = useReducedMotion();
  const x = useSpring(0, MAGNET);
  const y = useSpring(0, MAGNET);

  const pull = (e: PointerEvent<HTMLAnchorElement>) => {
    if (reduce || e.pointerType !== 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect();
    x.set(clamp6((e.clientX - (r.left + r.width / 2)) * 0.18));
    y.set(clamp6((e.clientY - (r.top + r.height / 2)) * 0.25));
  };
  const release = () => {
    x.set(0);
    y.set(0);
  };

  const size = variant === 'bar' ? 'px-3 text-[13px] xl:px-[18px]' : 'px-2.5 text-xs sm:px-4 sm:text-[13px]';
  return (
    <a
      href={`#${id}`}
      aria-current={active ? 'true' : undefined}
      onClick={(e) => {
        e.preventDefault();
        onSelect(id);
      }}
      onPointerMove={pull}
      onPointerLeave={release}
      className={`relative flex h-11 items-center rounded-full font-medium whitespace-nowrap no-underline focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent ${size} ${active ? 'text-ink' : 'text-muted hover:text-ink'}`}
    >
      {active && (
        <motion.span
          layoutId="nav-pill"
          aria-hidden="true"
          className="absolute inset-0 rounded-full bg-fg/10 shadow-[inset_0_0_0_1px_var(--control)]"
          transition={springs.snappy}
        />
      )}
      <motion.span className="relative" style={{ x, y }}>
        {short ? (
          <>
            <span className={variant === 'float' ? 'max-sm:sr-only' : ''}>{label.slice(0, -short.length)}</span>
            {short}
          </>
        ) : (
          label
        )}
      </motion.span>
    </a>
  );
}

/** Section tabs: a bar in the header from `lg`, a floating pill at the bottom below it. */
export function NavPill({ variant, active, onSelect }: NavPillProps) {
  const place =
    variant === 'bar'
      ? 'hidden lg:flex border-fg/6 bg-fg/[0.035]'
      : 'fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 border-fg/8 bg-glass backdrop-blur-md lg:hidden';
  return (
    <LayoutGroup id={`nav-${variant}`}>
      <nav aria-label="Sections" className={`gap-0.5 rounded-full border p-1 ${place}`}>
        {SECTIONS.map((s) => (
          <Tab
            key={s.id}
            id={s.id}
            label={s.label}
            short={'short' in s ? s.short : undefined}
            active={active === s.id}
            variant={variant}
            onSelect={onSelect}
          />
        ))}
      </nav>
    </LayoutGroup>
  );
}
