import { motion } from 'framer-motion';
import { springs } from '../../motion/springs';

interface WaxSealProps {
  /** True only when the person just sealed this vault; seals present at first render sit still. */
  stamp: boolean;
}

/** The wrapper span is Task 8's GSAP handle. Framer Motion stays on the inner elements. */
export function WaxSeal({ stamp }: WaxSealProps) {
  return (
    <span data-anim="seal" className="relative inline-flex shrink-0">
      <motion.span
        role="img"
        aria-label="Sealed"
        initial={stamp ? { scale: 1.5, rotate: -14 } : false}
        animate={{ scale: 1, rotate: -8 }}
        transition={springs.bouncy}
        className="grid size-14 place-items-center rounded-full"
        style={{
          background: 'radial-gradient(circle at 35% 30%, #FFB27A, var(--accent-fill) 45%, #A3410A 100%)',
          boxShadow:
            '0 6px 18px -6px color-mix(in srgb, var(--accent-fill) 50%, transparent), inset 0 0 0 4px color-mix(in srgb, #A3410A 30%, transparent)',
        }}
      >
        <span aria-hidden="true" className="font-serif text-2xl italic" style={{ color: '#3D1503' }}>
          ff
        </span>
      </motion.span>
      {stamp && (
        <motion.span
          aria-hidden="true"
          initial={{ scale: 1, opacity: 0.7 }}
          animate={{ scale: 1.8, opacity: 0 }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          className="pointer-events-none absolute inset-0 rounded-full border-2 border-accent"
        />
      )}
    </span>
  );
}
