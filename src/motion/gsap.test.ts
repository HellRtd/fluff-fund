// @vitest-environment happy-dom
import { expect, test, vi } from 'vitest';

test('ScrollTrigger queues no empty repaint frame when it registers', async () => {
  const queued = vi.spyOn(globalThis, 'requestAnimationFrame');
  await import('./gsap');
  const names = queued.mock.calls.map(([callback]) => callback.name);
  expect(names).not.toContain('_rafBugFix');
});
