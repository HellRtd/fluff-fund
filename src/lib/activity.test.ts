import { describe, expect, it } from 'vitest';
import { activityLine, activityTime } from './activity';

// Local dates: the suite runs in UTC and in Asia/Colombo, and the list reads the viewer's own clock.
const today = new Date(2026, 11, 18, 15, 30);

describe('activityLine', () => {
  it('puts the name before the phrase', () => {
    expect(activityLine('Member', 'added Rs 5,000 to Leica Q3.')).toBe('Member added Rs 5,000 to Leica Q3.');
    expect(activityLine('You', 'sealed Money Market Fund.')).toBe('You sealed Money Market Fund.');
  });
});

describe('activityTime', () => {
  it('reads Just now while the server time is pending', () => {
    expect(activityTime(null, today)).toBe('Just now');
  });

  it('reads the clock time for a change made today', () => {
    expect(activityTime(new Date(2026, 11, 18, 10, 42), today)).toBe('10:42');
    expect(activityTime(new Date(2026, 11, 18, 9, 5), today)).toBe('9:05');
    expect(activityTime(new Date(2026, 11, 18, 0, 0), today)).toBe('0:00');
  });

  // CI runs the suite a second time with TZ=Asia/Colombo (UTC+5:30).
  it.runIf(Intl.DateTimeFormat().resolvedOptions().timeZone === 'Asia/Colombo')('reads Colombo time in Colombo', () => {
    expect(activityTime(new Date('2026-12-18T05:12:00Z'), new Date('2026-12-18T10:00:00Z'))).toBe('10:42');
    // 20:00 UTC on 17 Dec is 01:30 on 18 Dec in Colombo: today there.
    expect(activityTime(new Date('2026-12-17T20:00:00Z'), new Date('2026-12-18T10:00:00Z'))).toBe('1:30');
  });

  it('reads the day and month for a change made before today', () => {
    expect(activityTime(new Date(2026, 11, 17, 10, 42), today)).toBe('17 Dec');
    expect(activityTime(new Date(2026, 11, 17, 23, 59), today)).toBe('17 Dec');
  });

  it('follows the local day around midnight', () => {
    const justAfterMidnight = new Date(2026, 11, 18, 0, 10);
    expect(activityTime(new Date(2026, 11, 18, 0, 5), justAfterMidnight)).toBe('0:05');
    expect(activityTime(new Date(2026, 11, 17, 23, 55), justAfterMidnight)).toBe('17 Dec');
  });
});
