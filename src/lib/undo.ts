// Field-level Undo (architecture P7). An Undo reverts only the fields its change wrote, on the fund as
// it stands now, so a change the other person made since stays. Pure: the store settles and commits
// the result like any change.
import { diffDocs, moneyDeltas, type ChangeArea, type ChangeKind, type Collection, type DocWrite } from './fundDocs';
import type { AppState } from './types';

/** One change as the store applied it. Its toast keeps it for Undo. */
export interface UndoRecord {
  before: AppState;
  after: AppState;
  area: ChangeArea;
  kind: ChangeKind;
  /** The change's activity phrase, as in its change record. */
  text: string;
  /** The change record the write created. An Undo of a move or spend names it in `undoes`. */
  changeId?: string;
}

export type UndoOutcome = { state: AppState } | { refused: true };

const REFUSED: UndoOutcome = { refused: true };

type Rec = Record<string, unknown>;
const rec = (item: object): Rec => item as Rec;

/** The cents field a move's deltas count. */
const MONEY: Partial<Record<Collection, string>> = { goals: 'savedCents', vaults: 'freeCashCents' };

/** The stored fields a write changed. `order` follows the item's place in its list, so it is left out. */
const changedKeys = (w: DocWrite | undefined): string[] => Object.keys(w?.data ?? {}).filter((key) => key !== 'order');

function splitPath(path: string): [Collection, string] {
  const slash = path.indexOf('/');
  return [path.slice(0, slash) as Collection, path.slice(slash + 1)];
}

/** True when `current` still holds every stored field the change from `before` to `after` wrote. */
export function showsChange(before: AppState, after: AppState, current: AppState): boolean {
  const laterAt = new Map(diffDocs(after, current).map((w) => [w.path, w]));
  return diffDocs(before, after).every((w) => {
    const later = laterAt.get(w.path);
    if (!later) return true;
    if (w.op === 'delete' || later.op === 'delete') return false;
    const laterKeys = new Set(changedKeys(later));
    return w.op === 'set' ? laterKeys.size === 0 : changedKeys(w).every((key) => !laterKeys.has(key));
  });
}

/**
 * The fund with `record` undone, or refused. Any kind but `move` refuses when a field the change
 * wrote differs now from `record.after`. A `move` reverses its cents as deltas on `current`, reverts
 * each other field only where it is unchanged, and refuses only when a goal or vault would go below
 * Rs 0 or no longer exists. With nothing changed since, the result is `record.before` itself.
 */
export function planUndo(record: UndoRecord, current: AppState): UndoOutcome {
  const since = diffDocs(record.after, current);
  if (since.length === 0) return { state: record.before };
  const laterAt = new Map(since.map((w) => [w.path, w]));
  const move = record.kind === 'move';

  const fund: Rec = { ...current };
  const lists: Record<Collection, Rec[]> = {
    goals: current.goals.map(rec),
    vaults: current.vaults.map(rec),
    ledger: current.ledger.map(rec),
    rules: current.rules.map(rec),
  };
  const recreated: { collection: Collection; index: number; item: Rec }[] = [];
  /** Items a move created, removed once their cents are back if nobody edited them since. */
  const created: { collection: Collection; id: string }[] = [];

  for (const w of diffDocs(record.before, record.after)) {
    const later = laterAt.get(w.path);
    const laterKeys = new Set(changedKeys(later));

    if (w.path === 'fund') {
      for (const key of changedKeys(w)) {
        if (laterKeys.has(key)) {
          if (!move) return REFUSED;
        } else {
          fund[key] = w.prev?.[key];
        }
      }
      continue;
    }

    const [collection, id] = splitPath(w.path);
    const money = move ? MONEY[collection] : undefined;
    const list = lists[collection];

    if (w.op === 'delete') {
      // The change deleted the item. It comes back where it stood, unless an item with its id exists again.
      if (later) return REFUSED;
      const index = record.before[collection].findIndex((item) => item.id === id);
      const item = rec(record.before[collection][index]!);
      recreated.push({ collection, index, item: money ? { ...item, [money]: 0 } : item });
      continue;
    }

    if (later?.op === 'delete') {
      // Deleted since. A move's cents into it cannot come back; the delta pass below refuses those.
      if (!move && (w.op === 'set' || changedKeys(w).length > 0)) return REFUSED;
      continue;
    }

    if (w.op === 'set') {
      const edited = [...laterKeys].some((key) => key !== money);
      if (edited) {
        if (!move) return REFUSED;
      } else if (move) {
        created.push({ collection, id });
      } else {
        lists[collection] = list.filter((item) => item.id !== id);
      }
      continue;
    }

    const index = list.findIndex((item) => item.id === id);
    let item = list[index]!;
    for (const key of changedKeys(w)) {
      if (key === money) continue;
      if (laterKeys.has(key)) {
        if (!move) return REFUSED;
      } else {
        item = { ...item, [key]: w.prev?.[key] };
      }
    }
    list[index] = item;
  }

  for (const { collection, index, item } of recreated.sort((a, b) => a.index - b.index)) {
    const list = lists[collection];
    list.splice(Math.min(index, list.length), 0, item);
  }

  if (move) {
    for (const [path, delta] of Object.entries(moneyDeltas(record.before, record.after))) {
      const [collection, id] = splitPath(path);
      const field = MONEY[collection]!;
      const list = lists[collection];
      const index = list.findIndex((item) => item.id === id);
      if (index < 0) return REFUSED;
      list[index] = { ...list[index], [field]: (list[index]![field] as number) - delta };
    }
    for (const { collection, id } of created) {
      const field = MONEY[collection];
      lists[collection] = lists[collection].filter((item) => item.id !== id || (field !== undefined && item[field] !== 0));
    }
  }

  for (const collection of ['goals', 'vaults'] as const) {
    const field = MONEY[collection]!;
    if (lists[collection].some((item) => (item[field] as number) < 0)) return REFUSED;
  }

  // Every field above came from one of the two AppStates, so the shape holds.
  return { state: { ...fund, ...lists } as unknown as AppState };
}
