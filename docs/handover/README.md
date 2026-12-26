# Fluff Fund solution document

Written 15 Dec 2026 at commit `1d7c9de`, updated 16 Dec 2026 at `c157fbe` after the architecture conformance fixes and their final review, updated 17 Dec 2026 at `67bb820`, updated 17 Dec 2026 at `afcdd5c` after the idle frame loop fix, and updated 19 Dec 2026 at `aca9442` after the shared fund. A styled version of the 15 Dec text, at `1d7c9de`, is [`index.html`](index.html) in this folder.

## Overview

Fluff Fund is a single-page personal finance app that saves toward named purchases in Sri Lankan rupees (LKR). It is static files with no server of its own. The fund lives in the owner's Firebase project, in Firestore at `funds/main`, and the owner shares it with one invited person. The code lives at [HellRtd/fluff-fund](https://github.com/HellRtd/fluff-fund) on branch `main`; the code described here is at `aca9442`.

The app is a showcase piece built to Awwwards Site of the Day craft standards. Its seed data is believable, and the fund starts from it. Income, fixed costs and the spending ledger are sample data the user cannot edit.

| Area | What it does |
| --- | --- |
| Hero | Reserve total on an odometer, a projection curve for the Primary Focus goal, a Pause live figures button |
| Purchase targets | Up to 8 goals, one Primary Focus that receives unassigned surplus, quick deposits of Rs 10,000 and Rs 50,000 |
| Allocator drawer | New goal form and monthly allocation sliders in steps of Rs 1,000 |
| Cashflow | Routing canvas, leak analyzer, surplus split and savings rules |
| Overview | Monthly pacing card with optional auto-sweep of the unspent buffer |
| Vaults | Interest tickers, seals, slide to release a seal |
| Sign-in and sharing | A Google sign-in gate, an account button that opens the sharing panel, five switches for the invited person, an activity list, an offline bar |

The goals are consistent money math across every module, full persistence, 320 px to 1440 px layouts, and WCAG 2.2 AA in dark and light themes.

Out of scope: bank connections, a server of our own (no Cloud Functions), other currencies, editing income or ledger rows, interest inside projections, chart libraries, and offline use.

## Getting started

A new developer needs Node 22 (20.19 or newer works with Vite 8) and four commands to open the app at http://localhost:5173. Until the owner has set up Firebase, the app shows its not-set-up screen. The owner's 9 setup steps are in [`docs/setup-firebase.md`](../setup-firebase.md).

1. `git clone https://github.com/HellRtd/fluff-fund.git`
2. `cd fluff-fund`
3. `npm install` (also applies the files in `patches/` through patch-package)
4. `npm run dev`

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite development server on port 5173 |
| `npm test` | Vitest unit tests, 40 files, 345 tests; no emulator needed |
| `npm run test:emulator` | Starts the Auth and Firestore emulators and runs 73 rules and writer tests; needs Java 25 or later |
| `npm run build:emulator` | Builds `dist-emulator/` for the emulators on project `demo-fluff-fund` |
| `npm run check:deploy` | Exits 1 while `firestore.rules` still holds `OWNER_UID_NOT_SET` |
| `npm run build` | `tsc --noEmit`, then `vite build` into `dist/` |
| `npm run preview` | Serves `dist/` on http://localhost:4173 |
| `npm run check:browser` | `scripts/shoot.mjs`: browser checks against `dist-emulator/` and the emulators (Playwright 1.63.0). Run `build:emulator` first |
| `npm run check:contrast` | Contrast table for every colour pair in `src/index.css` |
| `npm run check:design` | Tokens, type scale, radii and icon strokes against the design system |
| `npm run check:budget` | First-load JavaScript under 250 kB gzip and no file over 500 kB; run after the build |

The emulators need Java 25 or later (Temurin 25 in CI), because firebase-tools 16.0.1 requires it. In an emulator build, `?as=owner`, `?as=member`, `?as=outsider` or `?as=none` in the URL signs in as a test identity on project `demo-fluff-fund` (Firestore on port 8080, Auth on port 9099).

`shoot.mjs` takes about 15 minutes for a full run. `SHOOT_QUICK=1` runs the 3 minute group CI uses. `SHOOT_FINAL=1`, `SHOOT_T11=1` or `SHOOT_T12=1` run one older group.

The build splits react, motion, gsap and scroll into their own files, so an app release leaves those cached. Firebase Auth and Firestore load in later chunks, behind the sign-in gate. First load is 248.0 kB gzip of 250, the largest later chunk is Firestore at 466.2 kB raw, and the build prints no warning.

## Architecture

Fluff Fund is a React 19 single-page app built with Vite 8 and TypeScript 7, styled with Tailwind 4. A component calls a store action. The store settles the new state through the finance engine, shows it, and hands the before and after states to the `FundWriter`, which writes them to Firestore. Snapshot listeners bring the other person's change back into the store, and components re-read the model.

![Every change runs component, store, finance engine, then back to the page](architecture.svg)

The finance engine never imports React, so every money rule is testable in Node. The motion layer animates wrapper elements and never touches money state.

| Folder | Role |
| --- | --- |
| `src/components/` | UI, one folder per page area: header, hero, overview, goals, drawer, cashflow, vaults, ui, effects, gate, fund |
| `src/components/gate/` | `Gate` shows the app only while the session is ready; `GateScreen` draws every other status |
| `src/components/fund/` | The account button, the sharing panel with its switches and Remove, and the activity list |
| `src/firebase/` | The only code that imports the Firebase SDK: `client.ts`, `auth.ts`, `fund.ts` (listeners), `people.ts` (invites, members, switches), `writer.ts` (transactions), and `config.ts` (the web config, with no SDK import) |
| `src/state/` | zustand store, actions, toasts, announcements; `session.ts` (sign-in, access, first upload and the gate's status); `fundWriter.ts` and `coalesce.ts` (the writer interface and its 250 ms merge); `clock.ts` (the one clock, `useToday()`, the shared 1 s tick); `model.ts` (one model per data and local day, read by `useModel()`) |
| `src/lib/` | Pure money, date, projection, routing, tradeoff, pacing, rules, validation, storage and backup functions, `transitions.ts` (the store's deciding actions), `access.ts` (the five switches), `fundDocs.ts` (state to Firestore documents and back), `activity.ts`, `undo.ts` and `firstSignIn.ts`, with tests beside them |
| `src/motion/` | GSAP setup, intro, opening timeline, scroll moments, Locomotive provider, Framer springs |
| `src/hooks/` | `useActiveSection`, `useFocusTrap`, `useTheme` |
| `src/index.css` | Theme tokens, Tailwind import, keyframes |
| `firestore.rules`, `firebase.json` | The security rules and the Hosting and emulator settings. `tests/emulator/` holds the rule and writer tests |
| `scripts/` | `shoot.mjs` browser checks, `contrast.mjs` contrast table, `check-design.mjs` design check, `bundle-budget.mjs` first-load budget, `emulator-rules.mjs` (the emulator's rules copy and `--check`), `with-preview.mjs` |
| `.github/workflows/ci.yml` | CI on every push and pull request to `main` |

Runtime libraries: react, react-dom, zustand, framer-motion, gsap with @gsap/react, locomotive-scroll, lucide-react at stroke 1.5, and Fontsource fonts. Firebase JS SDK 13 (Auth and Firestore) loads in its own chunks, and firebase-tools 16 runs the emulators and the deploy. There is no router or chart library, and no Cloud Functions.

## Money model

Every figure on screen comes from pure functions in `src/lib/` that hold no React code. Money is integer cents (Rs 1 = 100). Allocations sit on a Rs 1,000 grid.

```latex
\text{surplus} = \text{netIncome} - \text{fixedCosts} - \sum \text{non-redirected recurring} - \text{discretionaryBudget}
```

```latex
\text{leftover} = \text{surplus} - \sum \text{allocations} \qquad \text{rate}(g) = \text{allocation}(g) + [g = \text{primary}] \cdot \text{leftover}
```

```latex
\text{days} = \left\lceil \frac{\text{target} - \text{saved} - \text{lump} - \text{rollover}}{\text{rate}} \times 30.436875 \right\rceil
```

With the seed on 10 Dec 2026, net income is Rs 850,000, surplus Rs 238,821, leftover Rs 30,821, and Leica Q3 lands on 19 Feb 2027.

| Rule | Behaviour | File |
| --- | --- | --- |
| Primary Focus | At most one goal; it receives the whole leftover. A funded goal cannot be primary | `finance.ts` |
| Funded | Only real deposits count (`saved >= target`). The impulse lump and the rollover move the ETA but never the balance | `finance.ts` |
| Over-allocation guard | When surplus falls below the allocations, they scale down proportionally to the Rs 1,000 grid, with a toast | `finance.ts` |
| Quick-fund draw order | The goal's own unsealed vault, then the Everyday Buffer, then other unsealed vaults by largest free cash | `finance.ts` |
| Safe to spend | Sum of free cash in unsealed vaults | `finance.ts` |
| Interest | `vaultTotal × APY × seconds since month start / (365 × 86400)`. Display only, never credited | `finance.ts` |
| Projection curve | 120 samples of `Σ min(target, saved + boost + rollover + rate × t)`, horizon 6 to 60 months | `projection.ts` |
| Routing splits | Essentials 60.7%, discretionary 11.2%, goal pool 28.1%. Discretionary maximum Rs 125,821 | `router.ts` |
| Tradeoff | Pull Rs 25,000 from the lowest-priority donor. Seed reads "Pull Rs 25,000 from Reserve (+261 days) to hit Leica Q3 19 days sooner" | `tradeoff.ts` |
| Pacing | `pace = budget × day / daysInMonth`; `rollover = max(0, pace − spent)`. Seed on 10 Dec is Rs 30,805 over pace | `pacing.ts` |
| Savings rules | Skip moves a fixed amount to the primary goal; round-up sweeps `(unit − amount % unit) % unit` per impulse buy into a vault. Seed has Rs 550 pending | `rules.ts` |

The whole state passes through `settle()` after each change. It equals `withBudgetInLimit(applyFundedRules(data))`, so funded goals release their allocation and the discretionary budget stays inside its range.

## Data and persistence

The fund is `AppState` version 2, stored as Firestore documents under `funds/main`. A change reaches the other person's open screen within 2 seconds. The app is online only: while offline every data action is blocked and Firestore never receives a queued write. Local storage keeps `fluff-fund/theme`, the intro flag and `fluff-fund/linked@1`. The old key `fluff-fund/state@1` is read once, at the owner's first sign-in.

| Path | Fields |
| --- | --- |
| `funds/main` | `version`, `seededAt`, `profile`, `primaryGoalId`, `redirectedIds`, `autoSweep`, `ownerUid`, `ownerName`, `changeId`, `changedBy` |
| `funds/main/goals/{id}` | the `Goal` fields, `order`, `changeId` |
| `funds/main/vaults/{id}` | the `Vault` fields, `order`, `changeId` |
| `funds/main/ledger/{id}` | the `LedgerItem` fields, `order` |
| `funds/main/rules/{id}` | the `SavingsRule` fields, `order` |
| `funds/main/members/{uid}` | `email`, `name`, `switches`, `joinedAt` |
| `funds/main/invites/{email}` | `email`, `switches`, `invitedAt` |
| `funds/main/changes/{changeId}` | `by`, `at`, `area`, `kind`, `text`, `deltas`, and `undoes` on an Undo |

- Every write batch sets `funds/main.changeId` to a new id and `changedBy` to the writer's uid. It also creates `changes/{changeId}` in the same batch.
- `order` is the item's index in its list. Reads sort by `order`, then id.
- `area` is one of `deposits`, `goals`, `vaults`, `rules`, `backups` or `people`. `kind` is `move`, `spend`, `replace` or `edit`.
- `deltas` maps `goals/{id}` or `vaults/{id}` to the change in cents, at most 5 entries. A `move` sums to 0.
- The Undo of a `move` or `spend` is written as `changes/undo-{id}` with the original's deltas negated. Only the original's writer may write it, and a change can be undone once.
- Change records are never updated or deleted. `at` is the server time.
- The default switches are Deposits and Goals on, Vaults, Savings rules and Backups off.
- The owner is named by `ownerUid()` in `firestore.rules`. The rules are the only enforcement of the switches and of the money checks.

The `AppState` fields, as the app holds them:

| `AppState` field | Holds |
| --- | --- |
| `version` | Always `2` |
| `seededAt` | ISO time the seed was created |
| `profile` | Net income, fixed costs and their breakdown, impulse monthly average, `discretionaryBudgetCents` |
| `goals` | Name, short name, category, target, saved, allocation, vault id |
| `vaults` | Name, kind, APY in basis points, free cash, sealed flag |
| `ledger` | Merchant, note, `recurring` or `impulse`, amount, date |
| `primaryGoalId` | One goal id or null |
| `redirectedIds` | Ledger ids redirected in the leak analyzer |
| `autoSweep` | Pacing card switch |
| `rules` | Savings rules: kind, merchant, label, amount, target vault, enabled, swept ids, moved total |

Writing and reading run through these files.

1. A store action runs a pure transition, settles the result and shows it at once.
2. The coalescing `FundWriter` holds writes for one subject until 250 ms pass with no new step. It sends them as one Firestore transaction with one change record. Deposits and rule runs plan again on the server's figures first.
3. Snapshot listeners pass every document set through `fromDocs` in `src/lib/fundDocs.ts`, then `migrateState`. A valid version 1 state migrates: the discretionary budget copies the impulse average, `autoSweep` is false, and the 2 seed rules are added.
4. Invalid fund data shows the invalid screen and never loads the seed, because the seed would overwrite shared data.
5. The session writes outside store actions in three places: the first upload, the choose-local replace and the invalid-screen repair. `App` is not mounted then, and the store holds no fund.
6. "Download backup" in the footer saves the state as `fluff-fund-backup-YYYY-MM-DD.json` and asks for persistent storage. "Restore backup" reads a file through `parseBackup` in `src/lib/backup.ts`, which runs the same `migrateState` checks, and shows a toast with Undo. A file over 1 MB or of the wrong shape changes nothing.

### Session statuses

`src/state/session.ts` sets one status. The gate shows the app only at `ready`.

| Status | Meaning | Screen |
| --- | --- | --- |
| `starting` | Firebase is loading, or a replace is on its way | "Opening your fund." |
| `signed-out` | No signed-in account | The sign-in screen |
| `no-access` | The account is neither the owner nor a member or invitee | The no-access screen, with Sign out |
| `not-set-up` | `FIREBASE_CONFIG` has an empty field | The screen that names `src/firebase/config.ts` |
| `choose` | The owner's browser holds its own copy and the server has a fund | A choice between the shared fund and this browser's copy |
| `ready` | The fund is loaded | The app |
| `invalid` | The fund's data failed validation | The invalid screen, with Restore backup when the Backups switch allows it |
| `failed` | Loading or a first write failed | The failed screen, with Reload |

The first sign-in of the owner uploads this browser's saved copy, or the seed when it has none, if the server has no fund. A member always opens the server's fund.

| Seed goal | Target | Saved | Monthly allocation | Vault |
| --- | --- | --- | --- | --- |
| Leica Q3 (primary) | Rs 2,150,000 | Rs 1,985,000 | Rs 40,000 | Fixed Deposit Reserve |
| Tokyo | Rs 3,200,000 | Rs 2,150,000 | Rs 65,000 | Treasury Bill Ladder |
| Reserve | Rs 3,600,000 | Rs 2,880,000 | Rs 60,000 | Fixed Deposit Reserve |
| Embody | Rs 780,000 | Rs 552,000 | Rs 25,000 | Fixed Deposit Reserve |
| OP-1 | Rs 720,000 | Rs 380,000 | Rs 18,000 | Money Market Fund |

| Seed vault | APY | Free cash | Sealed |
| --- | --- | --- | --- |
| Everyday Buffer | 3.00% | Rs 285,000 | No |
| Fixed Deposit Reserve | 8.50% | Rs 120,000 | No |
| Treasury Bill Ladder | 7.90% | Rs 400,000 | Yes |
| Money Market Fund | 8.75% | Rs 75,000 | No |

The ledger seeds 14 items: 6 impulse buys (Daraz, PickMe Food, ODEL, Cocktail bar, Airport lounge, Apple reseller) and 8 subscriptions. Ledger dates are relative to the seed day, so the data stays current on any first visit.

## Feature map

The page runs top to bottom as header, Overview, Purchase targets, Cashflow, Vaults and footer. `src/App.tsx` composes them in that order.

| Area | Components (under `src/components/`) | Behaviour |
| --- | --- | --- |
| Header | `header/Header`, `NavPill`, `SafeToSpend`, `UnassignedPill`, `ThemeToggle` | Glass bar that compacts after 80 px of scroll. Nav follows the section in view. Unassigned pill opens "Give it a job" to assign the leftover to a goal |
| Hero (Overview) | `hero/HeroCard`, `VelocityChart`, `ui/Odometer` | Total saved and monthly velocity on rolling digits. Projection curve with keyboard-steppable markers and a magnetic crosshair |
| Monthly pacing (Overview) | `overview/PacingCard` | Spent against ideal pace for the month, and the auto-sweep switch that sends the rollover to the primary goal |
| Purchase targets | `goals/GoalGrid`, `GoalCard`, `GoalMenu`, `GoalDialogs`, `EditGoalForm`, `QuickFundButton`, `SegmentedProgress` | Up to 8 goals. Star sets the primary. Quick-fund deposits Rs 10,000 or Rs 50,000 with Undo. Menu holds Adjust allocation, Edit goal and Delete goal. The last two open in `GoalDialogs`, a chunk of its own; `GoalFields` holds the fields the edit form shares with `NewGoalForm`. A funded card shows Mark purchased |
| Allocator drawer | `drawer/AllocatorDrawer`, `AllocateTab`, `AllocationSlider`, `NewGoalForm`, `TradeoffGroup` | Modal drawer with New goal and Allocate tabs. A slider at its limit offers to pull Rs 25,000 from another goal |
| Routing canvas (Cashflow) | `cashflow/RoutingCanvas`, `SplitPill` | Income flows through three splits to each goal. Dragging a split pill moves the discretionary budget and updates every ETA live |
| Leak analyzer (Cashflow) | `cashflow/LeakAnalyzer`, `SkipButton` | Ledger with filters. Redirect a subscription or a one-off buy to the primary goal and see the days saved |
| Savings rules (Cashflow) | `cashflow/RulesPanel`, `RuleForm` | Skip and round-up rules, Trigger rule now, add or delete a rule, at most 8 rules |
| Surplus split (Cashflow) | `cashflow/SurplusSplit` | Bar showing how each month's surplus divides across goals |
| Vaults | `vaults/VaultWall`, `VaultBox`, `InterestTicker`, `SlideToRelease` | Four vaults with live interest. A sealed vault needs a full slide, or a tap or Enter then a confirm, to break its seal |
| Sign-in gate | `gate/Gate`, `GateScreen` | Shows the app only while the session is `ready`. Every other status shows its screen, so a lost access removes every figure from the page |
| Account and sharing | `fund/AccountButton`, `FundPanel`, `SharingSection`, `ActivityList` | The round button before New goal opens a panel. The owner invites one person, flips five switches, reads the access sentence, and removes the person. Both people read the activity list |
| Member limits and offline | `ui/AreaNote`, `ui/OfflineBar`, `hooks/useCan` | A switched-off area shows one note under its header and its controls turn `aria-disabled`. The offline bar shows while offline and every data action is blocked |
| Shared UI | `ui/Announcer`, `Toasts`, `SkipLink`, `Card`, `SectionHeader`, `effects/NoiseOverlay` | Screen reader announcements, Undo toasts, film grain, pointer spotlight on card borders |

Every money change goes through `src/state/store.ts`, a zustand store. Each action that decides something calls a pure function in `src/lib/transitions.ts`, then commits the result. Actions that move money (quick-fund, redirect, skip rule, round-up sweep) add a toast with Undo. Any later change removes Undo from older toasts, so Undo never reverses a newer change. Undo also refuses when the other person changed the same fields since.

## Theming and motion

Colours are CSS variables in `src/index.css`, set per theme on `html[data-theme]` and exposed to Tailwind 4 through `@theme inline`. An inline script in `index.html` sets the theme before first paint, so the wrong theme never flashes.

| Token | Dark | Light | Use |
| --- | --- | --- | --- |
| `--canvas` | #0A0A0C | #EFEFF2 | Page background |
| `--surface` | #121215 | #FFFFFF | Cards and drawer |
| `--ink` | #F4F4F6 | #0A0A0C | Body text |
| `--muted` | #8A8F98 | #5D626C | Secondary text |
| `--control` | #6E737C | #767B85 | Borders that must reach 3:1 |
| `--accent` | #FF7A1A | #B93D0A | Orange primary: progress, focus rings, chart line |
| `--accent-fill` | #FF7A1A | #FF7A1A | Large orange fills, always with #0A0A0C text |
| `--growth` | #14B8A6 | #0F766E | Teal secondary, growth only: interest, days sooner |

Type is Instrument Serif for display, Inter for UI, and JetBrains Mono with `tabular-nums` for every figure. Fonts are self-hosted through Fontsource.

Three libraries share motion, and no element gets two libraries on one property.

| Library | Owns | Files |
| --- | --- | --- |
| GSAP 3.15 (ScrollTrigger, SplitText, DrawSVG, CustomEase `fluff`) | Intro curtain, opening timeline, scroll reveals on `[data-rise]` and `[data-anim]` wrappers, header compaction | `src/motion/gsap.ts`, `Intro.tsx`, `useOpeningTimeline.ts`, `useScrollMoments.ts` |
| Locomotive Scroll 5 (Lenis) | Smooth scrolling and nav glides, on GSAP's ticker | `src/motion/SmoothScroll.tsx` |
| Framer Motion | Responses to the person's actions: springs, drawer, popovers, chip flight, odometers | `src/motion/springs.ts` and components |
| CSS keyframes | Route pulses, the Unassigned pill pulse, live dots | `src/index.css` |

Reduced motion turns off the intro, smooth scroll, scroll effects and the spotlight, and shows every element in its final state. The Pause live figures button sets `ui.livePaused`, which stops the interest tickers, pulses and shimmer.

## Accessibility

The target is WCAG 2.2 AA in both themes. axe-core reports 0 violations for the `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` and `wcag22aa` rule sets, with the drawer closed and open. All 30 colour pairs in `scripts/contrast.mjs` pass.

| Mechanism | Where | Criterion |
| --- | --- | --- |
| One polite live region fed by `announce()` in the store | `ui/Announcer.tsx` | 4.1.3 Status messages |
| Undo on every money change; confirms stay armed until focus leaves or Esc | `ui/Toasts.tsx`, goal and rule confirms | 3.3.4 Error prevention |
| Pause live figures stops tickers, pulses and shimmer | Hero, `ui.livePaused` | 2.2.2 Pause, stop, hide |
| − and + buttons beside every draggable pill; a tap, Enter or Space then a confirm in place of the slide | Routing canvas, vaults | 2.5.7 Dragging movements |
| 44 px targets for main controls, 32 px minimum for row buttons | All controls | 2.5.8 Target size |
| Focus trap and focus return in the drawer; focus moves to the next card heading after a delete | `hooks/useFocusTrap.ts`, `goals/focusAfterRemoval.ts` | 2.4.3 Focus order |
| Charts are `role="img"` with a summary label; the projection chart steps markers with arrow keys | `VelocityChart`, `PacingCard` | 1.1.1 Non-text content |
| Layout holds from 320 px to 1440 px and at 400% zoom with no horizontal scroll | Whole page | 1.4.10 Reflow |

The full keyboard map (tab order, Enter, Escape and arrow keys for every control) is in `README.md`. The original audit, with its findings and contrast table, is `docs/design/accessibility-audit.md`.

One check is still manual: a VoiceOver walk on macOS and iOS. It cannot run in the build container.

## Testing and quality gates

Eight gates passed at `aca9442`: 344 unit tests passing and 1 skipped in UTC, and 345 of 345 in Asia/Colombo (one test runs only there), 73 of 73 emulator tests, the production build with no warning, `check:budget` at 248.0 kB gzip, `check:contrast`, `check:design`, and the browser script against the emulators. CI runs all of them on GitHub, with the browser script's quick group in place of the full run, and the emulator tests on Java 25. Run `npm test` and `npm run build` before every commit.

| Test file | Tests | Covers |
| --- | --- | --- |
| `src/state/store.test.ts` | 73 | Store actions, writes through the writer, Undo scope and refusal, reset, rule triggers, backup restore, one model run per action, snapshots that arrive mid-action |
| `src/state/session.test.ts` | 35 | Sign-in statuses, first upload, the choice between copies, repair with a backup, access lost |
| `src/lib/fundDocs.test.ts` | 17 | State to Firestore documents and back, validation, deltas |
| `src/components/gate/Gate.test.tsx` | 17 | Every gate screen, sign-in and sign-out, the choice, Restore backup |
| `src/components/fund/FundPanel.test.tsx` | 16 | Invite, switches, Remove, the member's view, Esc and focus |
| `src/lib/undo.test.ts` | 9 | Undo plans and refusals |
| `src/lib/access.test.ts` | 7 | Switch names, sentences, email check |
| `src/lib/activity.test.ts` | 6 | Activity line and time |
| `src/lib/firstSignIn.test.ts` | 6 | What the first sign-in does with each copy |
| `src/state/coalesce.test.ts` | 6 | One write per 250 ms pause |
| `src/components/ui/AreaNote.test.tsx` | 5 | The member's notes, disabled controls, the offline bar |
| `src/state/fundWriter.test.ts` | 3 | The null writer |
| `tests/emulator/` | 73 | Security rules and the writer against the Firestore emulator (2 files, run by `npm run test:emulator`) |
| `src/lib/finance.test.ts` | 12 | Surplus, rates, ETAs, quick-fund draws, funded rules, total interest |
| `src/lib/transitions.test.ts` | 11 | Primary goal, delete, purchase, redirect trim, goal and rule limits, allocation moves |
| `scripts/check-design.test.mjs` | 8 | Design check: tokens, type scale, radii, alpha, raw colours, icon stroke |
| `src/components/vaults/SlideToRelease.test.tsx` | 8 | Slide threshold, spring back, tap and keyboard confirm, a tap after a short touch slide |
| `src/lib/rules.test.ts` | 7 | Rule matching, round-ups, pending amounts |
| `src/lib/storage.test.ts` | 11 | Load, save, version 1 migration, corrupt data, the link flag |
| `src/lib/backup.test.ts` | 6 | Round trip, version 1, newer version, wrong shape, 1 MB limit, file name |
| `src/lib/router.test.ts` | 6 | Splits, discretionary range, budget clamp |
| `src/lib/money.test.ts` | 5 | LKR formatting, signs and compact labels |
| `src/lib/projection.test.ts` | 5 | Projection series and horizon |
| `src/lib/tradeoff.test.ts` | 5 | Donor choice and pull amount |
| `scripts/bundle-budget.test.mjs` | 7 | First-load file list, gzip total, chunk limits for every chunk, a page with no JavaScript |
| `src/components/ui/boundaries.test.tsx` | 5 | Section fallback, sibling stays usable, section name logged, root fallback reset, a section draws again after Undo |
| `src/components/ui/LiveFigure.test.tsx` | 4 | One shared interval, stops while paused and hidden |
| `src/motion/idleTicker.test.ts` | 8 | The sleep and wake rules: the render leaves the ticker after the still time, a moving frame restarts the count, a wake runs it again, destroy and init after destroy, a fast frame rate |
| `src/motion/SmoothScroll.test.tsx` | 7 | The Lenis clock resets on a wake after a sleep; `virtual-scroll`, `scroll`, window resize, page size change and `scrollTo` each put the step back on the ticker; unmount removes the resize wake |
| `src/motion/gsap.test.ts` | 1 | ScrollTrigger queues no empty repaint frame when it registers |
| `src/Root.test.tsx` | 2 | A throw in App itself shows the root fallback; the gate wraps App |
| `src/components/Footer.test.tsx` | 2 | The Backups gate and the Reset label |
| `src/state/clock.test.ts` | 5 | Day key, one date per day, midnight change, one shared tick, a new day on wake |
| `src/lib/dates.test.ts` | 3 | Day-first dates |
| `src/lib/intro.test.ts` | 3 | When the intro plays, chart marker timing |
| `src/lib/layout.test.ts` | 3 | Card spans in the goal grid |
| `src/lib/pacing.test.ts` | 3 | Pace, over pace, rollover |
| `src/lib/validation.test.ts` | 3 | New goal form rules, rupee text parsing |
| `src/lib/theme.test.ts` | 2 | Theme choice and storage |
| `src/state/model.test.ts` | 2 | One model per data and local day |
| `src/state/clock.dom.test.ts` | 1 | Day change after the tab was hidden |

`scripts/shoot.mjs` drives Chromium through Playwright against `npm run preview` and exits 1 on any failure.

- Screenshots in both themes at 320, 390, 768, 1024 and 1440 px.
- Horizontal overflow and clipped text checks, also at 400% zoom.
- axe-core with the WCAG 2.2 AA rule sets in both themes.
- A walk through the README keyboard map.
- The signed-out gate, the owner's sharing panel by keyboard, the member's limits, the offline bar, and an owner and a member on two pages at once, all against the Auth and Firestore emulators.
- No request after load to a host other than the emulators, and a backup download, rejected file and restore.
- Feature checks for each task: routing canvas, tradeoff, pacing, rules, Undo, focus after removal, slide to release.

Component test files run in happy-dom. The browser script covers the other components.

## Decisions log

The owner set the direction, and reviewers ruled on details during the build. Each row below still holds in the code. A change to any of them is a product decision.

| Decision | Reason | Made by |
| --- | --- | --- |
| All amounts in LKR, integer cents, day-first dates | Owner request | Owner |
| Dark and light themes, orange primary, teal secondary | Owner request; light values chosen to pass contrast | Owner |
| Pulses use the orange accent, never gold #D4AF37 | Gold dropped with the palette change | Owner |
| Storage key stays `fluff-fund/state@1`; version bumps to 2 with a migration | Existing saved data must survive the upgrades | Owner |
| Time zone Asia/Colombo for pacing and dates | Owner's location | Owner |
| Commits go straight to `main` and are pushed after each one | Owner's brief | Owner |
| ETA dates round up to whole days | Leica Q3 is 70.91 days from 10 Dec, which must read 19 Feb 2027 | Review |
| Desktop nav from 1024 px, floating pill below | The header overflowed at 768 to 1023 px | Review |
| Theme toggle also in the footer on every width | Phones had no way to switch theme | Review |
| No Undo toast for allocations, seals, redirects, adding or toggling rules | Each one switches back in place; Undo covers deposits, deletes and purchases | Review |
| Footer line scroll fade starts at 45% opacity | 15% failed contrast at about 1.4:1 | Review |
| A later change removes Undo from older toasts | Undo from a stale snapshot reversed newer changes | Final review |
| Skip button name starts with its visible text | WCAG 2.5.3 label in name | Review |
| Savings chip overlay renders into `document.body` | A transformed ancestor broke `position: fixed` | Review |
| One shared fund in the owner's Firebase project, on the free Spark plan | The free plan does not pause after days without use, which ruled out Supabase | Owner |
| Online only; offline blocks every data action | The owner ruled offline use a non-goal | Owner |
| The Firestore copy wins over any local copy | The first sign-in asks the owner which copy to keep | Owner |
| The rules name the owner by Firebase user id | The owner's email stays out of the public repo | Spec |
| `apis.google.com` and `accounts.google.com` added to P10 on 19 Dec 2026 | Google sign-in does not work without them | Owner |
| Invalid fund data never loads the seed | The seed would overwrite the shared fund | Spec |

The full ruling list, with costs if wrong, is in the build ledger. That ledger stays local and is not in the repo.

## Known issues and next steps

No known defects are open at `aca9442`. One architecture deviation and six other items remain for the next owner. The bundle warning, the missing CI, the missing backup and the missing deployment path are fixed.

| Item | Detail | Suggested action |
| --- | --- | --- |
| VoiceOver walk | The screen reader pass on macOS and iOS could not run in the Linux build container | Walk the README keyboard map with VoiceOver in Safari |
| Figures computed in components (architecture deviation 10) | PacingCard, GoalCard and LeakAnalyzer compute shown amounts, and 5 components clamp the leftover with `Math.max(0, …)` | Move each into `src/lib` with a test |
| Restyle not in the code | The design-system and canvas artifacts show a 16 Dec restyle (Fraunces and Manrope, accent fill `#fb502a`) that `src/index.css` does not hold | Port it, or mark the artifacts as a proposal |
| Stale branch | `wip/task-3` remains on GitHub; deleting it from the build session was refused | Delete it on GitHub |
| Empty rollover with seed data | The seed overspends by Rs 30,805 on 10 Dec, so the dashed rollover segment shows nothing | Expected; spending under pace shows it |
| Firebase setup by the owner | The project, the web config in `src/firebase/config.ts` and the owner's id in `firestore.rules` are the owner's to add | Follow [`docs/setup-firebase.md`](../setup-firebase.md), then `npm run check:deploy` and `npx firebase deploy` |
| Unused storage helpers | `loadState` and `saveState` in `src/lib/storage.ts` have no caller and stay, since the session reads the old copy through `readLocalState` | Remove them when the old key is no longer read |

Income, fixed costs and the ledger are seed data with no editing UI. Real use would need forms for them, which the original spec ruled out of scope.

## Where to find things

Every design decision traces back to two specs and one plan in `docs/`.

| Path | Contents |
| --- | --- |
| `README.md` | Features, commands, data notes, full keyboard map |
| `docs/setup-firebase.md` | The owner's 9 Firebase steps, the invite steps and the emulator commands |
| `docs/superpowers/specs/2026-12-18-shared-fund-design.md` | The shared fund spec: roles, switches, rules, owner steps |
| `docs/superpowers/plans/2026-12-18-shared-fund.md` | The shared fund plan, Tasks 1 to 10, with the data contract |
| `docs/architecture.md` | The 11 principles, each with its check, and the conformance record |
| `docs/superpowers/plans/2026-12-16-architecture-conformance.md` | The plan that closed deviations 1 to 9 |
| `docs/design-system/` | Tokens, type scale, components and the rules `check:design` enforces |
| `docs/superpowers/specs/2026-12-10-fluff-fund-design.md` | Base design spec: intent, money model, modules, motion, accessibility |
| `docs/superpowers/specs/2026-12-11-fluff-fund-upgrades-design.md` | Spec section 11: data model v2, routing canvas, tradeoff, pacing, savings rules |
| `docs/superpowers/specs/2026-12-11-fluff-fund-upgrades-request.md` | Owner's upgrade request, verbatim, with decisions |
| `docs/superpowers/plans/2026-12-10-fluff-fund.md` | Implementation plan, Tasks 1 to 12 with exact tests and values |
| `docs/design/accessibility-audit.md` | WCAG audit of the design, contrast table, screen reader notes |
| `docs/design/canvas-main.dc.html`, `canvas-light.dc.html` | Visual design comps, dark and light |
| `scripts/shoot.mjs`, `scripts/contrast.mjs`, `scripts/bundle-budget.mjs`, `scripts/check-design.mjs` | Browser checks, contrast table, first-load budget, design check |
| `.github/workflows/ci.yml` | CI: unit tests in two time zones, build, budget, contrast, design, quick browser group |

The build ran in 13 steps, one feature commit each, most followed by a fix commit from review.

| Date | Commit | Change |
| --- | --- | --- |
| 19 Dec 2026 | `aca9442` | P10 allows the Google sign-in hosts |
| 19 Dec 2026 | `2aa09de` | Browser checks run against the Firebase emulators (Task 9) |
| 19 Dec 2026 | `3bae4a4` | The member's limits and the offline bar (Task 8) |
| 17 Dec 2026 | `9ca65e7`, `595c2bc`, `afcdd5c` | Deviation 12 closed: a GSAP patch removes ScrollTrigger's empty frame loop, and the Lenis render sleeps after 500 ms still; `shoot.mjs` counts frame callbacks on an idle page |
| 17 Dec 2026 | `67bb820` | ScrollTrigger's 250 ms poll stopped; `shoot.mjs` counts interval fires on an idle page (architecture deviation 11) |
| 17 Dec 2026 | `437bd8a` | CI actions moved to v7, which runs on Node 24 |
| 17 Dec 2026 | `d65e8bc` | A failed section draws again after Undo |
| 17 Dec 2026 | `481e482` | The root boundary sits above App |
| 17 Dec 2026 | `48aa6a4` | `check:budget` fails a page with no JavaScript and checks every chunk |
| 16 Dec 2026 | `c157fbe` | Final review fixes: a tap after a short touch slide, a restore resets the canvas baseline, a new day on wake, one model run per action, the knob's rim |
| 16 Dec 2026 | `a86fa8e` | Backup and restore as a JSON file (conformance Task 8) |
| 16 Dec 2026 | `3c93e71` | One shared tick for live figures (conformance Task 7) |
| 16 Dec 2026 | `7aa6eab` | Store decisions moved into pure transitions (conformance Task 6) |
| 16 Dec 2026 | `4c9d29d` | Libraries in cached chunks, first-load budget (conformance Task 5) |
| 16 Dec 2026 | `f08c6b6` | CI on GitHub and the quick browser group (conformance Task 4) |
| 16 Dec 2026 | `5f9ff77` | One clock and one model per change (conformance Task 3) |
| 16 Dec 2026 | `733f4ab` | Slide to release replaces the wax seal |
| 16 Dec 2026 | `624e161` | Error boundaries per section and at the root (conformance Task 2) |
| 11 Dec 2026 | `1d7c9de` | Final review fixes: Undo scope, rollover in the curve, focus after removals |
| 11 Dec 2026 | `dfde97c` | Savings micro-rules (Task 12) |
| 10 Dec 2026 | `5537cf9` | Tradeoff rebalancer and rollover pacing (Task 11) |
| 10 Dec 2026 | `5b2a8d8` | Routing canvas and data model v2 (Task 10) |
| 10 Dec 2026 | `3862ebb` | Film grain, spotlight borders, final polish (Task 9) |
| 10 Dec 2026 | `369dd5f` | GSAP intro, opening timeline, scroll motion (Task 8) |
| 10 Dec 2026 | `f4ac36f` | Vaults wall with interest tickers and seals (Task 7) |
| 10 Dec 2026 | `53d8415` | Leak analyzer, surplus split, persistence (Task 6) |
| 10 Dec 2026 | `18e23bb` | Allocator drawer and new goal form (Task 5) |
| 10 Dec 2026 | `950dc2c` | Goal cards with quick-fund (Task 4) |
| 10 Dec 2026 | `abb344d` | Layout, hero metric, projection curve (Task 3) |
| 10 Dec 2026 | `1e26447` | Finance engine, seed data, store (Task 2) |
| 10 Dec 2026 | `56f1d36` | Project setup, design tokens, typography (Task 1) |

Run `git log --oneline` for all 31 commits, fix commits included.
