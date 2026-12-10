import type { ComponentProps } from 'react';

const RADIUS = { hero: 'rounded-[32px]', card: 'rounded-[24px]', vault: 'rounded-[20px]' } as const;

type CardProps = ComponentProps<'div'> & { radius?: keyof typeof RADIUS };

/** Surface, 8% hairline, top-edge glow and the radius tier. */
export function Card({ radius = 'card', className = '', children, ...rest }: CardProps) {
  return (
    <div
      {...rest}
      className={`relative border border-fg/8 bg-surface bg-[radial-gradient(120%_55%_at_50%_0%,var(--glow),transparent_60%)] ${RADIUS[radius]} ${className}`}
    >
      {children}
    </div>
  );
}
