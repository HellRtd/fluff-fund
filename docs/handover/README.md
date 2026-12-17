# Fluff Fund solution document

Written 15 Dec 2026 at commit `1d7c9de`, updated 16 Dec 2026 at `c157fbe` after the architecture conformance fixes and their final review, updated 17 Dec 2026 at `67bb820`, and updated 17 Dec 2026 at `afcdd5c` after the idle frame loop fix. A styled version of the 15 Dec text, at `1d7c9de`, is [`index.html`](index.html) in this folder.

## Overview

Fluff Fund is a single-page personal finance app that saves toward named purchases in Sri Lankan rupees (LKR). It runs entirely in the browser, keeps its data in localStorage, and has no backend. The code lives at [HellRtd/fluff-fund](https://github.com/HellRtd/fluff-fund) on branch `main`; the code described here is at `afcdd5c`.

The app is a showcase piece built to Awwwards Site of the Day craft standards. It runs on believable seed data with no setup. Income, fixed costs and the spending ledger are sample data the user cannot edit.

| Area | What it does |
| --- | --- |
| Hero | Reserve total on an odometer, a projection curve for the Primary Focus goal, a Pause live figures button |
| Purchase targets | Up to 8 goals, one Primary Focus that receives unassigned surplus, quick deposits of Rs 10,000 and Rs 50,000 |
| Allocator drawer | New goal form and monthly allocation sliders in steps of Rs 1,000 |
| Cashflow | Routing canvas, leak analyzer, surplus split and savings rules |
| Overview | Monthly pacing card with optional auto-sweep of the unspent buffer |
| Vaults | Interest tickers, seals, slide to release a seal |

The goals are consistent money math across every module, full persistence, 320 px to 1440 px layouts, and WCAG 2.2 AA in dark and light themes.

Out of scope: bank connections, accounts, a backend, other currencies, editing income or ledger rows, interest inside projections, chart libraries, and deployment.

## Getting started

A new developer needs Node 22 (20.19 or newer works with Vite 8) and four commands to see the app at http://localhost:5173.

1. `git clone https://github.com/HellRtd/fluff-fund.git`
2. `cd fluff-fund`
3. `npm install` (also applies the files in `patches/` through patch-package)
4. `npm run dev`

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite development server on port 5173 |
| `npm test` | Vitest unit tests, 28 files, 158 tests |
| `npm run build` | `tsc --noEmit`, then `vite build` into `dist/` |
| `npm run preview` | Serves `dist/` on http://localhost:4173 |
| `npm run check:browser -- <outDir>` | `scripts/shoot.mjs`: browser checks against the preview server (Playwright 1.63.0) |
| `npm run check:contrast` | Contrast table for every colour pair in `src/index.css` |
| `npm run check:design` | Tokens, type scale, radii and icon strokes against the design system |
| `npm run check:budget` | First-load JavaScript under 250 kB gzip and no file over 500 kB; run after the build |

`shoot.mjs` takes about 15 minutes for a full run. `SHOOT_QUICK=1` runs the 3 minute group CI uses. `SHOOT_FINAL=1`, `SHOOT_T11=1` or `SHOOT_T12=1` run one older group.

The build splits react, motion, gsap and scroll into their own files, so an app release leaves those cached. First load is 236.8 kB gzip, and the build prints no warning.

## Architecture

Fluff Fund is a React 19 single-page app built with Vite 8 and TypeScript 7, styled with Tailwind 4. Data moves one way: a component calls a store action, the store settles the new state through the finance engine, and components re-read the model.

![Every change runs component, store, finance engine, then back to the page](architecture.svg)

The finance engine never imports React, so every money rule is testable in Node. The motion layer animates wrapper elements and never touches money state.

| Folder | Role |
| --- | --- |
| `src/components/` | UI, one folder per page area: header, hero, overview, goals, drawer, cashflow, vaults, ui, effects |
| `src/state/` | zustand store, actions, toasts, announcements; `clock.ts` (the one clock, `useToday()`, the shared 1 s tick); `model.ts` (one model per data and local day, read by `useModel()`) |
| `src/lib/` | Pure money, date, projection, routing, tradeoff, pacing, rules, validation, storage and backup functions, and `transitions.ts` (the store's deciding actions), with tests beside them |
| `src/motion/` | GSAP setup, intro, opening timeline, scroll moments, Locomotive provider, Framer springs |
| `src/hooks/` | `useActiveSection`, `useFocusTrap`, `useTheme` |
| `src/index.css` | Theme tokens, Tailwind import, keyframes |
| `scripts/` | `shoot.mjs` browser checks, `contrast.mjs` contrast table, `check-design.mjs` design check, `bundle-budget.mjs` first-load budget |
| `.github/workflows/ci.yml` | CI on every push and pull request to `main` |

Runtime libraries: react, react-dom, zustand, framer-motion, gsap with @gsap/react, locomotive-scroll, lucide-react at stroke 1.5, and Fontsource fonts. There is no backend, router or chart library.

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

State lives in one localStorage key, `fluff-fund/state@1`, as `AppState` version 2. The theme choice is stored apart under `fluff-fund/theme`, so Reset demo data leaves it alone.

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

Saving and loading run through `src/lib/storage.ts`.

1. The store saves 250 ms after the last change, and again on `pagehide` when a save is pending.
2. `loadState` parses the key and validates every field of version 2.
3. A valid version 1 state migrates: the discretionary budget copies the impulse average, `autoSweep` is false, and the 2 seed rules are added.
4. Anything invalid or unreadable falls back to a fresh seed. A full or blocked store is ignored, and the session keeps working unsaved.
5. "Download backup" in the footer saves the state as `fluff-fund-backup-YYYY-MM-DD.json` and asks for persistent storage. "Restore backup" reads a file through `parseBackup` in `src/lib/backup.ts`, which runs the same `migrateState` checks, and shows a toast with Undo. A file over 1 MB or of the wrong shape changes nothing.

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
| Purchase targets | `goals/GoalGrid`, `GoalCard`, `GoalMenu`, `QuickFundButton`, `SegmentedProgress` | Up to 8 goals. Star sets the primary. Quick-fund deposits Rs 10,000 or Rs 50,000 with Undo. Menu holds Delete with a confirm. A funded card shows Mark purchased |
| Allocator drawer | `drawer/AllocatorDrawer`, `AllocateTab`, `AllocationSlider`, `NewGoalForm`, `TradeoffGroup` | Modal drawer with New goal and Allocate tabs. A slider at its limit offers to pull Rs 25,000 from another goal |
| Routing canvas (Cashflow) | `cashflow/RoutingCanvas`, `SplitPill` | Income flows through three splits to each goal. Dragging a split pill moves the discretionary budget and updates every ETA live |
| Leak analyzer (Cashflow) | `cashflow/LeakAnalyzer`, `SkipButton` | Ledger with filters. Redirect a subscription or a one-off buy to the primary goal and see the days saved |
| Savings rules (Cashflow) | `cashflow/RulesPanel`, `RuleForm` | Skip and round-up rules, Trigger rule now, add or delete a rule, at most 8 rules |
| Surplus split (Cashflow) | `cashflow/SurplusSplit` | Bar showing how each month's surplus divides across goals |
| Vaults | `vaults/VaultWall`, `VaultBox`, `InterestTicker`, `SlideToRelease` | Four vaults with live interest. A sealed vault needs a full slide, or a tap or Enter then a confirm, to break its seal |
| Shared UI | `ui/Announcer`, `Toasts`, `SkipLink`, `Card`, `SectionHeader`, `effects/NoiseOverlay` | Screen reader announcements, Undo toasts, film grain, pointer spotlight on card borders |

Every money change goes through `src/state/store.ts`, a zustand store. Each action that decides something calls a pure function in `src/lib/transitions.ts`, then commits the result. Actions that move money (quick-fund, redirect, skip rule, round-up sweep) add a toast with Undo. Any later change removes Undo from older toasts, so Undo never reverses a newer change.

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

The target is WCAG 2.2 AA in both themes. axe-core reports 0 violations for the `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` and `wcag22aa` rule sets, with the drawer closed and open. All 28 colour pairs in `scripts/contrast.mjs` pass.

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

Seven gates passed at `b152c45`, the last code commit: 158 of 158 unit tests in UTC and in Asia/Colombo, the production build with no warning, `check:budget` at 236.8 kB gzip, `check:contrast`, `check:design`, and the full browser script (all checks passed). CI runs all of them on GitHub, with the browser script's quick group in place of the full run. Run `npm test` and `npm run build` before every commit.

| Test file | Tests | Covers |
| --- | --- | --- |
| `src/state/store.test.ts` | 20 | Store actions, Undo scope, reset, rule triggers, backup restore, one model run per action |
| `src/lib/finance.test.ts` | 12 | Surplus, rates, ETAs, quick-fund draws, funded rules, total interest |
| `src/lib/transitions.test.ts` | 11 | Primary goal, delete, purchase, redirect trim, goal and rule limits, allocation moves |
| `scripts/check-design.test.mjs` | 8 | Design check: tokens, type scale, radii, alpha, raw colours, icon stroke |
| `src/components/vaults/SlideToRelease.test.tsx` | 8 | Slide threshold, spring back, tap and keyboard confirm, a tap after a short touch slide |
| `src/lib/rules.test.ts` | 7 | Rule matching, round-ups, pending amounts |
| `src/lib/storage.test.ts` | 7 | Load, save, version 1 migration, corrupt data |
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
| `src/Root.test.tsx` | 1 | A throw in App itself shows the root fallback |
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
- No network request after load, and a backup download, rejected file and restore.
- Feature checks for each task: routing canvas, tradeoff, pacing, rules, Undo, focus after removal, slide to release.

Three component test files run in happy-dom. The browser script covers the other components.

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

The full ruling list, with costs if wrong, is in the build ledger. That ledger stays local and is not in the repo.

## Known issues and next steps

No known defects are open at `afcdd5c`. One architecture deviation and five other items remain for the next owner. The bundle warning, the missing CI and the missing backup are fixed.

| Item | Detail | Suggested action |
| --- | --- | --- |
| VoiceOver walk | The screen reader pass on macOS and iOS could not run in the Linux build container | Walk the README keyboard map with VoiceOver in Safari |
| Figures computed in components (architecture deviation 10) | PacingCard, GoalCard and LeakAnalyzer compute shown amounts, and 5 components clamp the leftover with `Math.max(0, …)` | Move each into `src/lib` with a test |
| Restyle not in the code | The design-system and canvas artifacts show a 16 Dec restyle (Fraunces and Manrope, accent fill `#fb502a`) that `src/index.css` does not hold | Port it, or mark the artifacts as a proposal |
| Stale branch | `wip/task-3` remains on GitHub; deleting it from the build session was refused | Delete it on GitHub |
| Empty rollover with seed data | The seed overspends by Rs 30,805 on 10 Dec, so the dashed rollover segment shows nothing | Expected; spending under pace shows it |
| No deployment | The app runs only from a local build | Host `dist/` on GitHub Pages, Vercel or Netlify |

Income, fixed costs and the ledger are seed data with no editing UI. Real use would need forms for them, which the original spec ruled out of scope.

## Where to find things

Every design decision traces back to two specs and one plan in `docs/`.

| Path | Contents |
| --- | --- |
| `README.md` | Features, commands, data notes, full keyboard map |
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
