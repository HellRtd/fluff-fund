// The fund as Firestore documents, and back (architecture P2, P4). Pure: no Firebase import.
// toDocs and diffDocs feed the writer; fromDocs rebuilds an AppState from a snapshot and
// runs it through migrateState, so a document from the network is untrusted input.
import type { Area } from './access';
import type { Cents } from './money';
import { migrateState } from './storage';
import type { AppState } from './types';

export const FUND_ID = 'main';

export type Collection = 'goals' | 'vaults' | 'ledger' | 'rules';
export const COLLECTIONS: readonly Collection[] = ['goals', 'vaults', 'ledger', 'rules'];

export type DocPath = 'fund' | `${Collection}/${string}`;
export type DocData = Record<string, unknown>;

export interface FundDocs {
  fund: DocData;
  goals: Record<string, DocData>;
  vaults: Record<string, DocData>;
  ledger: Record<string, DocData>;
  rules: Record<string, DocData>;
}

export interface RawFund {
  fund: unknown;
  goals: unknown[];
  vaults: unknown[];
  ledger: unknown[];
  rules: unknown[];
}

export interface DocWrite {
  path: DocPath;
  op: 'set' | 'update' | 'delete';
  data?: DocData;
  prev?: DocData;
}

export type ChangeArea = Area | 'people';
export type ChangeKind = 'move' | 'spend' | 'replace' | 'edit';
export interface ChangeMeta {
  area: ChangeArea;
  kind: ChangeKind;
  text: string;
  subject: string;
}

const FUND_FIELDS = ['version', 'seededAt', 'profile', 'primaryGoalId', 'redirectedIds', 'autoSweep'] as const;
/** Fields the server adds. They never reach the AppState. */
const SERVER_FIELDS = ['order', 'changeId', 'ownerUid', 'ownerName', 'changedBy'] as const;

type Item = { id: string };
const asData = (item: object): DocData => ({ ...item });

function fundDoc(state: AppState): DocData {
  const doc: DocData = {};
  for (const key of FUND_FIELDS) doc[key] = state[key];
  return doc;
}

function itemDocs(items: readonly Item[]): Record<string, DocData> {
  const out: Record<string, DocData> = {};
  items.forEach((item, order) => {
    out[item.id] = { ...asData(item), order };
  });
  return out;
}

export function toDocs(state: AppState): FundDocs {
  return {
    fund: fundDoc(state),
    goals: itemDocs(state.goals),
    vaults: itemDocs(state.vaults),
    ledger: itemDocs(state.ledger),
    rules: itemDocs(state.rules),
  };
}

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function withoutServerFields(doc: Record<string, unknown>): Record<string, unknown> {
  const out = { ...doc };
  for (const key of SERVER_FIELDS) delete out[key];
  return out;
}

const orderOf = (v: unknown): number | null =>
  isRec(v) && typeof v.order === 'number' && Number.isFinite(v.order) ? v.order : null;
const idOf = (v: unknown): string => (isRec(v) && typeof v.id === 'string' ? v.id : '');

/** By `order`, then id. An item with no numeric `order` sorts after the numbered ones, by id. */
function sortItems(items: readonly unknown[]): unknown[] {
  return [...items].sort((a, b) => {
    const oa = orderOf(a);
    const ob = orderOf(b);
    if (oa !== null && ob !== null && oa !== ob) return oa - ob;
    if (oa !== null && ob === null) return -1;
    if (oa === null && ob !== null) return 1;
    const ia = idOf(a);
    const ib = idOf(b);
    return ia < ib ? -1 : ia > ib ? 1 : 0;
  });
}

const cleanItems = (items: readonly unknown[]): unknown[] =>
  sortItems(items).map((x) => (isRec(x) ? withoutServerFields(x) : x));

/** The validated state, or null when any document fails the storage rules. */
export function fromDocs(raw: RawFund): AppState | null {
  if (!isRec(raw.fund)) return null;
  return migrateState({
    ...withoutServerFields(raw.fund),
    goals: cleanItems(raw.goals),
    vaults: cleanItems(raw.vaults),
    ledger: cleanItems(raw.ledger),
    rules: cleanItems(raw.rules),
  });
}

/** Deep equality for stored values: numbers, strings, booleans, null, arrays and plain objects. */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (isRec(a) && isRec(b)) {
    const ka = Object.keys(a);
    return ka.length === Object.keys(b).length && ka.every((k) => k in b && same(a[k], b[k]));
  }
  return false;
}

function changedFields(before: DocData, after: DocData): { data: DocData; prev: DocData } | null {
  const data: DocData = {};
  const prev: DocData = {};
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (!same(before[key], after[key])) {
      data[key] = after[key];
      prev[key] = before[key];
    }
  }
  return Object.keys(data).length ? { data, prev } : null;
}

/** The writes that turn `before` into `after`, one per changed document. */
export function diffDocs(before: AppState, after: AppState): DocWrite[] {
  const writes: DocWrite[] = [];
  const fund = changedFields(fundDoc(before), fundDoc(after));
  if (fund) writes.push({ path: 'fund', op: 'update', ...fund });

  for (const collection of COLLECTIONS) {
    const was = itemDocs(before[collection]);
    const now = itemDocs(after[collection]);
    for (const [id, doc] of Object.entries(now)) {
      const old = was[id];
      const path: DocPath = `${collection}/${id}`;
      if (!old) {
        writes.push({ path, op: 'set', data: doc });
        continue;
      }
      // An unchanged item keeps its stored order even if the array shifted.
      const { order: _order, ...oldFields } = old;
      const { order: _newOrder, ...newFields } = doc;
      const changed = changedFields(oldFields, newFields);
      if (changed) writes.push({ path, op: 'update', ...changed });
    }
    for (const [id, doc] of Object.entries(was)) {
      if (!(id in now)) {
        const { order: _order, ...fields } = doc;
        writes.push({ path: `${collection}/${id}`, op: 'delete', prev: fields });
      }
    }
  }
  return writes;
}

/** The change in cents per goal (`savedCents`) and vault (`freeCashCents`). Zero changes are left out. */
export function moneyDeltas(before: AppState, after: AppState): Record<string, number> {
  const deltas: Record<string, number> = {};
  const track = (path: string, was: Cents, now: Cents) => {
    if (now !== was) deltas[path] = now - was;
  };
  const goals = new Map(before.goals.map((g) => [g.id, g.savedCents]));
  for (const g of after.goals) track(`goals/${g.id}`, goals.get(g.id) ?? 0, g.savedCents);
  for (const [id, cents] of goals) if (!after.goals.some((g) => g.id === id)) track(`goals/${id}`, cents, 0);
  const vaults = new Map(before.vaults.map((v) => [v.id, v.freeCashCents]));
  for (const v of after.vaults) track(`vaults/${v.id}`, vaults.get(v.id) ?? 0, v.freeCashCents);
  for (const [id, cents] of vaults) if (!after.vaults.some((v) => v.id === id)) track(`vaults/${id}`, cents, 0);
  return deltas;
}

/** The two figures an invite or sign-in screen shows about a fund. */
export function fundSummary(state: AppState): { goals: number; savedCents: Cents } {
  return { goals: state.goals.length, savedCents: state.goals.reduce((sum, g) => sum + g.savedCents, 0) };
}
