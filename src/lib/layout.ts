const PRIMARY_ROWS: Record<number, readonly number[]> = { 1: [12], 2: [6, 6], 3: [6, 3, 3] };
const NORMAL_ROWS: Record<number, readonly number[]> = { 1: [12], 2: [6, 6], 3: [4, 4, 4] };

/** Literal class map so Tailwind sees every name. */
export const LG_SPAN: Record<3 | 4 | 6 | 12, string> = {
  3: 'lg:col-span-3',
  4: 'lg:col-span-4',
  6: 'lg:col-span-6',
  12: 'lg:col-span-12',
};

/** Column spans on a 12-column grid: goals plus a trailing new-goal slot while fewer than 8 goals exist. */
export function bentoSpans(count: number, hasPrimary: boolean): { goals: number[]; slot: number | null } {
  const items = count + (count < 8 ? 1 : 0);
  const spans: number[] = [];
  let left = items;
  if (hasPrimary && left > 0) {
    const n = Math.min(3, left);
    spans.push(...(PRIMARY_ROWS[n] ?? []));
    left -= n;
  }
  while (left > 0) {
    const n = Math.min(3, left);
    spans.push(...(NORMAL_ROWS[n] ?? []));
    left -= n;
  }
  return count < 8 ? { goals: spans.slice(0, count), slot: spans[count] ?? null } : { goals: spans, slot: null };
}
