# Architecture Conformance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring Fluff Fund into line with every principle in `docs/architecture.md`, closing the recorded deviations.

**Architecture:** First amend the architecture with the conformance re-check. Then fix the deviations in the doc's order: error boundaries, one clock and one model, CI, the bundle budget, pure transitions, one live figure, and backup and restore. Each fix keeps behaviour the same unless its task says otherwise. The store's 16 tests are the guard for that.

**Tech Stack:** React 19, Vite 8 (Rolldown), TypeScript 7, zustand 5, Vitest 5, happy-dom for component tests (new dev dependency), Playwright 1.63.0 for `scripts/shoot.mjs`, GitHub Actions.

**Spec:** `docs/architecture.md` (proposed 2026-12-16, commit `e05a40c`). Context: `docs/handover/README.md`.

## Conformance re-check (2026-12-16, at `e05a40c`)

The re-check confirmed deviations 1 and 3 to 9 as recorded. Two rules need correcting before code follows them:

- **P2 is wider than recorded.** 16 of 18 data actions build state inside `store.ts`, and only `quickFund` and `triggerRule` follow plan, apply, commit. Moving one-field toggles into `src/lib` adds code and no safety. Task 1 narrows P2 to actions that decide something, and 8 actions remain to move.
- **P9's rule cannot be met by `lazy()`.** Measured by package, the libraries alone come to 567 kB minified. react-dom is 210 kB, framer-motion 173 kB, gsap with @gsap/react 139 kB, and locomotive-scroll with lenis 38 kB. App code is 148 kB, and the drawer is about 15% of that. First-load JavaScript is 239 kB gzip. Task 1 restates P9 as a gzip budget with libraries in their own cached chunks.

## Global Constraints

- The rules are `docs/architecture.md` P1 to P11 as amended in Task 1.
- Money stays integer cents and shows through `formatMoney` ("Rs 238,821", negatives with U+2212).
- WCAG 2.2 AA in both themes. Targets are 44 px. Outcomes are announced through the store's `announce()`. Copy is in sentence case.
- No new runtime dependency. The allowed dev dependencies are `happy-dom` (Task 2) and `playwright` at exactly `1.63.0` (Task 4), which matches the container's browser.
- The app makes no network request after load (P10).
- The storage key `fluff-fund/state@1` and `AppState.version` 2 stay unchanged.
- Before each commit, `npm test` and `npm run build` pass. From Task 4 on, `SHOOT_QUICK=1 node scripts/shoot.mjs <dir>` also passes against `npm run preview`.
- The 16 tests in `src/state/store.test.ts` pass unchanged, unless a task adds tests.
- Git: work on `main`, use conventional commit messages, and push after each commit. Every commit message ends with:
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_0175AermA1z7uXPHBx6krPfh
  ```
- Copy, comments and docs use short sentences, plain words and no dashes.

## Review Focus

1. **A tab open across local midnight, or a laptop woken on a new day.** Every date figure (pacing day, ETA dates, round-ups pending this month) moves to the new day without a reload. Task 3 test: `subscribeDay fires on visibilitychange after the day changed`.
2. **A restore file of the wrong shape, from a newer version, or over 1 MB.** It is rejected with a message, and the current data stays untouched. Task 8 tests.
3. **A section that throws after a store change.** The rest of the page keeps working, Undo included. Task 2 test: `keeps a sibling section interactive`.
4. **Live figures while paused, with the tab hidden and then shown.** They stay stopped until unpaused. Task 7 test: `stays stopped across visibility changes while paused`.
5. **Tests run in Asia/Colombo.** They give the same results as in UTC. Task 3 step 6, and the CI step in Task 4.

---

### Task 1: Amend the architecture with the re-check

**Files:**
- Modify: `docs/architecture.md`

**Interfaces:**
- Produces: the amended P2, P3 and P9 rules that Tasks 3, 5 and 6 implement.

- [ ] **Step 1: Narrow P2.** Replace P2's rule with: "Every action whose change depends on a rule calls a pure transition in `src/lib/transitions.ts`, `src/lib/finance.ts` or `src/lib/rules.ts`. A rule here means an eligibility check, a money move, a change to more than one collection, or a generated id. Setting one field to a value the caller gives may stay in the store: the auto-sweep switch, a vault's seal, a rule's switch, or an allocation already clamped by `clampAllocation`." Replace deviation 2 with: "8 actions decide inside `store.ts`: `setPrimary`, `deleteGoal`, `markPurchased`, `toggleRedirect`, `addGoal`, `assignUnassigned`, `rebalance` and `addRule`."
- [ ] **Step 2: Allow what-if models in P3.** Replace P3's first check sentence with: "One action triggers at most one `computeModel` run on the live data. What-if variants compute their own: the leak analyzer without redirects, and the routing canvas during a drag."
- [ ] **Step 3: Restate P9.** The rule becomes: "First-load JavaScript stays under 250 kB gzip. It was measured at 239 kB at `e05a40c`: react-dom 65.6, framer-motion 60.2, gsap with @gsap/react 56.0, app code 42.4, locomotive-scroll with lenis 10.4, and the rest 4.5. Libraries ship in their own chunks (react, motion, gsap, scroll), so a change to app code leaves them cached. Every chunk stays under Vite's 500 kB warning. `scripts/bundle-budget.mjs` checks both limits. When a feature would cross the budget, `lazy()` is the tool, with the placeholder rule as written." Keep the placeholder sentences. Change "Why" to say that one 717 kB chunk makes every visitor download the libraries again after any app change. Change the Check to "`npm run check:budget` passes."
- [ ] **Step 4: Add a rejected alternative.** Add this row: "Framer Motion's `LazyMotion` with `m` components | Converting every `motion.*` element touches most components, and the budget holds without it | First-load JavaScript nears 250 kB gzip".
- [ ] **Step 5: Update conformance.** Change deviation 8 to: "One 717 kB chunk holds the libraries and the app, so any app change makes visitors download all of it again. The build warns." Add a line under the table: "Re-checked on 2026-12-16; see `docs/superpowers/plans/2026-12-16-architecture-conformance.md`."
- [ ] **Step 6: Verify and commit.** `LC_ALL=C.UTF-8 grep -nP "[\x{2013}\x{2014}]" docs/architecture.md` prints nothing.

```bash
git add -- docs/architecture.md && git commit -m "docs: amend architecture after conformance re-check" -- docs/architecture.md && git push
```

### Task 2: Error boundaries (P8, deviation 7)

**Files:**
- Create: `src/components/ui/SectionBoundary.tsx`, `src/components/ui/RootBoundary.tsx`
- Test: `src/components/ui/boundaries.test.tsx`
- Modify: `src/App.tsx`, `package.json`

**Interfaces:**
- Consumes: `appStore.getState().resetDemo()` from `src/state/store.ts`.
- Produces:
  - `SectionBoundary(props: { name: string; children: ReactNode })`, a class component. Its fallback is a card with `role="alert"`, the text "This section could not be drawn.", and a "Reload" button that calls `window.location.reload()`. `componentDidCatch` calls `console.error(\`Fluff Fund: ${name} could not be drawn.\`, error, info.componentStack)`.
  - `RootBoundary(props: { children: ReactNode })`. Its fallback is a full page: an h1 "Fluff Fund could not be drawn.", the line "Your data is still saved in this browser.", and two buttons, "Reload" and "Reset demo data". Reset works like the footer: the first press arms it and changes the label to "Press again to reset"; blur or Esc disarms it. The second press calls `resetDemo()` and clears the failure.

- [ ] **Step 1: Add happy-dom.** Run `npm i -D happy-dom`. Component tests start with `// @vitest-environment happy-dom` and set `globalThis.IS_REACT_ACT_ENVIRONMENT = true`. They render with `createRoot` and `act` from `react`.
- [ ] **Step 2: Write the failing tests** in `src/components/ui/boundaries.test.tsx`.

```tsx
const Boom = () => { throw new Error('boom'); };

test('shows the fallback for the failing section only', async () => {
  // render <SectionBoundary name="Purchase targets"><Boom /></SectionBoundary>
  // beside <SectionBoundary name="Vaults"><button>Still here</button></SectionBoundary>
  expect(container.querySelectorAll('[role="alert"]')).toHaveLength(1);
  expect(container.textContent).toContain('This section could not be drawn.');
});

test('keeps a sibling section interactive', async () => {
  // the "Still here" button has onClick={spy}; click it inside act()
  expect(spy).toHaveBeenCalledTimes(1);
});

test('logs the section name', async () => {
  // vi.spyOn(console, 'error')
  expect(errorSpy).toHaveBeenCalledWith('Fluff Fund: Purchase targets could not be drawn.', expect.any(Error), expect.any(String));
});

test('root fallback resets demo data on the second press', async () => {
  // vi.spyOn(appStore.getState(), 'resetDemo'); render <RootBoundary><Boom /></RootBoundary>
  // first click on "Reset demo data": label becomes "Press again to reset", spy not called
  // second click: spy called once
});
```

- [ ] **Step 3: Run the tests.** `npx vitest run src/components/ui/boundaries.test.tsx` fails because the modules are missing.
- [ ] **Step 4: Implement both boundaries.** The fallback card matches the section cards: radius 24 px, `bg-surface`, the hairline border, a min height of 160 px and a 44 px Reload button.
- [ ] **Step 5: Wrap the app.** In `src/App.tsx`, `RootBoundary` goes directly inside `MotionConfig`, around everything else. Each `SectionBoundary` sits inside its `<section>`, after `SectionHeader`, so the frame stays visible. The names are "Header" (`<Header />`), "Overview" (`<HeroCard>` and its children), "Purchase targets", "Cashflow", "Vaults", "Allocator drawer" and "Notifications" (`<Toasts />`).
- [ ] **Step 6: Verify.** `npm test` passes (91 tests) and `npm run build` passes.
- [ ] **Step 7: Commit.** Message: "fix: contain render errors to their section with a designed fallback".

### Task 3: One clock and one model (P3, deviations 3 and 4)

**Files:**
- Create: `src/state/clock.ts`, `src/state/model.ts`
- Test: `src/state/clock.test.ts`, `src/state/model.test.ts`
- Modify: `src/state/store.ts`, `src/components/overview/PacingCard.tsx`, `src/components/drawer/TradeoffGroup.tsx`, `src/components/goals/QuickFundButton.tsx`, `src/components/hero/VelocityChart.tsx`, `src/components/hero/HeroCard.tsx`, `src/components/header/UnassignedPill.tsx`, `src/components/cashflow/RoutingCanvas.tsx`, `src/components/cashflow/LeakAnalyzer.tsx`, `src/components/vaults/InterestTicker.tsx`

**Interfaces:**
- Produces, in `src/state/clock.ts`:
  - `now(): Date` returns the test override if one is set, else `new Date()`.
  - `setNowForTests(at: Date | null): void`.
  - `localDayKey(at: Date): string` gives `YYYY-MM-DD` from local fields.
  - `today(): Date` returns the same `Date` object for every call within one local day. When `localDayKey(now())` changes, it caches a new `now()`.
  - `subscribeDay(onChange: () => void): () => void` arms a timeout at the next local midnight plus 1000 ms, and re-arms it after it fires. Where `document` exists, it also listens for `visibilitychange` and window `focus`. It calls `onChange` only when the day key differs from the one at its last call.
  - `useToday(): Date` is `useSyncExternalStore(subscribeDay, today)`.
  - `subscribeTick(onTick: (at: Date) => void): () => void` runs one shared 1000 ms interval while there is at least one subscriber and `document.visibilityState !== 'hidden'`. It clears the interval when the tab is hidden. When the tab is shown again it restarts the interval and calls each subscriber at once.
- Produces, in `src/state/model.ts`:
  - `modelFor(data: AppState, day: Date): Model` is memoized in a `WeakMap<AppState, { key: string; model: Model }>`, keyed by `localDayKey(day)`.
- Changes:
  - `useModel(): Model` in `store.ts` becomes `modelFor(useApp((s) => s.data), useToday())`. Its signature stays the same.

- [ ] **Step 1: Write the failing tests.** In `src/state/clock.test.ts` (node environment, fake timers):

```ts
test('localDayKey uses local fields', () => {
  expect(localDayKey(new Date(2026, 11, 10, 23, 59))).toBe('2026-12-10');
});

test('today stays one object within a day and changes after midnight', () => {
  setNowForTests(new Date(2026, 11, 10, 9));
  const a = today();
  setNowForTests(new Date(2026, 11, 10, 23, 59));
  expect(today()).toBe(a);
  setNowForTests(new Date(2026, 11, 11, 0, 0, 1));
  expect(today()).not.toBe(a);
  expect(localDayKey(today())).toBe('2026-12-11');
});

test('subscribeDay fires once just after local midnight', () => {
  vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 10, 23, 59, 0)); setNowForTests(null);
  const cb = vi.fn(); const off = subscribeDay(cb);
  vi.advanceTimersByTime(60_999); expect(cb).not.toHaveBeenCalled();
  vi.advanceTimersByTime(2); expect(cb).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(5_000); expect(cb).toHaveBeenCalledTimes(1);
  off();
});

test('subscribeTick shares one interval and stops when the last subscriber leaves', () => {
  vi.useFakeTimers();
  const a = vi.fn(); const b = vi.fn();
  const offA = subscribeTick(a); const offB = subscribeTick(b);
  expect(vi.getTimerCount()).toBe(1);
  vi.advanceTimersByTime(3_000);
  expect(a).toHaveBeenCalledTimes(3); expect(b).toHaveBeenCalledTimes(3);
  offA(); offB();
  expect(vi.getTimerCount()).toBe(0);
});
```

Add one test in a second file, `src/state/clock.dom.test.ts`, under `// @vitest-environment happy-dom`:

```ts
test('subscribeDay fires on visibilitychange after the day changed', () => {
  setNowForTests(new Date(2026, 11, 10, 22));
  const cb = vi.fn(); const off = subscribeDay(cb);
  setNowForTests(new Date(2026, 11, 11, 7)); // the laptop slept through midnight
  document.dispatchEvent(new Event('visibilitychange'));
  expect(cb).toHaveBeenCalledTimes(1);
  off();
});
```

In `src/state/model.test.ts`, use the seed from `createSeedState(new Date(2026, 11, 10, 12))`:

```ts
test('modelFor returns the cached model for the same data and day', () => {
  expect(modelFor(seed, new Date(2026, 11, 10, 9))).toBe(modelFor(seed, new Date(2026, 11, 10, 18)));
});
test('modelFor recomputes on a new day and for new data', () => {
  const a = modelFor(seed, new Date(2026, 11, 10, 9));
  expect(modelFor(seed, new Date(2026, 11, 11, 9))).not.toBe(a);
  expect(modelFor({ ...seed }, new Date(2026, 11, 11, 9))).not.toBe(a);
});
```

- [ ] **Step 2: Run the tests.** `npx vitest run src/state/clock src/state/model` fails because the modules are missing.
- [ ] **Step 3: Implement `clock.ts` and `model.ts`.** Point `useModel` at `modelFor`.
- [ ] **Step 4: Route every clock read through the clock.**
  - Render-time dates use `useToday()`. That covers PacingCard, TradeoffGroup, VelocityChart, UnassignedPill, RoutingCanvas and LeakAnalyzer. In LeakAnalyzer, `useToday()` replaces `useMemo(() => new Date(), [])`.
  - Event-time and tick-time reads use `now()`. That covers QuickFundButton, the HeroCard ticker, InterestTicker, `useInterestReading`, and the store's actions, seed and initial load.
  - A component's `computeModel` call on the live data becomes `modelFor(data, today())`, in QuickFundButton, RoutingCanvas's `primaryOf`, and LeakAnalyzer's `cur`. The what-if call with `redirectedIds: []` stays `computeModel`.
- [ ] **Step 5: Verify the clock reads.** `grep -rn "new Date()\|Date.now()" src --include=*.ts --include=*.tsx | grep -v "\.test\."` prints only lines in `src/state/clock.ts`.
- [ ] **Step 6: Run the tests in both time zones.** `npm test` passes, and so does `TZ=Asia/Colombo npm test`. Then `npm run build` passes.
- [ ] **Step 7: Commit.** Message: "fix: read time from one clock and derive the model once per change".

### Task 4: CI and a quick browser group (P11 deviation 9, P10 check)

**Files:**
- Create: `.github/workflows/ci.yml`
- Modify: `scripts/shoot.mjs`, `package.json`, `README.md`

**Interfaces:**
- Produces:
  - `SHOOT_QUICK=1` runs, for each theme: `openPage` at 1440 with axe and the first-Tab check, axe at 390, `checkReflow` at 320, `keyboardPass`, and the new `networkSilencePass`.
  - npm scripts `check:contrast` (`node scripts/contrast.mjs`) and `check:browser` (`node scripts/shoot.mjs`). CI also runs `check:design`, added on 2026-12-16 with `docs/design-system/`.

- [ ] **Step 1: Add Playwright.** Run `npm i -D playwright@1.63.0`, with the exact version and no `^`. Do not run `playwright install` in the container.
- [ ] **Step 2: Write `networkSilencePass(browser, theme)`.** It opens the page at 1440 and waits for the existing settle. Then it records `page.on('request')` URLs, skipping `data:` and `blob:`. It quick-funds once, opens and closes the drawer, scrolls to the footer and waits 1500 ms. It calls `fail(\`${theme}: ${n} request(s) after load: ${urls}\`)` when any URL was recorded.
- [ ] **Step 3: Add the `SHOOT_QUICK` branch.** It runs the groups listed in Interfaces, before the existing branches, and skips them.
- [ ] **Step 4: Verify locally.** Start `npm run build && npm run preview -- --port 4173 --strictPort` in the background. Then `SHOOT_QUICK=1 node scripts/shoot.mjs /tmp/claude-0/s/724865189507/scratchpad/quick` ends with "all checks passed". Stop the preview server.
- [ ] **Step 5: Write the workflow.**

```yaml
name: ci
on:
  push: { branches: [main] }
  pull_request: { branches: [main] }
jobs:
  gates:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - run: npm test
      - run: TZ=Asia/Colombo npm test
      - run: npm run build
      - run: npm run check:contrast
      - run: npm run check:design
      - run: npx playwright install --with-deps chromium
      - run: |
          npm run preview -- --port 4173 --strictPort &
          for i in $(seq 1 30); do curl -sf http://localhost:4173 >/dev/null && break; sleep 1; done
          SHOOT_QUICK=1 node scripts/shoot.mjs shots
      - if: failure()
        uses: actions/upload-artifact@v4
        with: { name: shots, path: shots }
```

- [ ] **Step 6: Update the README.** List the new scripts and say that CI runs these gates on every push.
- [ ] **Step 7: Commit and push.** Message: "ci: run tests, build, contrast and quick browser checks on every push". GitHub may refuse the push because the token cannot write workflows. If it does: move the file to `docs/ci/ci.yml`, amend the commit, push, and report that the owner moves the file into `.github/workflows/` on GitHub.

### Task 5: Bundle budget (P9, deviation 8)

**Files:**
- Create: `scripts/bundle-budget.mjs`
- Test: `scripts/bundle-budget.test.mjs`
- Modify: `vite.config.ts`, `package.json`, `.github/workflows/ci.yml` (or `docs/ci/ci.yml`)

**Interfaces:**
- Produces, exported from `scripts/bundle-budget.mjs`:
  - `firstLoadFiles(html: string): string[]` returns the `src` of module scripts and the `href` of `modulepreload` links, in document order.
  - `checkBudget(files: { name: string; bytes: number; gzipBytes: number }[], limits = { gzipTotal: 250_000, chunk: 500_000 }): string[]` returns one failure message per broken limit, or an empty array.
- Running the file reads `dist/index.html` and the listed files, gzips each with `zlib.gzipSync`, and prints each file and the total. It exits 1 on any failure.

- [ ] **Step 1: Write the failing tests.**

```js
test('firstLoadFiles lists module scripts and preloads', () => {
  const html = '<script type="module" crossorigin src="/assets/index-a.js"></script><link rel="modulepreload" crossorigin href="/assets/react-b.js">';
  expect(firstLoadFiles(html)).toEqual(['/assets/index-a.js', '/assets/react-b.js']);
});
test('checkBudget flags a gzip total over 250 kB', () => {
  expect(checkBudget([{ name: 'a.js', bytes: 400_000, gzipBytes: 250_001 }])).toEqual(['First-load JavaScript is 250.0 kB gzip, over the 250 kB budget.']);
});
test('checkBudget flags a chunk over 500 kB', () => {
  expect(checkBudget([{ name: 'a.js', bytes: 500_001, gzipBytes: 1 }])).toEqual(['a.js is 500.0 kB, over the 500 kB chunk limit.']);
});
test('checkBudget passes within both limits', () => {
  expect(checkBudget([{ name: 'a.js', bytes: 1, gzipBytes: 1 }])).toEqual([]);
});
```

- [ ] **Step 2: Run the tests.** `npx vitest run scripts/bundle-budget.test.mjs` fails.
- [ ] **Step 3: Implement the script.** Add the npm script `check:budget`: `node scripts/bundle-budget.mjs`.
- [ ] **Step 4: Split the libraries.** In `vite.config.ts`, `build.rollupOptions.output.manualChunks(id)` returns:
  - `'react'` for `/node_modules/(react|react-dom|scheduler)/`;
  - `'motion'` for `framer-motion`, `motion-dom` and `motion-utils`;
  - `'gsap'` for `gsap` and `@gsap/`;
  - `'scroll'` for `locomotive-scroll` and `lenis`;
  - `undefined` for anything else.
- [ ] **Step 5: Verify.** `npm run build` prints no chunk-size warning. `npm run check:budget` prints a total near 239 kB gzip and exits 0. `SHOOT_QUICK=1` passes against the preview.
- [ ] **Step 6: Run the budget in CI.** Add `- run: npm run check:budget` after the build step in the workflow.
- [ ] **Step 7: Commit.** Message: "perf: ship libraries in cached chunks and check the first-load budget".

### Task 6: Pure transitions (P2, deviation 2)

**Files:**
- Create: `src/lib/transitions.ts`
- Test: `src/lib/transitions.test.ts`
- Modify: `src/state/store.ts`

**Interfaces:**
- Consumes: `planDeposit`, `applyDeposit`, `applyFundedRules`, `clampAllocation`, `surplusCents`, `trimAllocations` and `computeModel` from `finance.ts`; `tradeoffDonors` from `tradeoff.ts`; `validateRule` and `MAX_RULES` from `rules.ts`; `MAX_ACTIVE_GOALS`.
- Produces, in `src/lib/transitions.ts`. Each function is pure and returns `null` when the change is not allowed:
  - `setPrimaryGoal(state: AppState, goalId: string | null): AppState | null`. `null`, or the current primary, clears it. An unknown or funded goal returns `null`.
  - `removeGoal(state: AppState, goalId: string): AppState | null` returns the saved money to the goal's vault and clears the primary if it was this goal.
  - `purchaseGoal(state: AppState, goalId: string): AppState | null` removes the goal and its money, and clears the primary if it was this goal.
  - `toggleRedirectItem(state: AppState, itemId: string): { state: AppState; trimmed: boolean } | null`.
  - `createGoal(state: AppState, input: NewGoalInput, now: Date): { state: AppState; id: string } | null`. `uniqueGoalId` and `slugify` move here from `store.ts`.
  - `assignUnassignedTo(state: AppState, goalId: string, now: Date): { state: AppState; cents: Cents } | null`.
  - `moveAllocation(state: AppState, goalId: string, donorId: string, pullCents: Cents): AppState | null`.
  - `createRule(state: AppState, input: NewRuleInput): { state: AppState; id: string } | null`. `uniqueRuleId` moves here.
- The store's actions keep their names, signatures, toasts and announcements. Each becomes: transition, then `commit`, `commitWithToast` or `commitAndAnnounce`.

- [ ] **Step 1: Write the failing tests** with `seed = createSeedState(new Date(2026, 11, 10, 12))`.

```ts
test('removeGoal returns saved money to the goal vault and clears the primary', () => {
  const next = removeGoal(seed, 'leica')!;
  expect(next.goals.some((g) => g.id === 'leica')).toBe(false);
  expect(next.vaults.find((v) => v.id === 'fixed-deposit')!.freeCashCents).toBe(12_000_000 + 198_500_000);
  expect(next.primaryGoalId).toBeNull();
});
test('purchaseGoal removes the goal and its money', () => {
  const next = purchaseGoal(seed, 'leica')!;
  expect(next.vaults.find((v) => v.id === 'fixed-deposit')!.freeCashCents).toBe(12_000_000);
  expect(next.primaryGoalId).toBeNull();
});
test('setPrimaryGoal refuses a funded goal and clears on null', () => {
  const funded = { ...seed, goals: seed.goals.map((g) => (g.id === 'embody' ? { ...g, savedCents: g.targetCents } : g)) };
  expect(setPrimaryGoal(funded, 'embody')).toBeNull();
  expect(setPrimaryGoal(seed, null)!.primaryGoalId).toBeNull();
});
test('toggleRedirectItem refuses to redirect with no primary', () => {
  expect(toggleRedirectItem({ ...seed, primaryGoalId: null }, 'gym')).toBeNull();
});
test('toggleRedirectItem trims allocations when an un-redirect shrinks the surplus', () => {
  const on = toggleRedirectItem(seed, 'gym')!.state; // surplus becomes Rs 257,321
  const full = { ...on, goals: on.goals.map((g) => (g.id === 'leica' ? { ...g, allocationCents: 8_900_000 } : g)) }; // allocations Rs 257,000
  const off = toggleRedirectItem(full, 'gym')!;
  expect(off.trimmed).toBe(true);
  const total = off.state.goals.reduce((s, g) => s + g.allocationCents, 0);
  expect(total).toBeLessThanOrEqual(23_882_100);
  expect(off.state.goals.every((g) => g.allocationCents % 100_000 === 0)).toBe(true);
});
test('createGoal stops at 8 active goals and suffixes a repeated name', () => {
  // add "Desk" twice: ids "desk" and "desk-2"; then one more goal reaches 8 active; the next returns null
});
test('moveAllocation refuses a pull larger than the donor allocation', () => {
  const donor = tradeoffDonors(seed, 'leica')[0];
  const cap = seed.goals.find((g) => g.id === donor)!.allocationCents;
  expect(moveAllocation(seed, 'leica', donor, cap + 1)).toBeNull();
  expect(moveAllocation(seed, 'leica', donor, cap)).not.toBeNull();
});
test('createRule refuses a ninth rule', () => {
  // add 6 valid rules to the 2 seed rules; the next createRule returns null
});
```

- [ ] **Step 2: Run the tests.** `npx vitest run src/lib/transitions.test.ts` fails.
- [ ] **Step 3: Implement the transitions.** Move the decision code out of the 8 store actions and keep its behaviour exactly.
- [ ] **Step 4: Verify.** `npm test` passes, with the 16 store tests unchanged. `npm run build` passes.
- [ ] **Step 5: Commit.** Message: "refactor: move store decisions into pure transitions".

### Task 7: One live figure (P6 deviation 6, P1 deviation 1)

**Files:**
- Create: `src/components/ui/LiveFigure.tsx`
- Test: `src/components/ui/LiveFigure.test.tsx`; add one test to `src/lib/finance.test.ts`
- Modify: `src/lib/finance.ts`, `src/components/hero/HeroCard.tsx`, `src/components/vaults/InterestTicker.tsx`

**Interfaces:**
- Consumes: `subscribeTick` and `now` from Task 3.
- Produces:
  - `totalInterestThisMonthCents(vaults: readonly Vault[], totals: Record<string, Cents>, now: Date): number` in `finance.ts`.
  - `LiveFigure(props: { read: (at: Date) => number; decimals: number; sign?: boolean; className?: string; hidden?: boolean })`. It writes `formatMoney(read(at), { decimals, sign })` to its own `<span>` on mount and on each tick. It subscribes only while `ui.livePaused` is false, and keeps `read` in a ref so a new function does not resubscribe. `hidden` sets `aria-hidden="true"`.
- The hero's inner `InterestTicker` is removed and replaced by `LiveFigure` with `totalInterestThisMonthCents`. The vault `InterestTicker` becomes a `LiveFigure`. `useInterestReading` stays.

- [ ] **Step 1: Write the failing tests.**

```ts
// finance.test.ts
test('totalInterestThisMonthCents sums each vault', () => {
  const at = new Date(2026, 11, 10, 12);
  const totals = computeModel(seed, at).vaultTotals;
  const sum = seed.vaults.reduce((s, v) => s + interestThisMonthCents(totals[v.id], v.apyBps, at), 0);
  expect(totalInterestThisMonthCents(seed.vaults, totals, at)).toBe(sum);
});
```

```tsx
// LiveFigure.test.tsx, happy-dom, fake timers
test('writes once a second and stops while paused', () => {
  // render <LiveFigure read={read} decimals={6} />; read = vi.fn(() => 100)
  // advance 3000: read called 4 times (mount and 3 ticks)
  // act(() => appStore.getState().setLivePaused(true)); advance 3000: still 4; vi.getTimerCount() === 0
});
test('two figures share one interval', () => {
  // render two LiveFigures; expect(vi.getTimerCount()).toBe(1)
});
test('stays stopped across visibility changes while paused', () => {
  // paused; set document.visibilityState to 'hidden' then 'visible', dispatching visibilitychange each time
  // advance 3000: read not called after mount; timer count 0
});
```

- [ ] **Step 2: Run the tests.** They fail.
- [ ] **Step 3: Implement and replace both tickers.** Check that the hero ticker's text and classes, and the vault ticker's `aria-hidden`, are unchanged on screen.
- [ ] **Step 4: Verify.** `npm test` and `npm run build` pass. `SHOOT_QUICK=1` passes. In the browser: pause live figures, record 3 seconds in the Performance panel, and no timer fires.
- [ ] **Step 5: Commit.** Message: "fix: one shared tick for live figures that stops when paused or hidden".

### Task 8: Backup and restore (P4, deviation 5)

**Files:**
- Create: `src/lib/backup.ts`, `src/components/BackupControls.tsx`
- Test: `src/lib/backup.test.ts`; add one test to `src/state/store.test.ts`
- Modify: `src/state/store.ts`, `src/components/Footer.tsx`, `scripts/shoot.mjs`, `README.md`

**Interfaces:**
- Consumes: `migrateState` from `storage.ts`, and `localDayKey` and `today` from Task 3.
- Produces:
  - In `src/lib/backup.ts`: `BACKUP_MAX_BYTES = 1_000_000`; `backupFileName(day: Date): string`, which returns `fluff-fund-backup-YYYY-MM-DD.json`; `serializeBackup(state: AppState): string`, which is `JSON.stringify(state, null, 2)`; and `parseBackup(text: string): AppState | null`.
  - `restoreBackup(state: AppState): void` in the store. It runs `commitWithToast(state, 'Backup restored.', before)`, so Undo brings the old data back.
  - `BackupControls()`, shown in the footer before `ThemeToggle`:
    - "Download backup" saves the file through a Blob URL and a temporary `<a download>`. It calls `navigator.storage?.persist?.()` and ignores the answer and any error. It announces "Backup downloaded."
    - "Restore backup" opens a visually hidden `<input type="file" accept="application/json,.json">`.
    - A file over `BACKUP_MAX_BYTES`, or one that `parseBackup` rejects, shows `<p role="alert">That file is not a Fluff Fund backup. Nothing changed.</p>`. A valid file calls `restoreBackup`.
    - Both buttons are 44 px high and styled like "Reset demo data".

- [ ] **Step 1: Write the failing tests.**

```ts
test('a backup round-trips', () => { expect(parseBackup(serializeBackup(seed))).toEqual(seed); });
test('a version 1 backup migrates', () => { /* the v1 fixture from storage.test.ts */ expect(parseBackup(v1Text)!.version).toBe(2); });
test('a newer version is rejected', () => { expect(parseBackup(JSON.stringify({ ...seed, version: 3 }))).toBeNull(); });
test('valid JSON of the wrong shape is rejected', () => {
  expect(parseBackup('{"goals": 5}')).toBeNull();
  expect(parseBackup('[]')).toBeNull();
  expect(parseBackup('not json')).toBeNull();
});
test('text over 1 MB is rejected', () => { expect(parseBackup('x'.repeat(1_000_001))).toBeNull(); });
test('the file name carries the local date', () => {
  expect(backupFileName(new Date(2026, 11, 16, 9))).toBe('fluff-fund-backup-2026-12-16.json');
});
// store.test.ts
test('restoreBackup replaces the data and Undo brings it back', () => {
  // quickFund first so the data differs; restoreBackup(seed); data equals settle(seed); undo the toast; data equals the pre-restore data
});
```

- [ ] **Step 2: Run the tests.** They fail.
- [ ] **Step 3: Implement `backup.ts`, the store action and `BackupControls`.**
- [ ] **Step 4: Add the browser check.** Add `backupPass(browser, theme)` to the quick group. A download's `suggestedFilename()` matches `/^fluff-fund-backup-\d{4}-\d{2}-\d{2}\.json$/`. Setting an invalid file shows the alert. Setting the downloaded file shows the toast "Backup restored.".
- [ ] **Step 5: Update the README.** Add keyboard map rows for "Reset demo data", "Download backup" and "Restore backup", and a "Back up your data" note under "Your data".
- [ ] **Step 6: Verify.** `npm test`, `npm run build` and `SHOOT_QUICK=1` pass. axe still reports 0 violations.
- [ ] **Step 7: Commit.** Message: "feat: back up and restore data as a JSON file".

### Task 9: Close the conformance record

**Files:**
- Modify: `docs/architecture.md`, `docs/handover/README.md`

- [ ] **Step 1: Run the full gates.** `npm test`, `TZ=Asia/Colombo npm test`, `npm run build`, `npm run check:budget`, `npm run check:contrast` and the full `node scripts/shoot.mjs <dir>` run against the preview, which takes over 10 minutes. Each must pass. Record the test count and the gzip total.
- [ ] **Step 2: Update conformance.** Add "Conformance on <date>" with every principle ✓ except P7, whose VoiceOver walk stays with the owner. P11 is ✓ only if the workflow runs on GitHub. Mark each deviation closed with its commit.
- [ ] **Step 3: Update the handover.** Revise the testing table and the known issues (bundle, CI, backup), and give the new test count.
- [ ] **Step 4: Commit.** Message: "docs: record architecture conformance after the fixes".

Left to the owner: the VoiceOver walk (P7), and the decision to mark `docs/architecture.md` as binding.
