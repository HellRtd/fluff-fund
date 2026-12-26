# Fluff Fund system architecture

Status: **binding.** Proposed on 2026-12-16. On 2026-12-18 the owner made it
the rule for every change: it binds every new figure, store action, stored
field, timer, section and dependency. A change that cannot follow a principle
amends this file first, as an owner decision, before any code. This file
states the rules the app is built on, names the code that already follows each
one, and lists where the code does not follow them yet.

The deviations under [Conformance](#conformance-on-2026-12-16) were read from
the code at commit `7f3dfef` and are recorded here and left as they are. A change that touches
one of those places brings it into line. New code starts in line.

Folders, components and the data model are described in the handover,
[docs/handover/README.md](handover/README.md). This file covers rules: where a
figure comes from, how state changes, what is stored, what runs when nothing
happens, what a failure looks like, and what leaves the browser.

## The system in one page

Fluff Fund is a React 19 single-page app built by Vite 8 into static files. It
has no server of its own. The fund lives in one Firestore document tree,
`funds/main`, in the owner's Firebase project. Every signed-in device reads it
live. The owner decided this on 18 Dec 2026
(`docs/superpowers/specs/2026-12-18-shared-fund-design.md`).
localStorage keeps `fluff-fund/theme`, the intro flag and `fluff-fund/linked@1`.
`fluff-fund/state@1` is read once, at the owner's first sign-in.

```
Static files from dist/ (any static host; no server)
  index.html ......... inline script sets data-theme before first paint
  main.tsx -> Root.tsx (RootBoundary) -> App.tsx

  Components (src/components)
     | read: useModel(), useApp(selector)
     | user action
     v
  Store (src/state/store.ts, zustand)
     | action -> pure transition in src/lib -> settle()
     | adds toast, Undo, announcement
     | commit hands before and after AppState to the FundWriter
     v
  FundWriter -> Firestore funds/main
     | one batch per 250 ms pause, with one change record
     v
  Snapshot listeners -> fromDocs -> migrateState -> Store
     | the other person's change shows on this screen

  localStorage: fluff-fund/theme, intro flag, fluff-fund/linked@1

  Motion (src/motion) animates wrapper elements around components.
  It never reads or writes money state.
```

## The principles

Each principle gives the rule, the reason, the code that is the model to copy,
and how to check a change against it.

### P1. Money has one source

**Rule.** Money is integer cents in `AppState` (Rs 1 = 100). Every figure on
screen comes from a pure function in `src/lib`. Components format figures with
`formatMoney` and never add, scale or round cents themselves.

**Why.** The base spec's first goal is that a goal's ETA reads the same on its
card, in the drawer, on the hero curve and in the leak analyzer. One function per
figure keeps every copy equal.

**Model.** `computeModel` in `src/lib/finance.ts`, read through `useModel()`.
`formatMoney` in `src/lib/money.ts`.

**Check.** Search `src/components` for arithmetic on a `Cents` value. Each hit
is a figure that belongs in `src/lib` with a test.

### P2. One write path, through pure transitions

**Rule.** Every change to `data` is a store action. Every action whose change
depends on a rule calls a pure transition in `src/lib/transitions.ts`,
`src/lib/finance.ts` or `src/lib/rules.ts`, shaped
`(state, args, now) => AppState | null`, where `null` means the change is not
allowed now. A rule here means an eligibility check, a money move, a change to
more than one collection, or a generated id. Setting one field to a value the
caller gives may stay in the store: the auto-sweep switch, a vault's seal, a
rule's switch, or an allocation already clamped by `clampAllocation`. The store
then commits the result
through `settle()`, adds the toast and Undo, announces the outcome and hands the
before and after `AppState` to the `FundWriter`. Writes for one subject within
250 ms merge into one write. Every batch carries one change record. Components
never write `data`.

**Why.** `settle()` is `withBudgetInLimit(applyFundedRules(data))`. It releases
the allocation of a funded goal and keeps the discretionary budget inside its
range. With one write path, no change can skip those rules. Pure transitions run
in Node tests without React. The Firestore copy wins over any local copy (owner, 18 Dec 2026). The
`FundWriter` turns the difference between two states into Firestore
writes, so the named actions stay the only source of change.

**Model.** `quickFund`: `planDeposit` decides and `applyDeposit` applies. The
store settles the result, shows it with its toast and hands it to the writer.
`transact` then runs the same plan again on the server's figures, inside a
Firestore transaction (`src/firebase/writer.ts`). `triggerRule` with
`planTrigger` has the same shape. Edits such as `setAllocation` and
`setDiscretionaryBudget` call `commit` instead. The coalescing `FundWriter`
(`src/state/fundWriter.ts`, `src/state/coalesce.ts`) holds the commits of one
subject until 250 ms pass with no new step. It then sends them as one
transaction with one change record, so a drag makes one write and one activity
entry.

**Writes outside store actions.** The session (`src/state/session.ts`) writes
in three places: the first upload, the choose-local replace and the
invalid-screen repair. This is accepted (owner, 26 Dec 2026). `App` is not mounted and the store
holds no fund before the session is ready, so no component can reach these
writes.

**Check.** Each action in `store.ts` that decides something reads as plan,
apply, commit. A decision made inside the store is a deviation.

### P3. The model is derived once per change, from one clock

**Rule.** `computeModel(data, now)` runs once per change of `data` or of the
local date, and every component reads that one result. The UI reads the time
through one clock module: `useToday()`, a date that changes at local midnight,
for figures, and one shared 1 second tick for the live tickers. Code in
`src/lib` never reads the clock; it takes `now` as an argument. Writes may stamp
the time (a goal's `createdAt`, the seed).

**Why.** Two components that compute with different `now` values can show
different dates for the same goal after midnight. A component that fixes `now`
when it mounts keeps yesterday's date for as long as it stays mounted.

**Model.** Every function in `src/lib` takes `now`. `src/state/clock.ts` holds
`now()`, `useToday()` and `subscribeTick`; `modelFor` in `src/state/model.ts`
caches one model per `data` and local date, and `useModel()` reads it.

**Check.** One action triggers at most one `computeModel` run on the live
data. What-if variants compute their own: the leak analyzer without redirects,
and the routing canvas during a drag. A search for
`new Date()` and `Date.now()` finds them only in the clock module and in write
stamps.

### P4. Stored data is untrusted input

**Rule.** Everything read from storage is validated field by field before use.
Each change of shape bumps `AppState.version` and adds a migration from the
previous version. Every Firestore snapshot passes `fromDocs`, then
`migrateState`. Invalid fund data shows a designed screen and never loads the
seed, because the seed would overwrite shared data. Loading never throws. The
key `fluff-fund/state@1` never changes and is read once, at the owner's first
sign-in, to seed the fund. Each local concern has its own key: theme, the
intro's session flag and `fluff-fund/linked@1`
(`docs/superpowers/specs/2026-12-18-shared-fund-design.md`).

**Why.** Data written by an older build, another tab or a person in DevTools
reaches the same code as fresh seed data. The move from version 1 to version 2
on 2026-12-11 kept every saved state.

**Model.** `loadState`, `migrateState` and `saveState` in
`src/lib/storage.ts`, with 7 tests. `parseBackup` in `src/lib/backup.ts` reads a
backup file through the same `migrateState`, with 6 tests.

**Backup.** Browser storage can disappear. Safari's tracking prevention deletes
script-written storage for a site after 7 days of Safari use without a visit to
it (WebKit, since 2020), and a person can clear site data. A "Download backup"
and "Restore backup" pair, a JSON file read through the same validator, makes
that loss recoverable. A `navigator.storage.persist()` request asks the browser
to keep the data.

**Check.** A test per version loads a saved state of that version. A snapshot
with a value of the wrong type shows the fund-data-invalid screen and loads no
seed.

### P5. Motion is presentation only

**Rule.** Animation never holds or changes money state. GSAP runs the intro,
the opening timeline and scroll-linked motion on wrapper elements (`[data-rise]`,
`[data-anim]`). Locomotive Scroll runs smooth scrolling on GSAP's ticker. Framer
Motion runs responses to input. CSS keyframes run the ambient pulses. No element
gets two libraries on one property. Under reduced motion every element shows in
its final state, and `ui.livePaused` stops the tickers, pulses and shimmer.

**Why.** Two libraries on one property fight each frame. WCAG 2.2.2 requires a
way to stop moving content, and 2.3.3 covers motion from interaction.

**Model.** `src/motion/`, and the motion table in spec section 11.6
(`docs/superpowers/specs/2026-12-11-fluff-fund-upgrades-design.md`).

**Check.** A Framer `motion.*` element never carries `data-rise` or
`data-anim`. The reduced-motion group in `scripts/shoot.mjs` passes.

### P6. Idle means idle

**Rule.** With nothing changing, the only app work is the 1 second interest
tick. Firestore's connection keeps its own timers. Task 9 of
[the shared fund plan](superpowers/plans/2026-12-18-shared-fund.md)
measured them against the emulators on 19 Dec 2026. With live figures paused,
Firebase Auth and Firestore add 0 interval fires and 0 frame callbacks in 3 s,
so the idle check allows 0 for them and any fire fails. Every 45 s Firestore
sets two 45 s `setTimeout` timers and one 0 ms timer, which the idle check
does not count. The tick stops while live figures are paused and while the
tab is hidden. A per-second
figure writes to its own text node and never re-renders React. An observer is
created once per element and reacts only to a real change.

**Why.** The base spec names per-second tickers that re-render the whole tree as
an anti-goal. A loop of updates, such as an observer and a layout effect that
reset each other, also starves React transitions.

**Model.** `LiveFigure` in `src/components/ui/LiveFigure.tsx`: it writes
`textContent` on the shared tick from `subscribeTick`, which runs one interval
for every figure, and it unsubscribes while paused. `src/motion/gsap.ts` sets
ScrollTrigger's own scroll poll to the longest delay `setInterval` allows,
since scroll events and Lenis already call its update. `SmoothScroll.tsx` runs
the Lenis render through `src/motion/idleTicker.ts`. The render leaves the GSAP
ticker after 500 ms of stillness and returns on Lenis input, scroll, resize, a
page size change or a `scrollTo`, so the GSAP ticker sleeps. `patches/gsap+3.15.1.patch`
removes ScrollTrigger's empty frame loop.

**Check.** Pause live figures and leave the page for 3 seconds with the
Performance panel recording. No timer or observer callback runs. `shoot.mjs`
counts interval fires in 3 s: 0 while paused, 3 of the 1 s tick while running.
It also counts frame callbacks in 3 s: 0 while paused, after a 3 s settle. It
runs against the emulators, so Firebase's own timers are in the count.

### P7. Every action is reachable, announced and reversible

**Rule.** The target is WCAG 2.2 AA in both themes. Every control is in the
README keyboard map, which `shoot.mjs` walks. Outcomes are announced through the
one live region (`announce()` in the store). Money moves (deposits, deletes,
purchases, rule triggers) carry Undo. Toggles switch back in place. A later
change removes Undo from older toasts. Undo reverts the undoing person's own
fields and refuses when the other person changed them since. A deposit's Undo
returns its cents to the vaults it drew from. Every drag has a button alternative.

**Model.** `ui/Announcer.tsx`, `withoutUndo` in the store, and the − and +
buttons beside each split pill.

**Check.** `shoot.mjs` reports 0 axe violations and a passing keyboard walk. A
VoiceOver walk runs before a release.

### P8. Failure has a designed screen

**Rule.** Each failure shows what happened and what to do next.

| Failure | Screen |
|---|---|
| Storage blocked or full | The session keeps working, unsaved |
| Signed out | The sign-in screen |
| Not invited | The no-access screen |
| Firebase not set up | A screen naming `src/firebase/config.ts` |
| Fund data invalid | A screen offering Restore backup to those allowed |
| Write refused or failed | A toast, and the server's figures come back |
| Offline | The offline bar, with every action blocked |
| A section throws while rendering | That section reads "This section could not be drawn" with a Reload button; the rest of the page keeps working |
| Anything else throws while rendering | A root boundary offers Reload and Reset demo data |

**Why.** React removes the whole tree after an uncaught render error, so one bad
goal record would blank the page.

**Model.** The fund-data-invalid screen is the pattern for data. A local
fallback to the seed would overwrite shared data.
`RootBoundary` and `SectionBoundary` in `src/components/ui/` are the pattern for
the tree. `src/Root.tsx` puts the root boundary above `App`, so a throw in App's
own hooks still shows it. A failed section draws again when the stored data
changes, so Undo of the change that broke it brings it back.

**Check.** In a development build, throw from one goal card. Only the Purchase
targets section shows the message.

### P9. The first load has a budget

**Rule.** First-load JavaScript stays under 250 kB gzip. It was measured at
239 kB at `e05a40c`: react-dom 65.6, framer-motion 60.2, gsap with @gsap/react
56.0, app code 42.4, locomotive-scroll with lenis 10.4, and the rest 4.5.
Libraries ship in their own chunks (react, motion, gsap, scroll), so a change to
app code leaves them cached. The sign-in gate paints from the entry chunk.
Firebase Auth and Firestore load in later chunks, each under 500 kB raw. Every
chunk stays under Vite's 500 kB warning.
`scripts/bundle-budget.mjs` checks both limits. When a feature would cross the
budget, `lazy()` is the tool: the part loads behind its own `<Suspense>`
placeholder. A placeholder has the section's own shape and size and
holds no figures, so nothing moves when the section arrives. A lazy section that
uses scroll reveals registers with them after it mounts.

**Why.** One 717 kB chunk makes every visitor download the libraries again
after any app change. The libraries alone are 567 kB minified, so `lazy()` on
app sections cannot bring the entry under 500 kB; cached library chunks and a
gzip budget can be held.

**Check.** `npm run check:budget` passes. A new dependency's gzip size goes in
the commit message that adds it.

### P10. Data goes only to the owner's Firebase project

**Rule.** After it loads, the app sends requests only to these hosts:

- `firestore.googleapis.com`
- `identitytoolkit.googleapis.com`
- `securetoken.googleapis.com`
- the project's `firebaseapp.com` auth domain, for the Google sign-in popup.
- `apis.google.com`, where Firebase Auth's `signInWithPopup` loads the script
  that talks to the sign-in popup.
- `accounts.google.com`, the Google sign-in page inside the popup.

The owner added the last two hosts on 19 Dec 2026, because Google sign-in does
not work without them.

There is no analytics and no error reporting service. No remote fonts or
images load. Fonts ship with the build through Fontsource. Errors caught by P8's
boundaries go to the browser console with the section's name. Any other host is
an owner decision, recorded in this file first
(`docs/superpowers/specs/2026-12-18-shared-fund-design.md`).

**Why.** The data is personal finance. Two people read it, so it stays inside
one project the owner controls.

**Check.** Load the production build with the Network panel open, then use every
section. After the first load, every request goes to a host in the list.
Tests send requests only to the local emulators. `shoot.mjs` runs against
them and fails any request after load to a host other than `127.0.0.1:8080`
(Firestore) and `127.0.0.1:9099` (Auth). Measured on 19 Dec 2026:

- The network check (a quick-fund, the drawer, a scroll to the footer) sends
  11 requests after load per theme, all to `127.0.0.1:8080`.
- A member's page, from load through sign-in, joining, a deposit by the
  owner and removal, reaches `localhost:4174` (the preview's static files)
  20 times, `127.0.0.1:9099` 3 or 4 times (the sign-in, 4 when it creates the
  test account) and `127.0.0.1:8080` 14 or 15 times, and no other host.
- Outside the page, firebase-tools tries `firebase-public.firebaseio.com`
  when the emulators start. That is test tooling; the app never calls it.

### P11. Every claim is measured and gated

**Rule.** Every push runs the gates in CI: `npm test`, `npm run test:emulator`,
`npm run build`,
`node scripts/contrast.mjs` (exits 1 on a failing pair) and a quick `shoot.mjs`
group (axe in both themes, overflow at 320 px, the keyboard walk). The browser
group runs against the emulators. A speed or
size claim is measured on a production build, and the number goes into the
commit or doc that makes the claim.

**Why.** Every gate runs by hand today, and a full `shoot.mjs` run takes over 10
minutes, so a skipped run goes unnoticed.

**Model.** `.github/workflows/ci.yml`: 345 unit tests in UTC and Asia/Colombo (one test runs only in Asia/Colombo),
73 emulator tests on Java 25 (`npm run test:emulator`), the build,
`check:budget`, `check:contrast`, `check:design` and the browser script's quick
group against the emulators, on every push to `main`.

**Check.** The GitHub Actions run for the commit is green.

## What does not apply yet

Rules written for server-rendered apps have nothing to act on here, because
Fluff Fund has one page and no server of its own. Each applies once the app
gains what it needs.

| Rule from server-rendered apps | Why not now | Applies when |
|---|---|---|
| The URL is the only contract between pages | One page; state is in storage | Routes or shareable links arrive. Links then carry ids, such as a goal id, and never figures |
| Start every backend call at the top of the request | The only backend is Firestore, read by live listeners | A backend with request-time calls exists |
| Stream each section from the server | No server render | P9's lazy sections already follow its placeholder rule |
| Server memory keeps answers briefly | No server | A backend exists |
| Server actions and the router queue | No server actions | A backend exists |

## Growth path

1. **Deploy.** Static files suit GitHub Pages, Vercel or Netlify. A sub-path
   needs Vite's `base` setting. Hashed assets get a long cache; `index.html` gets
   none. A web app manifest and a service worker make the app installable and
   usable offline, and Safari exempts Home Screen web apps from its 7-day storage
   deletion.
2. **Real data entry.** Forms for income, fixed costs and the ledger validate
   with the same field rules as storage (P4), and each edit is a store action
   (P2).
3. **Several devices.** Decided on 18 Dec 2026 (`docs/superpowers/specs/2026-12-18-shared-fund-design.md`):
   online only, one Firestore copy, offline use a non-goal.
4. **More data.** Imported statements could outgrow localStorage, which holds
   about 5 MB per site. IndexedDB then replaces it behind the same `loadState`
   and `saveState` functions.

## Rejected alternatives

| Option | Why not now | Revisit when |
|---|---|---|
| Next.js or another server-rendered framework | No server data to render; static files need no server to run | A backend or per-goal shareable pages arrive |
| IndexedDB | The whole state is a few kB, and localStorage is simple and synchronous | Data nears 1 MB or needs history |
| A schema library (Zod, Valibot) | The hand-written validator covers version 2 with 7 tests and no dependency | Version 3, or real-data forms, where one schema would type, validate and migrate |
| React Compiler | The hot path is one memo (P3) | A profile shows re-render cost (P11) |
| A server-state cache (TanStack Query) | Firestore listeners already cache and update the state | A second backend arrives |
| Supabase | Free projects pause after about a week | The owner moves off Firebase |
| Own server | Upkeep for two users | The user count grows |
| Offline-first sync | Offline use is a non-goal | The owner wants offline use |
| Framer Motion's `LazyMotion` with `m` components | Converting every `motion.*` element touches most components, and the budget holds without it | First-load JavaScript nears 250 kB gzip |

## Conformance on 2026-12-19, after the shared fund

Read from the code at `aca9442`, after Tasks 1 to 9 of
[the shared fund plan](superpowers/plans/2026-12-18-shared-fund.md) and the P10
host change of 19 Dec 2026. ✓ follows, ~ partly. The 16 Dec tables below are
the earlier record.

| Principle | Status | Evidence |
|---|---|---|
| P1 Money has one source | ~ | Deviation 10 stays open. Every change record carries integer-cent deltas (`moneyDeltas` in `src/lib/fundDocs.ts`), and the activity text uses `formatMoney` |
| P2 One write path | ✓ | Store actions run pure transitions, then write through the coalescing `FundWriter` (250 ms quiet period) as Firestore transactions. `store.test.ts` has 73 tests and `coalesce.test.ts` 6. The session's 3 writes outside actions are accepted, as P2 states |
| P3 Derived once, one clock | ✓ | `new Date()` and `Date.now()` appear only in `src/state/clock.ts`. The activity list reads `useToday()`, and the server stamps change times. 344 tests pass and 1 skips in UTC, and 345 pass in Asia/Colombo |
| P4 Stored data is untrusted | ✓ | Every snapshot passes `fromDocs` then `migrateState` (`fundDocs.test.ts`, 17 tests). Invalid data shows the invalid screen and loads no seed (`Gate.test.tsx`, 17 tests). `session.test.ts` has 35 tests |
| P5 Motion is presentation only | ✓ | Unchanged. The sharing panel and its switches use Framer Motion alone |
| P6 Idle means idle | ✓ | 0 interval fires and 0 frame callbacks in 3 s with live figures paused, Firebase Auth and Firestore included. Firestore's own 45 s timers are listed in P6 |
| P7 Reachable, announced, reversible | ~ | The account button, panel, switches and Remove are in the keyboard map and the browser walk. Switch changes are announced. Undo refuses when the other person changed the fields. The VoiceOver walk stays with the owner |
| P8 Failure has a designed screen | ✓ | Every session status has a gate screen (`Gate.test.tsx`). Offline shows the bar, and a refused or failed write shows a toast and restores the server's figures |
| P9 First load has a budget | ✓ | 248.0 kB gzip of 250, up from 236.8. The largest later chunk is Firestore at 466.2 kB raw. Auth is 108.9 kB raw. `check:budget` passes |
| P10 Data goes only to the owner's Firebase project | ✓ | The hosts are listed in P10, with the 19 Dec 2026 measurements. The browser check fails any request after load to a host outside the emulators |
| P11 Measured and gated | ✓ | CI runs the emulator tests on Java 25 and the quick browser group against the emulators. The run for `2aa09de` passed. The run for `aca9442` passed (run 50446219912) |

## Conformance on 2026-12-16, after the fixes

Read from the code at `a86fa8e`, after Tasks 2 to 8 of the conformance plan, and updated at `c157fbe` after the final review's fixes, at `67bb820` after the 17 Dec fixes and at `afcdd5c` after the idle frame loop fix. ✓ follows, ~ partly.

| Principle | Status | Evidence |
|---|---|---|
| P1 Money has one source | ~ | Deviation 1 closed. Deviation 10 is open. |
| P2 One write path | ✓ | The 8 deciding actions call `src/lib/transitions.ts` (11 tests); the 16 earlier store tests pass unchanged |
| P3 Derived once, one clock | ✓ | `modelFor` caches one model per data and local day; store actions pass it to transitions, and a spy test counts one `computeModel` run per action. The shared tick checks the day, so a laptop that wakes past midnight moves to the new day. `new Date()` and `Date.now()` appear only in `src/state/clock.ts`. 158 tests pass in UTC and in Asia/Colombo |
| P4 Stored data is untrusted | ✓ | Backup and restore run through `migrateState`; download asks for `navigator.storage.persist()` |
| P5 Motion is presentation only | ✓ | Unchanged |
| P6 Idle means idle | ✓ | 0 interval fires and 0 frame callbacks in 3 s while paused, and 3 of the 1 s tick while running (`shoot.mjs` idle check). Deviation 11 closed in `67bb820`. Deviation 12 closed in `9ca65e7` and `afcdd5c`. |
| P7 Reachable, announced, reversible | ~ | VoiceOver walk stays with the owner. The new footer controls are in the keyboard map and the browser walk |
| P8 Failure has a designed screen | ✓ | `RootBoundary` above `App` in `src/Root.tsx`, and one `SectionBoundary` per section that retries when the data changes, 6 tests |
| P9 First load has a budget | ✓ | 236.8 kB gzip of 250 kB; the largest file is react at 210.0 kB; the build prints no warning |
| P10 Nothing leaves the browser | ✓ | 0 requests after load in both themes; a backup is a local download |
| P11 Measured and gated | ✓ | `.github/workflows/ci.yml` runs on GitHub; all 19 runs from `f08c6b6` to `ba4776c` passed, in about 4 to 5 minutes each. Since `437bd8a` the runs carry no warning |

**Deviations** (open):

10. Components still compute shown amounts. `PacingCard.tsx` subtracts spend
    from pace (lines 83 and 118). `GoalCard.tsx` subtracts the allocation from
    the rate (line 157). `LeakAnalyzer.tsx` sums the redirected items (lines 45
    and 46). `HeroCard`, `UnassignedPill`, `AllocateTab`, `NewGoalForm` and
    `SurplusSplit` clamp the leftover or surplus with `Math.max(0, …)`. The
    re-check before the plan found only deviation 1. Fix: one function per
    figure in `src/lib`, with a test. P1's search also finds control and chart
    arithmetic (slider steps, canvas stroke widths, chart scale); whether P1
    covers it is the owner's call.
11. Closed in `67bb820`. GSAP ScrollTrigger ran its own 250 ms interval, 12 fires
    in 3 s while paused. `ScrollTrigger.config({ syncInterval: 2 ** 31 - 1 })`
    clears it and starts one that waits about 24.8 days. The full browser script
    passes, so the scroll scrubs and nav anchors still follow programmatic
    scrolls.
12. Closed in `9ca65e7` and `afcdd5c`. Two frame loops ran 60 times a second
    while idle, paused or not (362 callbacks in 3 s). `patches/gsap+3.15.1.patch`
    removes the `_rafBugFix();` call in `ScrollTrigger.enable()`, an empty
    Firefox repaint frame queued forever, and `patch-package` applies it on
    `npm install`. `src/motion/idleTicker.ts` takes the Lenis render off the
    GSAP ticker after 500 ms of stillness, measured in time so a 144 Hz screen
    waits as long as a 60 Hz one. The render returns on Lenis `virtual-scroll`
    and `scroll`, on window resize, on a size change of the page and before
    every `scrollTo`, and then the GSAP ticker sleeps by itself. The idle check
    counts 0 frame callbacks in 3 s while paused, after a wheel scroll settles
    and after a touch that scrolls nothing.

**Final review** (Opus, after Task 9): 0 critical, 8 minor. Five were re-graded
to important by their effect and fixed in `c157fbe`, each with a test that failed
first:

- A short touch slide swallowed the next tap or Enter on the vault. The flag now
  clears on every press and key.
- A restore kept the routing canvas's old baseline. A restore and its Undo now
  start a new baseline.
- The day changed only on focus or visibility events. The shared tick now checks
  the day, so a laptop that wakes past midnight moves to the new day.
- `rebalance` and `assignUnassigned` ran `computeModel` twice. They now reuse
  the cached model (P3).
- The light slide knob was 2.4:1 on its track. A 1 px `accent` rim makes it
  5.1:1 (WCAG 1.4.11).

The three open minors and a CI warning were fixed on 17 Dec, each with a test
or a check that failed first:

- `SectionBoundary` never retried after Undo. It now takes the stored data as a
  reset key (`d65e8bc`).
- `RootBoundary` sat inside `App`, below the motion hooks. `src/Root.tsx` now
  wraps `App` in it (`481e482`).
- `check:budget` passed a page with no JavaScript and held only first-load files
  to the chunk limit. It now fails the empty page and reads every file in
  `dist/assets` (`48aa6a4`).
- CI warned that `actions/checkout@v4` and `actions/setup-node@v4` target the
  deprecated Node 20. All three actions moved to v7, which runs on Node 24
  (`437bd8a`).

## Conformance on 2026-12-16, before the fixes

Read from the code at `7f3dfef`. ✓ follows, ~ partly, ✗ does not.

| Principle | Status | Where it falls short |
|---|---|---|
| P1 Money has one source | ~ | Deviation 1 |
| P2 One write path | ~ | Deviation 2 |
| P3 Derived once, one clock | ✗ | Deviations 3 and 4 |
| P4 Stored data is untrusted | ~ | Deviation 5 |
| P5 Motion is presentation only | ✓ | |
| P6 Idle means idle | ~ | Deviation 6 |
| P7 Reachable, announced, reversible | ~ | VoiceOver walk not yet done |
| P8 Failure has a designed screen | ✗ | Deviation 7 |
| P9 First load has a budget | ✗ | Deviation 8 |
| P10 Nothing leaves the browser | ✓ | No request found in `src` |
| P11 Measured and gated | ✗ | Deviation 9 |

**Deviations** (all 9 closed, each with its commit):

1. `HeroCard.tsx` sums interest across vaults itself (line 25), and the hero and
   each vault have separate `InterestTicker` implementations. Closed in `3c93e71`:
   `totalInterestThisMonthCents` in `finance.ts`, and both tickers render `LiveFigure`.
2. 8 actions decide inside `store.ts`: `setPrimary`, `deleteGoal`,
   `markPurchased`, `toggleRedirect`, `addGoal`, `assignUnassigned`,
   `rebalance` and `addRule`. Closed in `7aa6eab`: `src/lib/transitions.ts`.
3. 10 component files call `useModel()`, and each call runs `computeModel` on
   every change. 4 more component calls run `computeModel` directly. Closed in
   `5f9ff77`: `modelFor` in `src/state/model.ts`.
4. 18 clock reads sit in 9 component files and the store. `LeakAnalyzer.tsx`
   fixes `now` when it mounts (line 24), so its pending round-ups and days-faster
   figures keep the old date, and the old month, while the page stays open.
   Closed in `5f9ff77`: `src/state/clock.ts` with `useToday()`.
5. No backup and restore, and no `navigator.storage.persist()` request. Closed
   in `a86fa8e`: `src/lib/backup.ts` and the footer's `BackupControls`.
6. The vault `InterestTicker` keeps its interval running while paused and only
   skips the write. Five 1 second timers (the hero and 4 vaults) keep running
   while the tab is hidden. Closed in `3c93e71`: one shared tick in
   `src/state/clock.ts`, unsubscribed while paused and stopped while hidden.
7. No error boundary anywhere in the tree. Closed in `624e161`.
8. One 717 kB chunk holds the libraries and the app, so any app change makes
   visitors download all of it again. The build warns. Closed in `4c9d29d`:
   libraries in 4 cached chunks and `npm run check:budget`.
9. No CI. Every gate runs by hand. Closed in `f08c6b6`: `.github/workflows/ci.yml`.

`docs/superpowers/plans/2026-12-16-architecture-conformance.md` fixed them in
this order: 7 (protects every screen, smallest change), 3 and 4 (correctness
after midnight), 9 (keeps the rest from slipping), 8, 2, 6, 5, 1.

## Checklist: adding a figure, an action, a field, a timer or a dependency

- [ ] A new figure is computed in `src/lib` with a test; the component only formats it (P1).
- [ ] A new action calls a pure transition that returns the state or `null`, and commits through `settle()` (P2).
- [ ] A money move has Undo; the outcome is announced (P7).
- [ ] Time comes from the clock module; `src/lib` takes `now` (P3).
- [ ] A new action has an area and an activity phrase (Task 5 table in [the shared fund plan](superpowers/plans/2026-12-18-shared-fund.md)).
- [ ] A new stored field is added to `fundDocs.ts`, `firestore.rules` and a rule test.
- [ ] A new stored field bumps the version, adds a migration and validation, and has a test with an old saved state (P4).
- [ ] A new animation uses one library per property and stops under reduced motion and pause (P5).
- [ ] A new timer or observer is created once and stops when paused or hidden (P6).
- [ ] A new control is in the README keyboard map and the `shoot.mjs` walk, with a 44 px target (P7).
- [ ] A new section sits inside an error boundary (P8), and `npm run check:budget` still passes (P9).
- [ ] A new dependency's size is in its commit; the entry chunk stays under budget (P9); it makes no network call (P10). A patched dependency's patch is re-checked when its version changes, because patch-package fails the install.
- [ ] CI is green (P11).

## Where the detail lives

| Topic | Doc |
|---|---|
| Folders, components, data model, seed data, decisions | [handover/README.md](handover/README.md) |
| Base design: intent, money model, modules, motion, accessibility | [superpowers/specs/2026-12-10-fluff-fund-design.md](superpowers/specs/2026-12-10-fluff-fund-design.md) |
| The four upgrades: data model v2, routing, tradeoff, pacing, rules | [superpowers/specs/2026-12-11-fluff-fund-upgrades-design.md](superpowers/specs/2026-12-11-fluff-fund-upgrades-design.md) |
| Build plan, Tasks 1 to 12 | [superpowers/plans/2026-12-10-fluff-fund.md](superpowers/plans/2026-12-10-fluff-fund.md) |
| Accessibility audit and contrast table | [design/accessibility-audit.md](design/accessibility-audit.md) |
| Keyboard map and commands | [../README.md](../README.md) |
| The owner's Firebase setup, in 9 steps | [setup-firebase.md](setup-firebase.md) |
