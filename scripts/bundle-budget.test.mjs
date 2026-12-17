import { expect, test } from 'vitest';
import { checkBudget, firstLoadFiles } from './bundle-budget.mjs';

test('firstLoadFiles lists module scripts and preloads', () => {
  const html =
    '<script type="module" crossorigin src="/assets/index-a.js"></script><link rel="modulepreload" crossorigin href="/assets/react-b.js">';
  expect(firstLoadFiles(html)).toEqual(['/assets/index-a.js', '/assets/react-b.js']);
});

test('checkBudget flags a gzip total over 250 kB', () => {
  expect(checkBudget([{ name: 'a.js', bytes: 400_000, gzipBytes: 250_001 }])).toEqual([
    'First-load JavaScript is 250.0 kB gzip, over the 250 kB budget.',
  ]);
});

test('checkBudget flags a chunk over 500 kB', () => {
  expect(checkBudget([{ name: 'a.js', bytes: 500_001, gzipBytes: 1 }])).toEqual([
    'a.js is 500.0 kB, over the 500 kB chunk limit.',
  ]);
});

test('checkBudget passes within both limits', () => {
  expect(checkBudget([{ name: 'a.js', bytes: 1, gzipBytes: 1 }])).toEqual([]);
});

test('checkBudget fails when the page loads no JavaScript', () => {
  expect(checkBudget([])).toEqual(['dist/index.html loads no JavaScript. Build first, or check the page.']);
});

test('checkBudget counts only first-load files toward the gzip total', () => {
  const files = [
    { name: 'index.js', bytes: 1, gzipBytes: 1 },
    { name: 'later.js', bytes: 1, gzipBytes: 300_000, firstLoad: false },
  ];
  expect(checkBudget(files)).toEqual([]);
});

test('checkBudget holds a lazy chunk to the 500 kB limit', () => {
  const files = [
    { name: 'index.js', bytes: 1, gzipBytes: 1 },
    { name: 'later.js', bytes: 500_001, gzipBytes: 1, firstLoad: false },
  ];
  expect(checkBudget(files)).toEqual(['later.js is 500.0 kB, over the 500 kB chunk limit.']);
});
