import { useEffect, useRef } from 'react';
import { useApp } from '../../state/store';

/** The page's single polite live region. A repeated message is cleared, then re-set a frame later, so it speaks again. */
export function Announcer() {
  const message = useApp((s) => s.ui.announcement);
  const id = useApp((s) => s.ui.announcementId);
  const region = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = region.current;
    if (!el) return;
    el.textContent = '';
    const frame = requestAnimationFrame(() => {
      el.textContent = message;
    });
    return () => cancelAnimationFrame(frame);
  }, [message, id]);

  return <div ref={region} role="status" aria-live="polite" aria-atomic="true" className="sr-only" />;
}
