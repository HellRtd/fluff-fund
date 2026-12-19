import { canChange, offReason, type Area } from '../../lib/access';
import { useApp } from '../../state/store';

/** The owner's switch for `area` is off: says so under the section header. Offline is the bar's job. */
export function AreaNote({ area, className = '' }: { area: Area; className?: string }) {
  const off = useApp((s) => !canChange(s.session.role, s.session.switches, area));
  return off ? <p className={`m-0 text-[13px] text-muted ${className}`}>{offReason(area)}</p> : null;
}
