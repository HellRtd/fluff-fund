import { describe, expect, it } from 'vitest';
import {
  DAYS_PER_MONTH, addDays, formatDate, formatDays, formatLongDate,
  formatMonthLabel, formatShortDate, monthsLabel,
} from './dates';

describe('dates', () => {
  it('has the average month length', () => {
    expect(DAYS_PER_MONTH).toBe(30.436875);
  });
  it('formats day-first dates', () => {
    expect(formatDate(addDays(new Date(2026, 11, 10), 71))).toBe('19 Feb 2027');
    expect(formatDate(new Date(2027, 8, 14))).toBe('14 Sep 2027');
    expect(formatLongDate(new Date(2027, 1, 19))).toBe('19 February 2027');
    expect(formatShortDate(new Date(2026, 11, 8))).toBe('8 Dec');
    expect(formatMonthLabel(new Date(2027, 0, 15))).toBe('Jan ’27');
  });
  it('labels months and days', () => {
    expect(monthsLabel(70.9124)).toBe('2.3 mo');
    expect(formatDays(1)).toBe('1 day');
    expect(formatDays(15)).toBe('15 days');
  });
});
