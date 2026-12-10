import { motion } from 'framer-motion';
import { useOpening } from '../../motion/opening';
import { springs } from '../../motion/springs';

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
const SLOT = 1.05;

interface OdometerProps {
  value: string;
  ariaLabel: string;
  className?: string;
}

/**
 * Each digit is a 0–9 column rolled on a spring. Slots clip vertically only, so user
 * letter-spacing never cuts a digit (WCAG 1.4.12). The reading comes from `ariaLabel`.
 */
export function Odometer({ value, ariaLabel, className = '' }: OdometerProps) {
  const revealed = useOpening((s) => s.revealed);
  const chars = [...value];
  let slot = 0;

  return (
    <span className={`inline-flex items-end leading-[1.05] whitespace-nowrap ${className}`}>
      <span className="sr-only">{ariaLabel}</span>
      <span aria-hidden="true" className="inline-flex items-end">
        {chars.map((ch, i) => {
          const key = chars.length - i; // keyed from the right: the ones digit stays the ones digit
          if (!/\d/.test(ch)) {
            // A mono comma has a full-width advance, so it keeps its own width there.
            return (
              <span key={key} className={`inline-block h-[1.05em] text-center ${ch === ',' ? 'w-[0.22em] in-[.font-mono]:w-auto' : ''}`}>
                {ch === ' ' ? '\u00a0' : ch}
              </span>
            );
          }
          const delay = slot++ * 0.06;
          return (
            <span key={key} className="inline-block h-[1.05em] w-[0.56em] overflow-y-clip text-center">
              <motion.span
                className="flex flex-col"
                initial={{ y: '0em' }}
                animate={{ y: revealed ? `${-SLOT * Number(ch)}em` : '0em' }}
                transition={{ ...springs.soft, delay }}
              >
                {DIGITS.map((d) => (
                  <span key={d} className="h-[1.05em]">
                    {d}
                  </span>
                ))}
              </motion.span>
            </span>
          );
        })}
      </span>
    </span>
  );
}
