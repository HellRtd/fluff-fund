import { expect, test } from 'vitest';
import {
  accessSentence,
  AREAS,
  canChange,
  DEFAULT_SWITCHES,
  isSwitches,
  normalizeEmail,
  offReason,
  type Switches,
} from './access';

const allOn: Switches = { deposits: true, goals: true, vaults: true, rules: true, backups: true };
const allOff: Switches = { deposits: false, goals: false, vaults: false, rules: false, backups: false };

test('accessSentence with the defaults', () =>
  expect(accessSentence('Member', DEFAULT_SWITCHES)).toBe(
    'Member can add money to goals and change goals. Member cannot change vault seals, change savings rules or restore backups.',
  ));

test('accessSentence with every switch on', () =>
  expect(accessSentence('Member', allOn)).toBe(
    'Member can add money to goals, change goals, change vault seals, change savings rules and restore backups.',
  ));

test('accessSentence with every switch off', () =>
  expect(accessSentence('Member', allOff)).toBe('Member can see the fund and change nothing.'));

test('canChange: the owner always can; a member follows the switch', () => {
  for (const area of AREAS) {
    expect(canChange('owner', allOff, area)).toBe(true);
    expect(canChange('member', allOff, area)).toBe(false);
    expect(canChange('member', allOn, area)).toBe(true);
  }
  expect(canChange('member', DEFAULT_SWITCHES, 'goals')).toBe(true);
  expect(canChange('member', DEFAULT_SWITCHES, 'vaults')).toBe(false);
});

test('offReason names the area', () => expect(offReason('vaults')).toBe('The owner has turned off vault changes.'));

test('isSwitches accepts exactly the five boolean keys', () => {
  expect(isSwitches(DEFAULT_SWITCHES)).toBe(true);
  expect(isSwitches({ ...allOn, extra: true })).toBe(false);
  expect(isSwitches({ ...allOn, goals: 'yes' })).toBe(false);
  const { backups: _backups, ...four } = allOn;
  expect(isSwitches(four)).toBe(false);
  expect(isSwitches(null)).toBe(false);
  expect(isSwitches([])).toBe(false);
});

test('normalizeEmail', () => {
  expect(normalizeEmail(' Member@Example.com ')).toBe('member@example.com');
  expect(normalizeEmail('member@')).toBeNull();
  expect(normalizeEmail('member@example')).toBeNull();
  expect(normalizeEmail('member name@example.com')).toBeNull();
  expect(normalizeEmail('')).toBeNull();
});
