import { describe, expect, test } from 'vitest';
import { bentoSpans } from './layout';

describe('bentoSpans', () => {
  test('primary first row, then normal rows', () => {
    expect(bentoSpans(5, true)).toEqual({ goals: [6, 3, 3, 4, 4], slot: 4 });
    expect(bentoSpans(4, true)).toEqual({ goals: [6, 3, 3, 6], slot: 6 });
    expect(bentoSpans(3, true)).toEqual({ goals: [6, 3, 3], slot: 12 });
    expect(bentoSpans(1, true)).toEqual({ goals: [6], slot: 6 });
  });
  test('no primary', () => {
    expect(bentoSpans(5, false)).toEqual({ goals: [4, 4, 4, 4, 4], slot: 4 });
    expect(bentoSpans(0, false)).toEqual({ goals: [], slot: 12 });
  });
  test('eight goals leave no slot', () => {
    expect(bentoSpans(8, true)).toEqual({ goals: [6, 3, 3, 4, 4, 4, 6, 6], slot: null });
  });
});
