// A backup is the AppState as indented JSON (architecture P4). Restore reads it through the same
// migration and validation as localStorage, so a backup from an older version still loads.
import { localDayKey } from './dates';
import { migrateState } from './storage';
import type { AppState } from './types';

/** The largest backup accepted. The seed state serializes to about 6.5 kB. */
export const BACKUP_MAX_BYTES = 1_000_000;

export function backupFileName(day: Date): string {
  return `fluff-fund-backup-${localDayKey(day)}.json`;
}

export function serializeBackup(state: AppState): string {
  return JSON.stringify(state, null, 2);
}

/** The state in a backup, migrated to the current version, or null for anything else. */
export function parseBackup(text: string): AppState | null {
  if (text.length > BACKUP_MAX_BYTES) return null;
  try {
    return migrateState(JSON.parse(text));
  } catch {
    return null;
  }
}
