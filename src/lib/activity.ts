// The words and times of the activity list. Pure: the caller passes `today` from the clock module (P3).
import { formatShortDate, localDayKey } from './dates';

/** "Sam added Rs 5,000 to Leica Q3." The viewer's own entries pass the name 'You'. */
export function activityLine(name: string, text: string): string {
  return `${name} ${text}`;
}

/** 'Just now' while the server time is pending, '10:42' for a change today, '17 Dec' for an earlier day. */
export function activityTime(at: Date | null, today: Date): string {
  if (!at) return 'Just now';
  if (localDayKey(at) !== localDayKey(today)) return formatShortDate(at);
  return `${at.getHours()}:${String(at.getMinutes()).padStart(2, '0')}`;
}
