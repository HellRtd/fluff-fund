import { afterEach, expect, test, vi } from 'vitest';
import { localDayKey, setNowForTests, subscribeDay, subscribeTick, today } from './clock';

afterEach(() => {
  vi.useRealTimers();
  setNowForTests(null);
});

test('localDayKey uses local fields', () => {
  expect(localDayKey(new Date(2026, 11, 10, 23, 59))).toBe('2026-12-10');
});

test('today stays one object within a day and changes after midnight', () => {
  setNowForTests(new Date(2026, 11, 10, 9));
  const a = today();
  setNowForTests(new Date(2026, 11, 10, 23, 59));
  expect(today()).toBe(a);
  setNowForTests(new Date(2026, 11, 11, 0, 0, 1));
  expect(today()).not.toBe(a);
  expect(localDayKey(today())).toBe('2026-12-11');
});

test('subscribeDay fires once just after local midnight', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 10, 23, 59, 0));
  setNowForTests(null);
  const cb = vi.fn();
  const off = subscribeDay(cb);
  vi.advanceTimersByTime(60_999);
  expect(cb).not.toHaveBeenCalled();
  vi.advanceTimersByTime(2);
  expect(cb).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(5_000);
  expect(cb).toHaveBeenCalledTimes(1);
  off();
});

test('subscribeTick shares one interval and stops when the last subscriber leaves', () => {
  vi.useFakeTimers();
  const a = vi.fn();
  const b = vi.fn();
  const offA = subscribeTick(a);
  const offB = subscribeTick(b);
  expect(vi.getTimerCount()).toBe(1);
  vi.advanceTimersByTime(3_000);
  expect(a).toHaveBeenCalledTimes(3);
  expect(b).toHaveBeenCalledTimes(3);
  offA();
  offB();
  expect(vi.getTimerCount()).toBe(0);
});

test('the shared tick notices a new day when a laptop wakes with no event', () => {
  vi.useFakeTimers();
  setNowForTests(new Date(2026, 11, 10, 22));
  const onDay = vi.fn();
  const offDay = subscribeDay(onDay);
  const offTick = subscribeTick(() => {});
  setNowForTests(new Date(2026, 11, 11, 7)); // Woke 9 hours later; the midnight timer still has 2 hours to run.
  vi.advanceTimersByTime(1_000);
  expect(onDay).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(1_000);
  expect(onDay).toHaveBeenCalledTimes(1);
  offTick();
  offDay();
});
