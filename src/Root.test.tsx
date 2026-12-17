// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, test, vi } from 'vitest';
import { Root } from './Root';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// App's own hooks (the opening timeline and the scroll moments) run before any boundary inside it.
vi.mock('./App', () => ({
  default: () => {
    throw new Error('a motion hook failed');
  },
}));

test('a throw in App itself shows the root fallback', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(<Root />));
  expect(container.querySelector('h1')?.textContent).toBe('Fluff Fund could not be drawn.');
  act(() => root.unmount());
  container.remove();
});
