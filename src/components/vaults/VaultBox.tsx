import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { safeToSpendCents } from '../../lib/finance';
import { formatMoney } from '../../lib/money';
import type { Goal, Vault } from '../../lib/types';
import { springs } from '../../motion/springs';
import { appStore, useApp } from '../../state/store';
import { Card } from '../ui/Card';
import { HoldToBreak } from './HoldToBreak';
import { InterestTicker, useInterestReading } from './InterestTicker';
import { WaxSeal } from './WaxSeal';

const SHADE_PCT = [100, 72, 50, 34, 22, 14, 10, 8];
const shade = (i: number) =>
  `color-mix(in srgb, var(--accent) ${SHADE_PCT[i % SHADE_PCT.length]}%, var(--shade-base))`;
const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent';

interface VaultBoxProps {
  vault: Vault;
  totalCents: number;
  goals: Goal[];
}

export function VaultBox({ vault, totalCents, goals }: VaultBoxProps) {
  const open = useApp((s) => s.ui.openVaultId === vault.id);
  const [stamp, setStamp] = useState(false);
  const sealButton = useRef<HTMLButtonElement>(null);
  const sealedRow = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  const reading = useInterestReading(totalCents, vault.apyBps);
  const drawerId = `vault-drawer-${vault.id}`;

  // After the control swaps (Seal vault <-> hold button), keep keyboard focus on the new control.
  // Runs every render so the flag is spent on the next one, whether or not `sealed` flipped.
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    const target = vault.sealed ? sealedRow.current?.querySelector<HTMLButtonElement>('[data-hold] button') : sealButton.current;
    target?.focus();
  });

  const seal = () => {
    const { sealVault, announce } = appStore.getState();
    moveFocus.current = true;
    setStamp(true);
    sealVault(vault.id);
    const safe = safeToSpendCents(appStore.getState().data.vaults);
    announce(`${vault.name} sealed. Safe to spend is now ${formatMoney(safe)}.`);
  };

  const unseal = () => {
    const { unsealVault, announce } = appStore.getState();
    moveFocus.current = true;
    setStamp(false);
    unsealVault(vault.id);
    announce(`Seal broken on ${vault.name}. Its free cash is now safe to spend.`);
  };

  const toggle = () => appStore.getState().setOpenVault(open ? null : vault.id);

  const parts = [
    ...goals.map((g, i) => ({ key: g.id, name: g.shortName, cents: g.savedCents, bg: shade(i) })),
    { key: 'free', name: 'Free cash', cents: vault.freeCashCents, bg: 'color-mix(in srgb, var(--fg) 18%, transparent)' },
  ];

  return (
    <Card radius="vault" className="overflow-hidden">
      <div
        className="p-[22px]"
        style={{
          backgroundImage:
            'repeating-linear-gradient(90deg, color-mix(in srgb, var(--fg) 1.2%, transparent) 0 1px, transparent 1px 3px)',
        }}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs text-muted">{vault.kind}</div>
            <h3 className="m-0 mt-1.5 font-serif text-[28px] leading-[1.02] font-normal">{vault.name}</h3>
          </div>
          <span className="rounded-full border border-fg/10 px-[9px] py-[5px] font-mono text-[11px] whitespace-nowrap text-muted tnum">
            {(vault.apyBps / 100).toFixed(2)}% a year
          </span>
        </div>

        <div className="mt-[22px] rounded-xl bg-plate p-4" style={{ boxShadow: 'var(--plate-shadow)' }}>
          <div className="font-mono text-xl tnum">{formatMoney(totalCents)}</div>
          <div className="mt-2 text-[13px] text-growth">
            <InterestTicker totalCents={totalCents} apyBps={vault.apyBps} />
          </div>
          <div className="mt-0.5 text-xs text-muted">Interest earned this month</div>
          <span className="sr-only">Interest this month: {reading}</span>
        </div>

        <div ref={sealedRow} className="mt-[18px] grid min-h-16 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-3">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={drawerId}
            aria-label={`Show what's inside ${vault.name}`}
            onClick={toggle}
            className={`col-start-2 row-start-1 grid size-12 shrink-0 place-items-center rounded-full border border-control bg-fg/3 hover:bg-fg/5 ${FOCUS}`}
          >
            <motion.span animate={{ rotate: open ? 180 : 0 }} transition={springs.soft} className="grid">
              <ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" />
            </motion.span>
          </button>
          {vault.sealed ? (
            <>
              {/* The seal sits above the hold button, which gets the full row (the chevron precedes it in the DOM, so Tab follows the visual order): at 174 px a shared row wrapped its label. */}
              <div className="col-start-1 row-start-1 justify-self-start">
                <WaxSeal stamp={stamp} />
              </div>
              <div data-hold className="col-span-2 row-start-2 flex">
                <HoldToBreak label="Hold to break seal" name={vault.name} onComplete={unseal} />
              </div>
            </>
          ) : (
            <button
              ref={sealButton}
              type="button"
              onClick={seal}
              className={`col-start-1 row-start-1 h-12 rounded-full border border-control px-3 text-xs text-ink hover:bg-fg/5 ${FOCUS}`}
            >
              Seal vault<span className="sr-only">: {vault.name}</span>
            </button>
          )}
        </div>
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={drawerId}
            key="drawer"
            initial={{ height: 0 }}
            animate={{ height: 'auto' }}
            exit={{ height: 0 }}
            transition={springs.soft}
            className="overflow-hidden"
          >
            <div className="border-t border-fg/6 bg-fg/3 px-[22px] pt-[18px] pb-[22px]">
              <div aria-hidden="true" className="flex h-2 gap-0.5 overflow-hidden rounded-full">
                {parts.map((p) => (
                  <span key={p.key} className="h-full" style={{ flex: Math.max(p.cents, 1), background: p.bg }} />
                ))}
              </div>
              <ul className="m-0 list-none p-0">
                {parts.map((p) => (
                  <li key={p.key} className="flex justify-between gap-2.5 pt-[9px] text-xs">
                    <span className="flex items-center gap-2 text-muted">
                      <span aria-hidden="true" className="size-2 rounded-xs" style={{ background: p.bg }} />
                      {p.name}
                    </span>
                    <span className="font-mono tnum">{formatMoney(p.cents)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  );
}
