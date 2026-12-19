import { useId } from 'react';
import { activityLine, activityTime } from '../../lib/activity';
import { useToday } from '../../state/clock';
import { useActivity } from '../../state/session';
import { useApp } from '../../state/store';

/** A writer the names map no longer holds, such as a removed member. */
const UNKNOWN = 'Someone';

/**
 * The newest 100 changes, newest first, as the server records them. The viewer's own entries read
 * "You"; times follow the clock module's day (P3), so yesterday's "10:42" turns "17 Dec" at midnight.
 * `titled` adds the Activity heading, for the owner's panel, whose own title is Sharing.
 */
export function ActivityList({ titled }: { titled: boolean }) {
  const entries = useActivity();
  const uid = useApp((s) => s.session.uid);
  const names = useApp((s) => s.session.names);
  const today = useToday();
  const titleId = useId();

  return (
    <section aria-labelledby={titled ? titleId : undefined}>
      {titled && (
        <h3 id={titleId} className="m-0 font-serif text-[22px] leading-[1.2] font-normal tracking-[-0.01em]">
          Activity
        </h3>
      )}
      {entries.length === 0 ? (
        <p className="m-0 mt-2 text-sm leading-[1.5] text-muted">No changes yet. Changes either of you make appear here.</p>
      ) : (
        <ul className="m-0 mt-2 list-none p-0">
          {entries.map((e) => (
            <li key={e.id} className="flex items-baseline justify-between gap-4 border-b border-fg/8 py-2.5">
              <span className="text-sm leading-[1.4] text-ink">
                {activityLine(e.by === uid ? 'You' : (names[e.by] ?? UNKNOWN), e.text)}
              </span>
              <time
                dateTime={e.at?.toISOString()}
                className="flex-none font-mono text-[13px] whitespace-nowrap text-muted tnum"
              >
                {activityTime(e.at, today)}
              </time>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
