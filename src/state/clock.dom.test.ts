// @vitest-environment happy-dom
import { afterEach, expect, test, vi } from 'vitest';
import { setNowForTests, subscribeDay } from './clock';

afterEach(() => setNowForTests(null));

test('subscribeDay fires on visibilitychange after the day changed', () => {
  setNowForTests(new Date(2026, 11, 10, 22));
  const cb = vi.fn();
  const off = subscribeDay(cb);
  setNowForTests(new Date(2026, 11, 11, 7)); // The laptop slept through midnight.
  document.dispatchEvent(new Event('visibilitychange'));
  expect(cb).toHaveBeenCalledTimes(1);
  off();
});
