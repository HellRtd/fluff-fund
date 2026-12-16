import { expect, test } from 'vitest';
import { backupFileName, BACKUP_MAX_BYTES, parseBackup, serializeBackup } from './backup';
import { createSeedState } from './seed';

const seed = createSeedState(new Date(2026, 11, 10, 12));

test('a backup round-trips', () => {
  expect(parseBackup(serializeBackup(seed))).toEqual(seed);
});

test('a version 1 backup migrates', () => {
  const { discretionaryBudgetCents: _budget, ...profile } = seed.profile;
  const v1 = { ...seed, version: 1, profile } as Record<string, unknown>;
  delete v1.autoSweep;
  delete v1.rules;
  const v1Text = JSON.stringify(v1);
  expect(parseBackup(v1Text)!.version).toBe(2);
});

test('a newer version is rejected', () => {
  expect(parseBackup(JSON.stringify({ ...seed, version: 3 }))).toBeNull();
});

test('valid JSON of the wrong shape is rejected', () => {
  expect(parseBackup('{"goals": 5}')).toBeNull();
  expect(parseBackup('[]')).toBeNull();
  expect(parseBackup('not json')).toBeNull();
});

test('text over 1 MB is rejected', () => {
  expect(BACKUP_MAX_BYTES).toBe(1_000_000);
  expect(parseBackup('x'.repeat(1_000_001))).toBeNull();
});

test('the file name carries the local date', () => {
  expect(backupFileName(new Date(2026, 11, 16, 9))).toBe('fluff-fund-backup-2026-12-16.json');
});
