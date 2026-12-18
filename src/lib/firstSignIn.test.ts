import { describe, expect, test } from 'vitest';
import { firstSignIn } from './firstSignIn';
import { createSeedState } from './seed';

const now = new Date('2026-12-18T09:00:00Z');
const server = createSeedState(now);
const local = { ...createSeedState(now), primaryGoalId: 'tokyo' };

describe('firstSignIn', () => {
  test('a member always uses the server fund', () => {
    expect(firstSignIn('member', local, server, false)).toBe('use-server');
    expect(firstSignIn('member', local, null, false)).toBe('use-server');
    expect(firstSignIn('member', null, server, true)).toBe('use-server');
  });

  test('the owner with no server fund uploads the browser copy when it holds one', () => {
    expect(firstSignIn('owner', local, null, false)).toBe('upload-local');
  });

  test('the owner with no server fund and no browser copy uploads the seed', () => {
    expect(firstSignIn('owner', null, null, false)).toBe('upload-seed');
  });

  test('the owner with a server fund is asked when the browser copy is not linked yet', () => {
    expect(firstSignIn('owner', local, server, false)).toBe('ask');
  });

  test('the owner with a server fund uses it once the browser copy is linked', () => {
    expect(firstSignIn('owner', local, server, true)).toBe('use-server');
  });

  test('the owner with a server fund and no browser copy uses the server fund', () => {
    expect(firstSignIn('owner', null, server, false)).toBe('use-server');
  });
});
