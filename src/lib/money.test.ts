import { describe, expect, it } from 'vitest';
import { formatCompact, formatMoney } from './money';

describe('formatMoney', () => {
  it('formats whole rupees with grouping', () => {
    expect(formatMoney(23882100)).toBe('Rs 238,821');
  });
  it('supports decimals', () => {
    expect(formatMoney(23882100, { decimals: 2 })).toBe('Rs 238,821.00');
    expect(formatMoney(1289438.3561643835, { decimals: 6, sign: true })).toBe('+Rs 12,894.383562');
  });
  it('uses a true minus for negatives', () => {
    expect(formatMoney(-500000)).toBe('−Rs 5,000');
  });
  it('adds a plus when signed', () => {
    expect(formatMoney(1000000, { sign: true })).toBe('+Rs 10,000');
  });
});

describe('formatCompact', () => {
  it('formats millions and thousands', () => {
    expect(formatCompact(794700000)).toBe('Rs 7.9M');
    expect(formatCompact(1000000000)).toBe('Rs 10M');
    expect(formatCompact(50000000)).toBe('Rs 500k');
  });
});
