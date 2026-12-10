import { useState } from 'react';
import { ScrollTrigger, useGSAP } from '../motion/gsap';

/**
 * The section whose box crosses the middle of the viewport. One ScrollTrigger per id.
 * It tracks state for `aria-current`, so it runs under reduced motion too.
 */
export function useActiveSection(ids: readonly string[]): string {
  const [active, setActive] = useState(ids[0] ?? '');

  useGSAP(
    () => {
      for (const id of ids) {
        ScrollTrigger.create({
          trigger: `#${id}`,
          start: 'top 50%',
          end: 'bottom 50%',
          onToggle: (self) => {
            if (self.isActive) setActive(id);
          },
        });
      }
    },
    { dependencies: [ids.join(' ')] },
  );

  return active;
}
