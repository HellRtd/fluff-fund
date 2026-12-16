import { computeModel } from '../lib/finance';
import type { AppState, Model } from '../lib/types';
import { localDayKey } from './clock';

const cache = new WeakMap<AppState, { key: string; model: Model }>();

/** The model for this data on this local day, computed once per data change or new day (architecture P3). */
export function modelFor(data: AppState, day: Date): Model {
  const key = localDayKey(day);
  const hit = cache.get(data);
  if (hit && hit.key === key) return hit.model;
  const model = computeModel(data, day);
  cache.set(data, { key, model });
  return model;
}
