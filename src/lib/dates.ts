export const DAYS_PER_MONTH = 30.436875;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function addDays(date: Date, days: number): Date {
  const d = new Date(date.getTime());
  d.setDate(d.getDate() + days);
  return d;
}

export function formatDate(d: Date): string {
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatLongDate(d: Date): string {
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

export function formatShortDate(d: Date): string {
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export function formatMonthLabel(d: Date): string {
  return `${MONTHS[d.getMonth()]} ’${String(d.getFullYear() % 100).padStart(2, '0')}`;
}

export function monthsLabel(days: number): string {
  return `${(days / DAYS_PER_MONTH).toFixed(1)} mo`;
}

export function formatDays(n: number): string {
  return `${n} ${n === 1 ? 'day' : 'days'}`;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** `YYYY-MM-DD` from the local date fields. */
export function localDayKey(at: Date): string {
  return `${at.getFullYear()}-${pad2(at.getMonth() + 1)}-${pad2(at.getDate())}`;
}
