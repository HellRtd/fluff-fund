import type { ComponentProps } from 'react';

const RADIUS = { hero: 'rounded-[32px]', card: 'rounded-[24px]', vault: 'rounded-[20px]' } as const;

type CardProps = ComponentProps<'div'> & { radius?: keyof typeof RADIUS };

/** Surface, 8% hairline, top-edge glow, the radius tier and a pointer spotlight on the border (see `.spotlight`). */
export function Card({ radius = 'card', className = '', children, onPointerMove, ...rest }: CardProps) {
  return (
    <div
      {...rest}
      onPointerMove={(e) => {
        // CSS variables only: no React state, so a moving pointer never re-renders the card.
        const box = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty('--x', `${e.clientX - box.left}px`);
        e.currentTarget.style.setProperty('--y', `${e.clientY - box.top}px`);
        onPointerMove?.(e);
      }}
      className={`spotlight relative border border-fg/8 bg-surface bg-[radial-gradient(120%_55%_at_50%_0%,var(--glow),transparent_60%)] ${RADIUS[radius]} ${className}`}
    >
      {children}
    </div>
  );
}
