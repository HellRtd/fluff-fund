# Shared fund Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fluff Fund keeps one fund in the owner's Firebase project, live on every signed-in device, shared with one invited person whose changes the owner limits with five switches.

**Architecture:** The store keeps its plan, apply, settle shape (P2). Its commit step hands the before and after `AppState` to a `FundWriter`, which turns the difference into Firestore document writes plus one change record. Snapshot listeners turn Firestore documents back into a validated `AppState` (P4). Security rules on the free Spark plan enforce the switches and check that money adds up. Firebase loads in later chunks behind a sign-in gate that paints from the entry chunk (P9).

**Tech Stack:** React 19, Vite 8, TypeScript strict, zustand 5, Vitest 5, Firebase JS SDK 13 (Auth, Firestore), firebase-tools 16 (emulators, deploy), @firebase/rules-unit-testing 6, Playwright 1.63.

**Spec:** `docs/superpowers/specs/2026-12-18-shared-fund-design.md` (approved 18 Dec 2026). The architecture rules are in `docs/architecture.md`; `CLAUDE.md` makes them binding.

## Global Constraints

- `docs/architecture.md` binds every task. Each task names the principles it touches. A task that cannot follow one stops and reports; the controller rules and the doc changes first.
- Money is integer cents. Figures come from `src/lib` and reach the screen through `formatMoney` (P1).
- Fund path: `funds/main`. Firestore location `asia-south1`. Free Spark plan only: no Cloud Functions.
- Switch defaults: `{ deposits: true, goals: true, vaults: false, rules: false, backups: false }`.
- Online only. While offline every data action is blocked and Firestore never receives a queued write.
- A change by either person shows on the other's open screen within 2 seconds.
- First-load JavaScript stays under 250 kB gzip; every chunk stays under 500 kB raw (`npm run check:budget`).
- After load, requests go only to the app's own Firebase project (production) or the local emulators (tests).
- `npm test` needs no emulator. Emulator suites run under `npm run test:emulator`.
- Design system: `docs/design-system/README.md`. Tokens only, sentence case, no `uppercase`, Lucide at `strokeWidth={1.5}`, 44 px targets, the focus ring classes `focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent`. `npm run check:design` passes.
- Copy in this plan is exact. Money in copy is shown as `Rs 5,000`; code produces it with `formatMoney`.
- Git: work on `main` (owner's standing consent), conventional commits, push after each commit, the session trailer on every commit. Delete `tsconfig.tsbuildinfo` after any `tsc -b`. Never commit `.superpowers/`, screenshots, `dist*/`, `.emulator/`, `firebase-debug.log` or scratch scripts.

## Data contract

Every task that reads or writes Firestore uses this layout.

| Path | Fields |
|---|---|
| `funds/main` | `version`, `seededAt`, `profile`, `primaryGoalId`, `redirectedIds`, `autoSweep`, `ownerUid`, `ownerName`, `changeId`, `changedBy` |
| `funds/main/goals/{id}` | the `Goal` fields, `order`, `changeId` |
| `funds/main/vaults/{id}` | the `Vault` fields, `order`, `changeId` |
| `funds/main/ledger/{id}` | the `LedgerItem` fields, `order` |
| `funds/main/rules/{id}` | the `SavingsRule` fields, `order` |
| `funds/main/members/{uid}` | `email`, `name`, `switches`, `joinedAt` |
| `funds/main/invites/{email}` | `email`, `switches`, `invitedAt` |
| `funds/main/changes/{changeId}` | `by`, `at`, `area`, `kind`, `text`, `deltas`, and `undoes` on an Undo |

- Every write batch sets `funds/main.changeId` to a new id and `changedBy` to the writer's uid, and creates `changes/{changeId}` in the same batch.
- A goal or vault whose cents change carries the batch's `changeId`.
- `order` is the item's index in its list. A write that shifts an item's index rewrites its `order`, so stored orders stay 0 to n-1. Reads sort by `order`, then id. Rules accept an `order` change in the item's own area.
- `area` is one of `deposits`, `goals`, `vaults`, `rules`, `backups`, `people`.
- `kind` is one of:
  - `move`: the deltas sum to 0.
  - `spend`: one goal, deleted with minus its `savedCents`, or recreated with plus them only as the Undo of that deletion.
  - `replace`: restore, reset or first upload. No delta checks.
  - `edit`: no cents change.
- `deltas` maps `goals/{id}` or `vaults/{id}` to the change in cents, at most 5 entries. A created doc counts its full cents; a deleted doc counts minus its cents.
- `text` is the activity phrase from the table in Task 5, 1 to 200 characters.
- `at` is `serverTimestamp()`. No change record is ever updated or deleted.
- The Undo of a `move` or `spend` is written as `changes/undo-{id}`, where `{id}` is the change it reverses. It carries `undoes: id`, the same `area` and `kind`, and deltas exactly minus the original's, and only the original's writer may write it (P7). A change can be undone once, because change records are create-only. Only such an Undo may lower a goal under `deposits` or `rules`, raise a vault under `deposits`, or recreate a spent goal. Under `rules`, a vault rises only by what another vault gives, as a round-up does.

## Review Focus

1. Slider and canvas drags call `setAllocation` and `setDiscretionaryBudget` on every step. They must reach Firestore as one write and one activity entry per 250 ms pause (Task 5, coalescing test).
2. A snapshot from the other person can arrive while the drawer is open or mid-drag. The drawer, toasts and focus stay; only the figures change (Task 5, `receive` test).
3. The owner removes the member while the member's page is open. The member's page shows the no-access screen and no figures, with no console error (Task 6 gate test, Task 9 browser group).
4. A pending local write has `at: null`. The activity list shows "Just now" for it and never "Invalid Date" (Task 7 test).
5. Firestore returns goals sorted by id. The goal grid must keep the seed's order: Leica Q3, Tokyo, Reserve, Embody, OP-1 (Task 2 test).

---

### Task 1: Record the owner's decisions in the architecture

Principles: P2, P4, P6, P7, P8, P9, P10, P11. Docs only.

**Files:**
- Modify: `docs/architecture.md`

- [ ] **Step 1: Amend the doc from the spec.** Each change cites `docs/superpowers/specs/2026-12-18-shared-fund-design.md`.
  - "The system in one page": the diagram gains `FundWriter -> Firestore funds/main` below the store, and snapshot listeners back into the store. localStorage keeps only `fluff-fund/theme`, the intro flag and `fluff-fund/linked@1`; `fluff-fund/state@1` is read once, at the owner's first sign-in.
  - P2: commit hands before and after to the `FundWriter`. Writes for one subject within 250 ms merge into one. Every batch carries one change record.
  - P4: every snapshot passes `fromDocs`, then `migrateState`. Invalid fund data shows a designed screen and never loads the seed, because the seed would overwrite shared data.
  - P6: the only app work while idle is the 1 second tick. Firestore's connection keeps its own timers; Task 9 measures them and this file records the count.
  - P7: Undo reverts the undoing person's own fields and refuses when the other person changed them since. A deposit's Undo returns its cents to the vaults it drew from.
  - P8: add these rows to the failure table:
    - Signed out: the sign-in screen.
    - Not invited: the no-access screen.
    - Firebase not set up: a screen naming `src/firebase/config.ts`.
    - Fund data invalid: a screen offering Restore backup to those allowed.
    - Write refused or failed: a toast, and the server's figures come back.
    - Offline: the offline bar, with every action blocked.
  - P9: the gate paints from the entry chunk. Firebase Auth and Firestore load in later chunks, each under 500 kB raw.
  - P10 becomes "Data goes only to the owner's Firebase project". After load, requests go only to these hosts:
    - `firestore.googleapis.com`
    - `identitytoolkit.googleapis.com`
    - `securetoken.googleapis.com`
    - the project's `firebaseapp.com` auth domain, for the Google sign-in popup.
    No analytics or error service. Any other host is an owner decision recorded here first.
  - P11: CI adds `npm run test:emulator` and runs the browser group against the emulators.
  - "What does not apply yet": the "One authoritative source" row now applies. The Firestore copy wins (owner, 18 Dec 2026). Remove that row and add a P2 note.
  - "Growth path" item 3 is replaced by the decision: online only, one Firestore copy, offline use a non-goal. Item 2, real data entry, is the next project.
  - "Rejected alternatives": add Supabase (free projects pause after about a week), own server (upkeep for two users) and offline-first sync (offline is a non-goal), one line each.
  - Checklist: add "A new action has an area and an activity phrase (Task 5 table)" and "A new stored field is added to `fundDocs.ts`, `firestore.rules` and a rule test".
- [ ] **Step 2: Verify.** Run `grep -n "Nothing leaves the browser\|All data lives in the" docs/architecture.md`. Expected: no match outside the dated conformance sections. Then check the doc for dashes: `python3 -c "import sys;t=open('docs/architecture.md',encoding='utf-8').read();sys.exit(any(c in t for c in '\u2013\u2014'))"`. Expected: exit 0.
- [ ] **Step 3: Commit.** `docs: record the shared fund decisions in the architecture`

### Task 2: Fund documents and access, as pure functions

Principles: P1, P2, P4. No dependencies added.

**Files:**
- Create: `src/lib/fundDocs.ts`, `src/lib/fundDocs.test.ts`, `src/lib/access.ts`, `src/lib/access.test.ts`

**Interfaces:**
- Produces, in `src/lib/access.ts`:
  ```ts
  export type Area = 'deposits' | 'goals' | 'vaults' | 'rules' | 'backups';
  export type Role = 'owner' | 'member';
  export type Switches = Record<Area, boolean>;
  export const AREAS: readonly Area[]; // in the order above
  export const DEFAULT_SWITCHES: Switches;
  export const AREA_LABEL: Record<Area, string>; // Deposits, Goals, Vaults, Savings rules, Backups
  export const AREA_ALLOWS: Record<Area, string>; // add money to goals, change goals, change vault seals, change savings rules, restore backups
  export const AREA_OFF: Record<Area, string>; // deposits, goal changes, vault changes, savings rule changes, backup restores
  export function canChange(role: Role, switches: Switches, area: Area): boolean;
  export function offReason(area: Area): string; // `The owner has turned off ${AREA_OFF[area]}.`
  export function accessSentence(name: string, switches: Switches): string;
  export function isSwitches(v: unknown): v is Switches;
  export function normalizeEmail(raw: string): string | null; // trimmed, lower case; null unless local@domain.tld
  ```
- Produces, in `src/lib/fundDocs.ts`:
  ```ts
  export const FUND_ID = 'main';
  export type Collection = 'goals' | 'vaults' | 'ledger' | 'rules';
  export const COLLECTIONS: readonly Collection[];
  export type DocPath = 'fund' | `${Collection}/${string}`;
  export type DocData = Record<string, unknown>;
  export interface FundDocs { fund: DocData; goals: Record<string, DocData>; vaults: Record<string, DocData>; ledger: Record<string, DocData>; rules: Record<string, DocData> }
  export interface RawFund { fund: unknown; goals: unknown[]; vaults: unknown[]; ledger: unknown[]; rules: unknown[] }
  export interface DocWrite { path: DocPath; op: 'set' | 'update' | 'delete'; data?: DocData; prev?: DocData }
  export function toDocs(state: AppState): FundDocs;
  export function fromDocs(raw: RawFund): AppState | null;
  export function diffDocs(before: AppState, after: AppState): DocWrite[];
  export function moneyDeltas(before: AppState, after: AppState): Record<string, number>;
  export function fundSummary(state: AppState): { goals: number; savedCents: Cents };
  export type ChangeArea = Area | 'people';
  export type ChangeKind = 'move' | 'spend' | 'replace' | 'edit';
  export interface ChangeMeta { area: ChangeArea; kind: ChangeKind; text: string; subject: string }
  ```
  `fromDocs` drops the server fields (`order`, `changeId`, `ownerUid`, `ownerName`, `changedBy`), sorts items by `order` then id, and returns `migrateState(candidate)`. An `update` lists only the changed top-level fields, and `prev` holds their old values. `profile` changes as a whole field.

- [ ] **Step 1: Write the failing tests.** Use `createSeedState(new Date(2026, 11, 10, 12))` as `seed`.
  ```ts
  test('toDocs then fromDocs returns the seed unchanged', () => expect(fromDocs(asRaw(toDocs(seed)))).toEqual(seed));
  test('fromDocs keeps the seed goal order when docs arrive sorted by id', () =>
    expect(fromDocs(asRaw(toDocs(seed), { sortById: true }))!.goals.map((g) => g.id)).toEqual(['leica', 'tokyo', 'reserve', 'embody', 'op1']));
  test('fromDocs returns null for a goal whose savedCents is a string');
  test('fromDocs ignores order, changeId, ownerUid, ownerName and changedBy');
  test('diffDocs for a Rs 5,000 deposit to Leica updates savedCents and the fixed-deposit vault, with prev values');
  test('diffDocs for deleting Leica deletes the goal, updates its vault and clears primaryGoalId on the fund doc');
  test('diffDocs for a new sixth goal sets its doc with order 5');
  test('diffDocs returns [] for equal states');
  test('moneyDeltas sums to 0 for a deposit, a delete and a new goal with starting cents');
  test('moneyDeltas for markPurchased on Leica is { "goals/leica": -198500000 }');
  test('fundSummary of the seed is 5 goals and Rs 7,947,000 saved', () => expect(fundSummary(seed)).toEqual({ goals: 5, savedCents: 794700000 }));
  test('accessSentence with the defaults', () => expect(accessSentence('Sam', DEFAULT_SWITCHES)).toBe(
    'Sam can add money to goals and change goals. Sam cannot change vault seals, change savings rules or restore backups.'));
  test('accessSentence with every switch on', () => expect(accessSentence('Sam', allOn)).toBe(
    'Sam can add money to goals, change goals, change vault seals, change savings rules and restore backups.'));
  test('accessSentence with every switch off', () => expect(accessSentence('Sam', allOff)).toBe('Sam can see the fund and change nothing.'));
  test('canChange: the owner always can; a member follows the switch');
  test('offReason names the area', () => expect(offReason('vaults')).toBe('The owner has turned off vault changes.'));
  test('normalizeEmail', () => { expect(normalizeEmail(' Sam@Example.com ')).toBe('sam@example.com'); expect(normalizeEmail('sam@')).toBeNull(); });
  ```
  `asRaw` is a test helper that turns `FundDocs` into `RawFund`, optionally sorting each collection by id.
- [ ] **Step 2: Run** `npx vitest run src/lib/fundDocs.test.ts src/lib/access.test.ts`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement** both modules with the signatures above.
- [ ] **Step 4: Run** `npm test`. Expected: every test passes, the 158 earlier ones included.
- [ ] **Step 5: Commit.** `feat: map the fund to Firestore documents and the five switches`

### Task 3: Security rules, tested against the emulator

Principles: P4, P10, P11. Adds dev dependencies `firebase-tools`, `@firebase/rules-unit-testing`, and `firebase` (a runtime dependency, needed here as the peer of the test library). Give each package's size in the commit message (P9 checklist).

**Files:**
- Create: `firebase.json`, `.firebaserc`, `firestore.rules`, `firestore.indexes.json`, `vitest.emulator.config.ts`, `tests/emulator/helpers.ts`, `tests/emulator/rules.emulator.test.ts`, `scripts/emulator-rules.mjs`
- Modify: `package.json`, `vite.config.ts` (exclude `tests/emulator/**` from `npm test`), `.github/workflows/ci.yml`, `.gitignore`

**Interfaces:**
- Consumes: the Data contract above, plus `toDocs`, `moneyDeltas` and `DEFAULT_SWITCHES` from Task 2.
- Produces:
  - Emulator project id `demo-fluff-fund`. Firestore on port 8080, Auth on port 9099.
  - `firebase.json` also holds Hosting: `public: "dist"`, every path rewritten to `/index.html`, `index.html` sent with `Cache-Control: no-cache` and `/assets/**` with `max-age=31536000, immutable`.
  - Test identities:
    - owner: uid `test-owner`, email `owner@example.com`.
    - member: uid `test-member`, email `member@example.com`.
    - outsider: uid `test-outsider`, email `outsider@example.com`.
  - `firestore.rules` names the owner in `function ownerUid() { return 'OWNER_UID_NOT_SET'; }`.
  - `scripts/emulator-rules.mjs` writes `.emulator/firestore.rules`, with that literal replaced by `test-owner`.
  - The rule tests load the rules text with the same replacement.
  - Scripts:
    - `"test:emulator": "firebase emulators:exec --project demo-fluff-fund --only auth,firestore \"vitest run --config vitest.emulator.config.ts\""`
    - `"check:deploy": "node scripts/emulator-rules.mjs --check"`, which exits 1 while `OWNER_UID_NOT_SET` remains in `firestore.rules`.

- [ ] **Step 1: Write the failing rule tests.**
  - Seed the emulator through `withSecurityRulesDisabled` with `toDocs(seed)` and a member doc using `DEFAULT_SWITCHES`.
  - Every test builds a real batch through a helper `batchFor(ctx, before, after, { area, kind, text })`. The helper writes the docs, `changeId`, `changedBy` and the change record the way the Data contract says.
  - Tests, each named for the behavior:
  - an outsider cannot read `funds/main` or any subcollection
  - the member reads every collection
  - the owner creates `funds/main` with a `replace` change; the member cannot
  - a write without a new change record is refused
  - a change record cannot be updated or deleted, by the owner or the member
  - a change record whose `by` is another uid is refused
  - the member deposits Rs 5,000 to Leica from fixed-deposit with Deposits on
  - the same deposit with Deposits off is refused
  - a deposit that raises savedCents with no vault fall is refused
  - a deposit that draws from the sealed t-bills vault is refused
  - a deposit that leaves a vault below Rs 0 is refused
  - a deposit past the goal's target is refused
  - the member with Deposits on clears a funded goal's allocation and the primary goal in the deposit batch
  - the member with Goals off cannot change `allocationCents`
  - the member seals a vault with Vaults on, and is refused with it off
  - the member with Savings rules off cannot add a rule
  - the member never writes the ledger; the owner's `replace` can
  - the member with Backups on runs a `replace`; with it off it is refused
  - a `spend` deletes Leica with a delta of minus 198,500,000 cents
  - an invited user joins with the invite's switches; a join with other switches is refused
  - an uninvited user cannot create a member doc
  - the member cannot invite or change switches; the owner can
  - after the owner deletes the member doc, the member's next read is refused
  - the owner is bound by the same money checks
- [ ] **Step 2: Run** `npm run test:emulator`. Expected: FAIL, with `firestore.rules` denying everything.
- [ ] **Step 3: Write `firestore.rules`** to the Data contract and the switch table in the spec. A member write's fields must sit in `change.area`:
  - goals: every field and create and delete.
  - deposits: `savedCents`, `changeId`, `allocationCents` only to 0 on a funded goal, and `primaryGoalId` only to null.
  - vaults: `sealed`.
  - rules: the `rules/*` docs.
  - backups: anything, with kind `replace`.
  - people: invites and members, owner only, except the self-join.
  - Money fields change only under `deposits`, `goals` or `rules`.
  - If Firestore's access-call limit (10 per document, 20 per batch) blocks a check, stop and report the check and the count. The controller rules.
- [ ] **Step 4: Run** `npm run test:emulator`. Expected: PASS. Then run `npm test`. Expected: PASS, with no emulator suites in it.
- [ ] **Step 5: CI.**
  - Add `actions/setup-java` at its latest major (check with `gh api repos/actions/setup-java/releases/latest --jq .tag_name`), Temurin 25, which firebase-tools 16 needs.
  - Cache `~/.cache/firebase/emulators`.
  - Run `npm run test:emulator` after `npm test`.
- [ ] **Step 6: Commit.** `feat: enforce the five switches and money checks in Firestore rules`

### Task 4: Firebase client, fund listeners and the writer

Principles: P2, P3, P4, P10.

**Files:**
- Create:
  - `src/firebase/config.ts`, `src/firebase/client.ts`, `src/firebase/auth.ts`, `src/firebase/fund.ts`, `src/firebase/people.ts`, `src/firebase/writer.ts`
  - `src/state/fundWriter.ts`, with no Firebase import
  - `tests/emulator/writer.emulator.test.ts`
- Modify: `vite.config.ts` (`vendorChunk` puts `firebase/auth` and `@firebase/auth` in `firebase-auth`, and `firebase/firestore` and `@firebase/firestore` in `firebase-firestore`)

**Interfaces:**
- Consumes: Task 2 (`toDocs`, `fromDocs`, `diffDocs`, `moneyDeltas`, `Area`, `Switches`, `Role`) and the Task 3 emulator identities.
- Produces, in `src/state/fundWriter.ts`:
  ```ts
  export type { ChangeArea, ChangeKind, ChangeMeta } from '../lib/fundDocs';
  export type WriteResult = { ok: true } | { ok: false; reason: 'denied' | 'offline' | 'failed' };
  export type TransactPlan = (current: AppState) => { state: AppState; meta: ChangeMeta } | null;
  export type TransactResult = { ok: true; state: AppState; meta: ChangeMeta } | { ok: false; reason: 'refused' | 'denied' | 'offline' | 'failed' };
  export interface FundWriter {
    commit(before: AppState, after: AppState, meta: ChangeMeta): Promise<WriteResult>;
    transact(plan: TransactPlan, local: AppState): Promise<TransactResult>;
    flush(): Promise<void>;
  }
  export const nullWriter: FundWriter; // resolves ok and writes nothing; the default for Node tests
  ```
- Produces, in `src/firebase/*`:
  ```ts
  // config.ts
  export const FIREBASE_CONFIG: { apiKey: string; authDomain: string; projectId: string; appId: string }; // empty strings until the owner fills them
  export const USE_EMULATORS: boolean; // import.meta.env.VITE_FIREBASE_EMULATORS === '1'
  export function isConfigured(): boolean; // true with emulators, or with every FIREBASE_CONFIG field set
  // client.ts: initializeApp once; Firestore with memoryLocalCache (no IndexedDB persistence); connects to 127.0.0.1 emulators when USE_EMULATORS
  export function firebase(): { auth: Auth; db: Firestore };
  // auth.ts
  export interface SignedIn { uid: string; email: string; name: string }
  export function watchUser(on: (user: SignedIn | null) => void): () => void;
  export function signInWithGoogle(): Promise<void>; // popup
  export function signOutUser(): Promise<void>;
  // emulator builds only: signs in from ?as=owner|member|outsider|none (owner when absent) with an unsigned custom token carrying uid, email and email_verified
  export function emulatorSignIn(as: string): Promise<void>;
  // fund.ts
  export interface FundSnapshot { state: AppState | null; exists: boolean; fromCache: boolean; changedBy: string | null }
  export function subscribeFund(on: (s: FundSnapshot) => void, onError: (reason: 'denied' | 'failed') => void): () => void;
  export function createFund(state: AppState, owner: SignedIn): Promise<WriteResult>; // kind replace, text 'created the shared fund.'
  // people.ts
  export interface Person { uid: string; email: string; name: string; switches: Switches; joinedAt: Date | null }
  export interface Invite { email: string; switches: Switches; invitedAt: Date | null }
  export interface People { ownerUid: string; ownerName: string; members: Person[]; invites: Invite[] }
  export interface ActivityEntry { id: string; by: string; at: Date | null; text: string }
  export function subscribePeople(on: (p: People) => void, onError: (reason: 'denied' | 'failed') => void): () => void;
  export function subscribeActivity(on: (entries: ActivityEntry[]) => void, onError: (reason: 'denied' | 'failed') => void): () => void; // newest 100, by at desc
  export function invite(email: string, switches: Switches): Promise<WriteResult>;
  export function setSwitches(target: { uid: string } | { email: string }, switches: Switches): Promise<WriteResult>;
  export function removePerson(person: { uid?: string; email: string }): Promise<WriteResult>;
  export function joinWithInvite(user: SignedIn): Promise<WriteResult>;
  export function accessOf(user: SignedIn): Promise<{ role: Role; switches: Switches } | 'invited' | 'none'>;
  // writer.ts
  export function createFundWriter(user: SignedIn): FundWriter;
  ```
- Notes:
  - `subscribeFund` listens to the fund doc and the four collections. It emits once all five have delivered, and again on each change.
  - `transact` reads the fund doc and every goal and vault by id inside a Firestore transaction. It runs `plan` on that state, with ledger and rules taken from `local`, and writes the result as one batch with its change record.
  - Every function maps Firestore `permission-denied` to `'denied'` and `unavailable` to `'offline'`. Anything else maps to `'failed'`.

- [ ] **Step 1: Write the failing emulator tests** in `tests/emulator/writer.emulator.test.ts`, with two signed-in clients, owner and member:
  - commit of a Rs 5,000 deposit writes Leica, fixed-deposit, fund `changeId` and `changedBy`, and one change record with `text` 'added Rs 5,000 to Leica Q3.'
  - transact caps a second deposit at what the goal still needs after the other client's deposit
  - transact returns `{ ok: false, reason: 'refused' }` when unsealed vaults lack the cash
  - `subscribeFund` on the member delivers the owner's committed state within 2000 ms
  - `subscribeFund` reports `state: null` when a goal doc holds a string `savedCents`, written with rules disabled
  - commit returns `{ ok: false, reason: 'denied' }` for a member seal with Vaults off
  - `subscribeActivity` lists the newest entry first
  - `invite`, then `joinWithInvite`, then `accessOf` returns the member role with the invite's switches
- [ ] **Step 2: Run** `npm run test:emulator`. Expected: the new suite FAILs, modules not found.
- [ ] **Step 3: Implement** the modules. Only `src/firebase/*` may import `firebase/*`; components and the store never do.
- [ ] **Step 4: Run** `npm run test:emulator`, then `npm test`, then `npm run build && npm run check:budget`. Expected: all pass. Nothing imports `src/firebase` yet, so first load is unchanged at 236.8 kB.
- [ ] **Step 5: Commit.** `feat: read and write the fund through Firestore`

### Task 5: The store writes through the writer

Principles: P1, P2, P3, P7.

**Files:**
- Create: `src/lib/undo.ts`, `src/lib/undo.test.ts`, `src/state/coalesce.ts`, `src/state/coalesce.test.ts`
- Modify: `src/state/store.ts`, `src/state/store.test.ts`

**Interfaces:**
- Consumes: `FundWriter`, `ChangeMeta`, `nullWriter` (Task 4), and `Area`, `Role`, `Switches`, `canChange`, `offReason`, `diffDocs`, `moneyDeltas` (Task 2).
- Produces:
  ```ts
  // undo.ts
  export interface UndoRecord { before: AppState; after: AppState; kind: ChangeKind; text: string }
  export type UndoOutcome = { state: AppState } | { refused: true };
  export function planUndo(record: UndoRecord, current: AppState): UndoOutcome;
  // coalesce.ts: commits with the same meta.subject within quietMs merge (first before, last after); transact and flush send pending commits first
  export function coalescingWriter(inner: FundWriter, quietMs?: number): FundWriter; // default 250
  // store.ts
  export type SessionStatus = 'starting' | 'signed-out' | 'no-access' | 'not-set-up' | 'choose' | 'ready' | 'invalid' | 'failed';
  export interface Session { status: SessionStatus; uid: string | null; role: Role; switches: Switches; online: boolean; names: Record<string, string> }
  export function createAppStore(initial: AppState, writer?: FundWriter): StoreApi<AppStore>;
  // AppStore gains:
  //   session: Session; serverData: AppState;
  //   receive(state: AppState, changedBy: string | null): void;
  //   setSession(patch: Partial<Session>): void;
  //   setWriter(writer: FundWriter): void;
  //   can(area: Area): boolean;
  // Toast.undo becomes UndoRecord.
  ```
- Undo rules:
  - `planUndo` refuses when any field the record changed differs in `current` from `record.after`.
  - For `kind: 'move'` the cents reverse as deltas on `current`. Other fields revert only where unchanged, and never refuse.
  - A reversal that would take a vault below Rs 0 or a goal below Rs 0 refuses.
- Actions:
  - Each action checks `can(area)`. When it fails, the action returns its refusal value (`false`, `null`, or the unchanged value) and announces the reason:
    - `offReason(area)` for a switch that is off.
    - "Offline. Changes are paused until you reconnect." while offline.
  - `quickFund`, `triggerRule` and `addGoal` with starting cents apply locally at once, then call `writer.transact`.
  - Every other action calls `writer.commit`.
  - `localStorage` is never written for data. The module-level `appStore` starts from `createSeedState(now())` with status `starting`, and the debounced save subscription goes.

Area and activity phrase per action. The phrase is `ChangeMeta.text`. The subject is the coalescing key: `${action}:${id}`, or the action name alone when there is no id.

| Action | Area | Kind | Activity phrase |
|---|---|---|---|
| quickFund | deposits | move | `added Rs 5,000 to Leica Q3.` |
| setPrimary | goals | edit | `made Leica Q3 the primary focus.` / `cleared the primary focus.` |
| setAllocation | goals | edit | `set Leica Q3 to Rs 40,000 a month.` |
| setDiscretionaryBudget | goals | edit | `set the spending budget to Rs 95,000 a month.` |
| restoreAllocations | goals | edit | `restored the allocations.` |
| assignUnassigned | goals | edit | `assigned Rs 2,000 a month to Leica Q3.` |
| rebalance | goals | edit | `moved Rs 25,000 a month from Reserve to Leica Q3.` |
| setAutoSweep | goals | edit | `turned auto-sweep on.` / `turned auto-sweep off.` |
| addGoal | goals | move or edit | `added the goal Leica Q3 Camera.` |
| deleteGoal | goals | move | `deleted Leica Q3.` |
| markPurchased | goals | spend | `marked Leica Q3 purchased.` |
| toggleRedirect | goals | edit | `redirected Wine Club to the primary focus.` / `stopped redirecting Wine Club.` |
| sealVault / unsealVault | vaults | edit | `sealed Money Market Fund.` / `broke the seal on Treasury Bill Ladder.` |
| triggerRule | rules | move | `ran Skip coffee: Rs 1,200 moved to Leica Q3.` |
| addRule / toggleRule / deleteRule | rules | edit | `added the rule Skip coffee.` / `turned Skip coffee on.` / `deleted the rule Skip coffee.` |
| restoreBackup | backups | replace | `restored a backup.` |
| resetDemo | backups | replace | `reset the fund to demo data.` |
| undo | the record's area | the record's kind | `undid a change (added Rs 5,000 to Leica Q3).` |

Toasts:

| Event | Toast |
|---|---|
| Commit refused, member | `Not saved. The owner has turned off ${AREA_OFF[area]}.` |
| Commit refused, owner | `Not saved. The server refused the change.` |
| Commit while the connection drops | `Not saved. Check your connection.` |
| Commit failed | `Not saved. Check your connection and try again.` |
| Deposit capped by the server | `Added Rs 3,000 to Leica Q3, all it still needed.` |
| Deposit refused by the server | `Not added. The vaults no longer hold Rs 5,000 to spend.` |
| Undo refused | `Undo is not possible. ${name} changed this since.` |

- After any refusal or failure, `data` returns to `serverData`.
- `name` in the Undo toast is `session.names[changedBy]`. When `changedBy` is the person's own uid, the toast reads `Undo is not possible. It changed in another window since.`

- [ ] **Step 1: Write the failing tests.**
  - `undo.test.ts`:
    - undo of an allocation change restores the old value when nothing changed since
    - undo of an allocation change is refused after the other person changed that goal's allocation
    - undo of a Rs 5,000 deposit after another Rs 3,000 deposit to Leica leaves Leica at its original plus Rs 3,000, and fixed-deposit gets its Rs 5,000 back
    - undo of deleting Leica recreates it and takes its savings back from fixed-deposit
    - that undo is refused when fixed-deposit no longer holds Leica's savings
  - `coalesce.test.ts`, with fake timers:
    - twenty `setAllocation` commits for Leica within 250 ms reach the inner writer as one commit, from the first before to the last after
    - commits for different subjects are not merged
    - `flush` sends a pending commit at once
    - `transact` sends pending commits first
  - `store.test.ts`. Every existing test keeps passing unchanged under `nullWriter`. Add:
    - a member with Vaults off cannot seal a vault and hears `The owner has turned off vault changes.`
    - no action changes data while offline, and the announcement is `Offline. Changes are paused until you reconnect.`
    - `receive` replaces data and keeps the open drawer, its tab and the toasts
    - a refused commit restores `serverData` and toasts `Not saved. The owner has turned off goal changes.`
    - a capped deposit toasts `Added Rs 3,000 to Leica Q3, all it still needed.`
    - a refused deposit toasts `Not added. The vaults no longer hold Rs 5,000 to spend.` and restores `serverData`
    - every action passes its table area, kind and activity phrase to the writer
    - the store never calls `localStorage.setItem` for `fluff-fund/state@1`
- [ ] **Step 2: Run** `npx vitest run src/lib/undo.test.ts src/state`. Expected: FAIL on the new tests only.
- [ ] **Step 3: Implement.** Keep each action's plan, apply, settle order. Undo goes through `planUndo`, then commits like any change.
- [ ] **Step 4: Run** `npm test` and `TZ=Asia/Colombo npm test`. Expected: all pass.
- [ ] **Step 5: Commit.** `feat: commit store changes to the shared fund with field-level undo`

### Task 6: Sign-in gate and session

Principles: P3, P4, P8, P9.

UI direction: see "Design direction" at the end of this plan. The gate holds the intro's wordmark in place. When the fund is ready, the app mounts and the intro plays as it does today.

**Files:**
- Create:
  - `src/state/session.ts`
  - `src/lib/firstSignIn.ts`, `src/lib/firstSignIn.test.ts`
  - `src/components/gate/Gate.tsx`, `src/components/gate/GateScreen.tsx`, `src/components/gate/Gate.test.tsx` (happy-dom)
- Modify: `src/Root.tsx`, `src/components/Footer.tsx`, `src/lib/storage.ts` (`LINKED_KEY = 'fluff-fund/linked@1'`), `src/vite-env.d.ts`

**Interfaces:**
- Consumes: Tasks 2, 4 and 5.
- Produces:
  ```ts
  // firstSignIn.ts
  export type FirstSignIn = 'upload-local' | 'upload-seed' | 'ask' | 'use-server';
  export function firstSignIn(role: Role, local: AppState | null, server: AppState | null, linked: boolean): FirstSignIn;
  // session.ts: loads src/firebase/* with import(), wires watchUser, accessOf, subscribeFund, subscribePeople and subscribeActivity into appStore, and tracks navigator.onLine and fromCache
  export function startSession(): () => void;
  export function chooseCopy(which: 'server' | 'local'): Promise<void>;
  export function useActivity(): ActivityEntry[]; export function usePeople(): People | null;
  ```
- `session.ts` keeps `session.switches` live from `subscribePeople`, so a switch change applies to the member's next action with no reload. It fills `session.names` from `ownerName` and the members' names.
- `storage.ts` gains `readLocalState(storage): AppState | null`, which returns null when `fluff-fund/state@1` is absent or invalid.
- `firstSignIn` decisions:
  - A member always gets `use-server`.
  - The owner with no server fund gets `upload-local` when the browser holds valid `state@1`, else `upload-seed`.
  - The owner with a server fund gets `ask` when local data exists and `linked` is false, else `use-server`.
  - After any choice, `linked@1` is set to `'1'`. The local copy is never changed.

Gate copy, by status. Every screen shows the "Fluff Fund" wordmark first.

| Status | Text | Controls |
|---|---|---|
| starting | `Opening your fund.` (polite live region) | none |
| signed-out | `Sign in to see the same fund on every device.` | `Sign in with Google` (the one glowing button) |
| no-access | `This Google account has no access to a fund. Ask the owner to invite you.` | `Sign out` |
| not-set-up | `Fluff Fund is not connected to Firebase yet. The owner adds the project settings to src/firebase/config.ts.` | none |
| invalid | `The fund's data could not be read. Restore a backup to repair it.` | `Restore backup` when allowed, `Sign out` |
| failed | `The fund could not be loaded. Check your connection and reload.` | `Reload` |
| choose | `This browser holds its own copy. Which one should the fund keep?` | `Keep the shared fund` with `5 goals, Rs 7,947,000 saved`; `Use this browser's copy` with its own figures |

- The `choose` figures come from `fundSummary`.
- The footer line `Data stays in this browser.` becomes `Saved in the owner's Firebase project.`

- [ ] **Step 1: Write the failing tests.**
  - `firstSignIn.test.ts`: one test per decision above.
  - `Gate.test.tsx`, with the session module mocked:
    - each status renders its exact copy
    - `Sign in with Google` calls `signInWithGoogle`
    - `choose` shows both figure lines
    - `ready` renders the app slot
    - a status change from `ready` to `no-access` removes every figure from the page
- [ ] **Step 2: Run** `npx vitest run src/lib/firstSignIn.test.ts src/components/gate`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `Root` renders `RootBoundary > Gate`, and `Gate` renders `App` only at `ready`.
  - `session.ts` reaches `src/firebase/*` only through `import()`, so Firebase stays out of the entry chunk.
- [ ] **Step 4: Run** `npm test`, then `npm run build && npm run check:budget`. Expected:
  - Tests pass.
  - First load is under 250 kB gzip, with Firebase listed only among the later chunks.
  - The `firebase-auth` and `firebase-firestore` chunks are each under 500 kB raw.
  - Record the first-load figure in the commit message.
- [ ] **Step 5: Commit.** `feat: open the fund behind a Google sign-in gate`

### Task 7: Sharing panel and activity

Principles: P1, P3, P7, P8.

UI direction: see "Design direction". The panel reads the switches back as a live sentence.

**Files:**
- Create:
  - `src/components/fund/AccountButton.tsx`, `src/components/fund/FundPanel.tsx`, `src/components/fund/SharingSection.tsx`, `src/components/fund/ActivityList.tsx`
  - `src/lib/activity.ts`, `src/lib/activity.test.ts`
  - `src/components/fund/FundPanel.test.tsx`
- Modify: `src/components/header/Header.tsx`, `src/App.tsx`

**Interfaces:**
- Consumes: Task 4 (`invite`, `setSwitches`, `removePerson`, `People`, `ActivityEntry`), Task 6 (`usePeople`, `useActivity`) and Task 2 (`accessSentence`, `AREA_LABEL`, `normalizeEmail`).
- Produces:
  ```ts
  export function activityLine(name: string, text: string): string; // `${name} ${text}`; the viewer's own entries pass name 'You'
  export function activityTime(at: Date | null, today: Date): string; // null: 'Just now'; today: '10:42'; otherwise '17 Dec'
  ```
- Account button:
  - In the header, before New goal, at every width, 44 px round.
  - Shows the signed-in person's initial in Instrument Serif.
  - `aria-label` is `Sharing and activity` for the owner and `Activity` for the member.
- The panel is a dialog: drawer at 768 px and up, bottom sheet below. It reuses `useFocusTrap`, and Esc closes it.
- Sharing section, owner only:
  - Field label `Email of the person to invite`, button `Invite`.
  - Field error: `Enter an email address, like name@example.com.`
  - Invited state: `sam@example.com is invited. They sign in with this Google account to join.`
  - Joined state: `Sam joined on 18 Dec 2026.`
  - Five switch rows: `role="switch"`, labelled by `AREA_LABEL`, in `AREAS` order. Each row's description is `AREA_ALLOWS` with a capital first letter and a period: `Add money to goals.`
  - Below them, the `accessSentence` for that person in a polite live region.
  - `Remove Sam` arms on the first click to `Click again to remove`, the same pattern as Reset. After removal the toast reads `Sam removed.`
- Activity:
  - Heading `Activity`.
  - Empty state: `No changes yet. Changes either of you make appear here.`
  - Each row shows `activityLine` in Inter and `activityTime` in JetBrains Mono.
- Footer of the panel: `Signed in as sam@example.com` and `Sign out`.
- The member sees Activity and Sign out only.

- [ ] **Step 1: Write the failing tests.**
  - `activity.test.ts`:
    - `activityTime(null, today)` is `Just now`
    - a time today in Asia/Colombo reads `10:42`
    - yesterday reads `17 Dec`
  - `FundPanel.test.tsx`:
    - the owner sees five switches in order
    - flipping Vaults calls `setSwitches` and updates the sentence
    - `Invite` with `sam@` shows the field error and calls nothing
    - `Remove Sam` needs two clicks
    - the member sees no Sharing section
    - Esc closes and returns focus to the account button
- [ ] **Step 2: Run** `npx vitest run src/lib/activity.test.ts src/components/fund`. Expected: FAIL.
- [ ] **Step 3: Implement.** Use existing kit classes only: the drawer's shell, the routing canvas switch styling and the toast pill. Add no token unless `check:design` requires it; if one is added, edit `tokens.json` and `index.css` in the same commit.
- [ ] **Step 4: Run** `npm test`, `npm run build`, `npm run check:design`, `npm run check:contrast`. Expected: all pass.
- [ ] **Step 5: Commit.** `feat: add the sharing panel and the activity list`

### Task 8: Member limits and the offline bar

Principles: P7, P8.

**Files:**
- Create: `src/hooks/useCan.ts`, `src/components/ui/AreaNote.tsx`, `src/components/ui/OfflineBar.tsx`, `src/components/ui/AreaNote.test.tsx`
- Modify:
  - Goals: `src/components/goals/QuickFundButton.tsx`, `GoalCard.tsx`, `GoalMenu.tsx`
  - Drawer: `src/components/drawer/AllocateTab.tsx`, `NewGoalForm.tsx`
  - Cashflow: `src/components/cashflow/RoutingCanvas.tsx`, `LeakAnalyzer.tsx`, `SurplusSplit.tsx`, `RulesPanel.tsx`, `SkipButton.tsx`, `RuleForm.tsx`
  - Vaults: `src/components/vaults/VaultBox.tsx`, `SlideToRelease.tsx`
  - Other: `src/components/BackupControls.tsx`, `src/components/Footer.tsx`, `src/components/header/Header.tsx`, `src/App.tsx`

**Interfaces:**
- Consumes: `can(area)` and `session` from Task 5, `offReason` from Task 2.
- Produces: `export function useCan(area: Area): boolean`, which is false while offline.
- Controls per area:

  | Area | Controls |
  |---|---|
  | deposits | quick-fund buttons |
  | goals | New goal, the goal menu, the allocate tab, primary star, redirects, the budget canvas, auto-sweep |
  | vaults | seal buttons, the slide-to-release knob |
  | rules | the rules panel, skip buttons, the rule form |
  | backups | Restore backup, Reset demo data |

- A blocked control uses the kit's existing disabled styles: `disabled:text-muted` and `aria-disabled:` with `border-fg/15`. It keeps its label.
- Each section with a blocked area shows one `AreaNote` under its header with `offReason(area)`. Footer controls show the note beside them.
- Reset's armed label becomes `Click again to reset for both of you`.
- Offline bar:
  - Sits directly under the header, on `bg-glass`, fully round.
  - Text: `Offline. Changes are paused until you reconnect.`
  - `role="status"`, shown while `session.online` is false.

- [ ] **Step 1: Write the failing tests** in `AreaNote.test.tsx`, with happy-dom and a store in a member session:
  - with Vaults off, the Vaults note reads `The owner has turned off vault changes.` and the seal button is disabled
  - with Deposits on, quick-fund stays enabled
  - offline shows the bar and disables quick-fund
- [ ] **Step 2: Run** `npx vitest run src/components/ui/AreaNote.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test`, `npm run build`, `npm run check:design`. Expected: pass.
- [ ] **Step 5: Commit.** `feat: show the member's limits and pause changes while offline`

### Task 9: Browser checks against the emulators

Principles: P6, P7, P10, P11.

**Files:**
- Create: `firebase.emulator.json` (rules from `.emulator/firestore.rules`)
- Modify: `scripts/shoot.mjs`, `package.json`, `.github/workflows/ci.yml`, `docs/architecture.md` (P6 count, P10 hosts as measured)

**Interfaces:**
- Consumes: `emulatorSignIn` (Task 4) and the Task 3 identities.
- Produces scripts:
  - `"build:emulator": "VITE_FIREBASE_EMULATORS=1 vite build --outDir dist-emulator"`
  - `"check:browser"` runs `node scripts/emulator-rules.mjs`, then `firebase emulators:exec --config firebase.emulator.json --project demo-fluff-fund --only auth,firestore "node scripts/shoot.mjs shots http://localhost:4174"`, with `vite preview --outDir dist-emulator --port 4174` started first.

- [ ] **Step 1: Point every group at a fresh fund.**
  - `freshPage` first sends `DELETE http://127.0.0.1:8080/emulator/v1/projects/demo-fluff-fund/databases/(default)/documents`. The owner's page then uploads the seed, so every group sees the state it sees today.
  - Replace the two `localStorage.clear()` resets with that wipe and a reload.
  - The reload checks now prove the Firestore round trip.
- [ ] **Step 2: Change the network check.** After load, requests may go only to `127.0.0.1:8080` and `127.0.0.1:9099`. Any other host fails.
- [ ] **Step 3: Measure idle.** Run `idlePass` unchanged. If Firestore's connection adds interval fires or frame callbacks, print them by source. Record the count in P6, and allow exactly that count for Firestore's own timers. An app timer still fails.
- [ ] **Step 4: Add five groups**, each in both themes. Run axe on each screen state, and reflow at 320 px for the gate and the panel.
  - `gatePass`, `?as=none`:
    - the signed-out copy is shown
    - the first Tab after the skip link reaches `Sign in with Google`
  - `sharingPass`, owner:
    - invite `member@example.com`
    - flip Vaults, and the sentence changes
    - the keyboard walk covers the panel and Esc returns focus
  - `memberPass`, `?as=member` after the owner's invite:
    - the Vaults note shows and the seal button is disabled
    - a quick-fund works
    - the owner's invite shows in Activity
  - `offlinePass`:
    - `context.setOffline(true)` shows the bar and disables quick-fund
    - going back online removes the bar
  - `syncPass`, owner and member contexts:
    - the owner's Rs 5,000 deposit shows on the member's Safe to spend within 2000 ms
    - the owner then removes the member, and the member's page shows the no-access copy
- [ ] **Step 5: CI.** The quick group runs `npm run build:emulator` and the emulator-wrapped `check:browser` with `SHOOT_QUICK=1`. Add `gatePass` and `syncPass` to the quick group.
- [ ] **Step 6: Run** the full `npm run check:browser`. Expected: `all checks passed`, with the axe run count printed. Record the count in the commit message.
- [ ] **Step 7: Commit.** `test: run the browser checks against the Firebase emulators`

### Task 10: Docs and owner setup

Principles: P11.

**Files:**
- Create: `docs/setup-firebase.md`
- Modify: `README.md`, `docs/handover/README.md`, `docs/design-system/README.md`, `docs/architecture.md` (a new dated conformance table at this task's base commit)

- [ ] **Step 1: Write `docs/setup-firebase.md`.** These are the owner steps from the spec, in order:
  1. Create the project.
  2. Turn on Google sign-in.
  3. Create Firestore in `asia-south1`.
  4. Turn on Hosting.
  5. Copy the web config into `src/firebase/config.ts`.
  6. Sign in once.
  7. Copy the user id from the console's Authentication tab into `firestore.rules`.
  8. Run `npm run check:deploy`.
  9. Run `npx firebase deploy`.
- [ ] **Step 2: Update the README.**
  - Privacy line: data is stored in the owner's Firebase project.
  - Commands: `test:emulator`, `build:emulator`, `check:browser`.
  - Keyboard map: the account button, the panel, the switches and Remove.
- [ ] **Step 3: Update the handover.** Folders `src/firebase/`, `src/components/gate/`, `src/components/fund/`; the Data contract table; the session statuses.
- [ ] **Step 4: Update the design system README.**
  - Components: the gate, the panel, the switch rows, the area note, the offline bar.
  - Every new string in this plan goes under Content.
- [ ] **Step 5: Run** `npm test`, `npm run test:emulator`, `npm run build`, `npm run check:budget`, `npm run check:contrast`, `npm run check:design`. Expected: all pass.
- [ ] **Step 6: Commit.** `docs: document the shared fund and the owner's Firebase setup`

Controller step after Task 10: update the "Fluff Fund design system" artifact with the new components and content, and update the canvas artifact's sign-in and sharing frames.

## Design direction

The levers are the kit, behaviour, wording and real data, at level 2 for product screens. The bolder option is drawn first, following the Fluff Fund ruling. The primary colour stays.

**Sign-in gate.**

- **A (recommended, level 3).**
  - The gate is the intro's curtain held open: canvas ground, the wordmark at the intro's size and place, one sentence, one glowing button.
  - When the fund loads, the app mounts and the existing intro lift plays. The one motion is the fund arriving under the wordmark.
  - Reduced motion shows the app in place.
  ```
  ┌──────────────────────────────────────┐
  │                                      │
  │             Fluff Fund               │  Instrument Serif italic 64 px
  │  Sign in to see the same fund on     │  Inter 16 px, muted
  │  every device.                       │
  │        ( Sign in with Google )       │  accent-fill, glow
  │                                      │
  └──────────────────────────────────────┘
  ```
- **B (level 2).** A 32 px hero-shaped card centred on the canvas, holding the same three parts. No motion beyond the existing fade.

**Sharing panel.**

- **A (recommended, level 3).**
  - Five switch rows. Under them, a live sentence reads the switches back in words: "Sam can add money to goals and change goals. Sam cannot change vault seals, change savings rules or restore backups."
  - Activity sits in the same panel, so what Sam may do and what Sam did read together.
  ```
  Sharing                                   ✕
  Sam joined on 18 Dec 2026.
  Deposits        Add money to goals.      (●)
  Goals           Change goals.            (●)
  Vaults          Change vault seals.      ( )
  Savings rules   Change savings rules.    ( )
  Backups         Restore backups.         ( )
  Sam can add money to goals and change goals. Sam cannot ...
  [ Remove Sam ]
  Activity
  Sam added Rs 5,000 to Leica Q3.        10:42
  You sealed Money Market Fund.           9:15
  ```
- **B (level 2).** The same switches with no sentence. Activity sits in its own panel, opened from the footer.

Tasks 6 and 7 build option A of each unless the owner picks B.
