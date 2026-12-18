// The five switches that limit what the invited person can change (architecture P2, P4).
// Pure: the Firestore rules, the store and the screens all read the same names and sentences.

export type Area = 'deposits' | 'goals' | 'vaults' | 'rules' | 'backups';
export type Role = 'owner' | 'member';
export type Switches = Record<Area, boolean>;

export const AREAS: readonly Area[] = ['deposits', 'goals', 'vaults', 'rules', 'backups'];

export const DEFAULT_SWITCHES: Switches = { deposits: true, goals: true, vaults: false, rules: false, backups: false };

export const AREA_LABEL: Record<Area, string> = {
  deposits: 'Deposits',
  goals: 'Goals',
  vaults: 'Vaults',
  rules: 'Savings rules',
  backups: 'Backups',
};

/** What the person can do while the switch is on. */
export const AREA_ALLOWS: Record<Area, string> = {
  deposits: 'add money to goals',
  goals: 'change goals',
  vaults: 'change vault seals',
  rules: 'change savings rules',
  backups: 'restore backups',
};

/** What the owner has turned off while the switch is off. */
export const AREA_OFF: Record<Area, string> = {
  deposits: 'deposits',
  goals: 'goal changes',
  vaults: 'vault changes',
  rules: 'savings rule changes',
  backups: 'backup restores',
};

/** The owner can change every area. A member can change an area only while its switch is on. */
export function canChange(role: Role, switches: Switches, area: Area): boolean {
  return role === 'owner' || switches[area];
}

export const offReason = (area: Area): string => `The owner has turned off ${AREA_OFF[area]}.`;

/** "a", "a and b", "a, b and c". */
function joinList(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

export function accessSentence(name: string, switches: Switches): string {
  const on = AREAS.filter((a) => switches[a]).map((a) => AREA_ALLOWS[a]);
  const off = AREAS.filter((a) => !switches[a]).map((a) => AREA_ALLOWS[a]);
  if (on.length === 0) return `${name} can see the fund and change nothing.`;
  const can = `${name} can ${joinList(on)}.`;
  return off.length === 0 ? can : `${can} ${name} cannot ${joinList(off).replace(' and ', ' or ')}.`;
}

export function isSwitches(v: unknown): v is Switches {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const keys = Object.keys(v);
  return keys.length === AREAS.length && AREAS.every((a) => typeof (v as Record<string, unknown>)[a] === 'boolean');
}

/** Trimmed, lower case, and shaped local@domain.tld. Anything else is null. */
export function normalizeEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  return /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email) ? email : null;
}
