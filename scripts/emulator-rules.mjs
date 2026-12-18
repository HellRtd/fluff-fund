// Usage: node scripts/emulator-rules.mjs [--check]
// Without a flag: writes .emulator/firestore.rules, a copy of firestore.rules whose ownerUid()
// returns 'test-owner', the emulator's owner identity. The rule tests load the same copy.
// With --check: exits 1 while firestore.rules still holds the setup placeholder, so a deploy
// never ships rules that name no owner.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const PLACEHOLDER = 'OWNER_UID_NOT_SET';
export const TEST_OWNER_UID = 'test-owner';

const OWNER_FUNCTION = /function ownerUid\(\) \{ return '[^']*'; \}/;

/** The rules text with ownerUid() returning `uid`. Throws when the rules have no ownerUid() line. */
export function withOwner(rules, uid) {
  if (!OWNER_FUNCTION.test(rules)) throw new Error("firestore.rules has no `function ownerUid() { return '...'; }` line.");
  return rules.replace(OWNER_FUNCTION, `function ownerUid() { return '${uid}'; }`);
}

export const readRules = () => readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const rules = readRules();
  if (process.argv.includes('--check')) {
    if (rules.includes(PLACEHOLDER)) {
      console.error(`firestore.rules still names the owner as ${PLACEHOLDER}. Put the owner's Firebase user id in ownerUid() first.`);
      process.exit(1);
    }
    console.log('firestore.rules names an owner.');
  } else {
    const dir = new URL('../.emulator/', import.meta.url);
    mkdirSync(dir, { recursive: true });
    writeFileSync(new URL('firestore.rules', dir), withOwner(rules, TEST_OWNER_UID));
    console.log(`Wrote .emulator/firestore.rules with ownerUid() '${TEST_OWNER_UID}'.`);
  }
}
