# Fluff Fund Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build Fluff Fund, a single-page, client-only personal-finance showcase for saving toward purchases, in Sri Lankan rupees, at Awwwards Site-of-the-Day craft.

**Architecture:**
- All money math lives in pure TypeScript modules under `src/lib/`. They work in integer cents (LKR minor units) and are unit-tested with Vitest.
- A single Zustand store holds the persisted `AppState` plus UI state, and exposes a memoised `useModel()` that every component reads. That keeps numbers identical everywhere.
- Components are React + Tailwind v4 + Framer Motion. Charts are hand-built SVG.

**Tech Stack:**
- React 19, Vite 8, TypeScript (strict), Tailwind CSS 4 (`@tailwindcss/vite`).
- framer-motion 15, zustand 5, lucide-react, Vitest 5.
- Fontsource: `@fontsource/instrument-serif`, `@fontsource-variable/inter`, `@fontsource-variable/jetbrains-mono`.

**Spec:** `docs/superpowers/specs/2026-12-10-fluff-fund-design.md`. Read §3 (formatting, labels and copy rules) and §4 (the money model) before any task.

**Visual reference:** `docs/design/canvas-main.dc.html`, the approved design comp in a canvas format. Port its *look*: spacing, type sizes, copy, card anatomy. Do not port its code. Open it in a text editor; it is not runnable here.

## Global Constraints

**Repo and git**
- Repo root: `/home/user/fluff-fund`, branch `main`. Work on `main`; the owner asked for commits there.
- After every commit, run `git push origin main`.
- Every commit message ends with these two trailer lines, after a blank line:
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_0175AermA1z7uXPHBx6krPfh
  ```
- Before every commit, `npm run build` and `npm test` both exit 0.

**Code**
- No `// TODO`, no placeholder components, no lorem ipsum. Everything shipped works.
- No chart libraries. Icons are `lucide-react` only, always `strokeWidth={1.5}`, used sparingly.

**Palette (exact)**

| Token | Value | Use |
|---|---|---|
| canvas | `#0A0A0C` | page background |
| surface | `#121215` | cards |
| border | `1px solid rgba(255,255,255,0.08)` | card borders |
| ink | `#F4F4F6` | primary text |
| muted | `#8A8F98` | secondary text |
| gold | `#D4AF37` | primary accent: progress, Primary Focus, seals, CTA, focus rings |
| growth | `#10B981` | growth only: interest, "days sooner", positive deltas |
| glass | `bg-white/5 backdrop-blur-md` | glass surfaces |

**Type**
- Display: Instrument Serif. UI: Inter. Every money figure: JetBrains Mono with `font-variant-numeric: tabular-nums`.
- Hero numbers are serif inside fixed-width odometer slots.

**Money and dates (LKR)**
- Money is integer cents in state and engine (Rs 1 = 100). Format as `Rs` + U+00A0 (no-break space) + `en-US` grouping: `Rs 238,821`.
- Negatives read `−Rs 5,000` (U+2212). Signed amounts read `+Rs 10,000`.
- Dates are day-first: `19 Feb 2027`, `8 Dec`.
- `DAYS_PER_MONTH = 30.436875`.

**Labels and copy** (spec §3)
- Mono is for figures only. Labels are sentence-case Inter, with no tracked all-caps eyebrows except the brand subline `PRIVATE RESERVE // 01`.
- No section numbers. No single-word italic accents in headings.
- No `·` meta strings and no `→` in copy.
- Radius hierarchy: hero 32 px, cards 24 px, vault boxes 20 px, inset plates 12 px, pills full.

**Motion**
- One orchestrated page load: easing `[0.16, 1, 0.3, 1]`, `staggerChildren: 0.06`. No per-section scroll reveals.
- `MotionConfig reducedMotion="user"` at the root.

**Accessibility and layout**
- Touch targets are ≥ 44 px.
- Every control is a real `<button>`/`<a>`/`<input>` with visible gold focus rings (`focus-visible:outline-2 outline-offset-2 outline-gold`).
- The layout must work from 375 px to 1440+ px.

**Data and limits**
- Persisted under the `localStorage` key `fluff-fund/state@1` (Task 6).
- Max active goals: 8.
- Allocation step: Rs 1,000 (100000 cents).
- Quick-fund amounts: Rs 10,000 and Rs 50,000.

## Review Focus

1. **Hammering quick-fund until Safe-to-Spend runs out.** Buttons disable with a stated reason, no balance ever goes negative, and +Rs 50,000 on a goal Rs 8,000 short deposits Rs 8,000. Tests: Task 2 `quickFund stops at zero safe-to-spend` and `planDeposit caps at remaining`.
2. **Dragging or arrow-keying a slider when the leftover is Rs 0.** The value cannot rise past `allocation + leftover`, and the drawer never shows "over 100%". Test: Task 2 `setAllocation clamps when leftover is nearly zero`.
3. **The Primary Focus goal disappears** (funded, purchased or deleted). The primary clears, the leftover reads "Unassigned", redirect buttons disable, and no `NaN`/`Infinity`/`Rs NaN` is ever rendered. Tests: Task 2 `no primary: velocity equals allocated and daysFaster is null`, and Task 2 `funding the primary clears it`.
4. **Corrupt, old-version or blocked `localStorage`** (e.g. Safari private mode). The app reseeds or runs in memory without throwing. Test: Task 6 `loadState` cases.
5. **Every remaining goal has a zero rate or is funded.** The projection uses the 12-month fallback horizon and draws a flat line, with no division by zero. Test: Task 3 `flat projection when no goal has a rate`.

---

### Task 1: Project scaffold, design tokens and typography

**Files:**
- Create: `.gitignore`, `package.json`, `index.html`, `vite.config.ts`, `tsconfig.json`, `src/vite-env.d.ts`, `src/main.tsx`, `src/App.tsx`, `src/index.css`, `src/lib/money.ts`, `src/lib/money.test.ts`, `src/lib/dates.ts`, `src/lib/dates.test.ts`
- Modify: `README.md` (replace "Finance Manager" with a one-paragraph description plus `npm install`, `npm run dev`, `npm test`, `npm run build`)

**Interfaces:**
- Produces:
  - `type Cents = number`
  - `formatMoney(cents: Cents, opts?: { decimals?: 0 | 2 | 6; sign?: boolean }): string`
  - `formatCompact(cents: Cents): string`
  - `DAYS_PER_MONTH: number`
  - `addDays(date: Date, days: number): Date`
  - `formatDate(d: Date): string` (`"19 Feb 2027"`)
  - `formatLongDate(d: Date): string` (`"19 February 2027"`, used by screen-reader announcements)
  - `formatShortDate(d: Date): string` (`"8 Dec"`)
  - `formatMonthLabel(d: Date): string` (`"Jan ’27"`)
  - `monthsLabel(days: number): string` (`"2.3 mo"`)
  - `formatDays(n: number): string` (`"1 day"`, `"15 days"`)
  - Tailwind tokens: `bg-canvas`, `bg-surface`, `text-ink`, `text-muted`, `text-gold`/`bg-gold`, `text-growth`, `border-line`, `font-serif`, `font-sans`, `font-mono`

- [ ] **Step 1: Write `.gitignore` first.** It holds `node_modules/`, `dist/`, `.env*`, `.DS_Store`, `coverage/`, `*.log`, `.vite/`, `.idea/` and `.vscode/`. Write it before any `npm install`.

- [ ] **Step 2: Create the project by hand** (no interactive scaffolder).
  - `package.json`: `"type": "module"`, `"private": true`, `"name": "fluff-fund"`.
  - Scripts: `"dev": "vite"`, `"build": "tsc --noEmit && vite build"`, `"preview": "vite preview"`, `"test": "vitest run"`.
  - Install deps: `react react-dom framer-motion zustand lucide-react @fontsource/instrument-serif @fontsource-variable/inter @fontsource-variable/jetbrains-mono`.
  - Install devDeps: `vite @vitejs/plugin-react tailwindcss @tailwindcss/vite typescript vitest @types/react @types/react-dom`. If a peer-dependency conflict appears, pick the newest mutually compatible versions and note them in the commit body.
  - `vite.config.ts` uses the `react()` and `tailwindcss()` plugins and `test: { environment: 'node' }`.
  - `tsconfig.json`: `strict`, `noUncheckedIndexedAccess`, `jsx: react-jsx`, `moduleResolution: bundler`, `types: ["vite/client"]`.

- [ ] **Step 3: Write the failing tests.** Write ` ` literally in the expected strings.

```ts
// money.test.ts
expect(formatMoney(23882100)).toBe('Rs 238,821');
expect(formatMoney(23882100, { decimals: 2 })).toBe('Rs 238,821.00');
expect(formatMoney(-500000)).toBe('−Rs 5,000');
expect(formatMoney(1000000, { sign: true })).toBe('+Rs 10,000');
expect(formatMoney(1289438.3561643835, { decimals: 6, sign: true })).toBe('+Rs 12,894.383562');
expect(formatCompact(794700000)).toBe('Rs 7.9M');
expect(formatCompact(1000000000)).toBe('Rs 10M');
expect(formatCompact(50000000)).toBe('Rs 500k');
// dates.test.ts
expect(DAYS_PER_MONTH).toBe(30.436875);
expect(formatDate(addDays(new Date(2026, 11, 10), 71))).toBe('19 Feb 2027');
expect(formatLongDate(new Date(2027, 1, 19))).toBe('19 February 2027');
expect(formatShortDate(new Date(2026, 11, 8))).toBe('8 Dec');
expect(formatMonthLabel(new Date(2027, 0, 15))).toBe('Jan ’27');
expect(monthsLabel(70.9124)).toBe('2.3 mo');
expect(formatDate(new Date(2027, 8, 14))).toBe('14 Sep 2027');
expect(formatDays(1)).toBe('1 day');
expect(formatDays(15)).toBe('15 days');
```

- [ ] **Step 4: Run `npm test`.** Expected: FAIL (modules not found).

- [ ] **Step 5: Implement `src/lib/money.ts` and `src/lib/dates.ts`.**
  - Grouping comes from `Intl.NumberFormat('en-US')`.
  - `formatCompact`: at ≥ Rs 1,000,000 show millions with one decimal, dropping a trailing `.0`; otherwise round to whole thousands with `k`.
  - Dates: build day-first strings from a fixed `['Jan', …, 'Dec']` array and `getDate()`/`getFullYear()`. Do not use `toLocaleDateString('en-GB')`: current ICU abbreviates September as "Sept". `formatLongDate` may use `toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })`.

- [ ] **Step 6: Run `npm test`.** Expected: all pass.

- [ ] **Step 7: Set up tokens, fonts and the shell.**
  - `src/index.css`: `@import "tailwindcss";` then an `@theme` block defining:
    - Colors: `--color-canvas`, `--color-surface`, `--color-ink`, `--color-muted`, `--color-gold`, `--color-growth`, and `--color-line: rgb(255 255 255 / 0.08)`.
    - Fonts: `--font-serif: "Instrument Serif", Georgia, serif`, `--font-sans: "Inter Variable", system-ui, sans-serif`, `--font-mono: "JetBrains Mono Variable", ui-monospace, monospace`.
    - `--ease-out-expo: cubic-bezier(0.16, 1, 0.3, 1)`.
  - `body` is `bg-canvas text-ink font-sans antialiased`.
  - Add a `.tnum { font-variant-numeric: tabular-nums }` utility. Apply it with `font-mono` on every figure.
  - `main.tsx` imports `@fontsource/instrument-serif/400.css`, `@fontsource/instrument-serif/400-italic.css`, `@fontsource-variable/inter`, `@fontsource-variable/jetbrains-mono` and `./index.css`.
  - `App.tsx` renders only the brand lockup, centered on the canvas: "Fluff Fund" in italic serif, with `PRIVATE RESERVE // 01` underneath in 9 px mono, `tracking-[0.24em]`, muted. `index.html`: `<html lang="en">`, title `Fluff Fund — a private reserve`.

- [ ] **Step 8: Run `npm run build`.** Expected: exit 0.

- [ ] **Step 9: Commit and push.** Message: `chore: initialize project structure, design tokens, and typography`

---

### Task 2: Finance engine, seed data and app store

**Files:**
- Create: `src/lib/types.ts`, `src/lib/seed.ts`, `src/lib/finance.ts`, `src/lib/finance.test.ts`, `src/state/store.ts`, `src/state/store.test.ts`

**Interfaces:**
- Consumes: `Cents`, `DAYS_PER_MONTH`, `addDays`, `formatMoney` (Task 1)
- Produces: the types below, plus:
  - **Seed:** `createSeedState(now: Date): AppState`
  - **Engine** (`finance.ts`):
    - `computeModel(state: AppState, now: Date): Model`
    - `surplusCents(state: AppState, redirectedIds?: readonly string[]): Cents`
    - `safeToSpendCents(vaults: readonly Vault[]): Cents`
    - `vaultTotalsCents(state: AppState): Record<string, Cents>`
    - `planDeposit(state: AppState, goalId: string, requestedCents: Cents): DepositPlan | null`
    - `applyDeposit(state: AppState, goalId: string, plan: DepositPlan): AppState`
    - `applyFundedRules(state: AppState): AppState`
    - `maxAllocationCents(state: AppState, goalId: string): Cents`
    - `clampAllocation(state: AppState, goalId: string, requestedCents: Cents): Cents`
    - `trimAllocations(goals: readonly Goal[], surplus: Cents): Goal[]`
    - `daysFaster(state: AppState, ledgerItemId: string, now: Date): number | null`
    - `interestThisMonthCents(totalCents: Cents, apyBps: number, now: Date): number`
    - `deriveShortName(name: string): string`
  - **Constants:** `BUFFER_VAULT_ID = 'buffer'`, `ALLOCATION_STEP_CENTS = 100000`, `QUICK_FUND_CENTS = [1000000, 5000000] as const`, `MAX_ACTIVE_GOALS = 8`
  - **Store** (`store.ts`):
    - `createAppStore(initial: AppState): StoreApi<AppStore>`
    - `appStore`, the singleton seeded with `createSeedState(new Date())`
    - `useApp<T>(selector: (s: AppStore) => T): T`
    - `useModel(): Model`

```ts
// src/lib/types.ts — exact shapes
export interface Goal { id: string; name: string; shortName: string; category: string; targetCents: Cents; savedCents: Cents; allocationCents: Cents; vaultId: string; createdAt: string }
export interface Vault { id: string; name: string; kind: string; apyBps: number; freeCashCents: Cents; sealed: boolean }
export interface LedgerItem { id: string; merchant: string; note: string; kind: 'recurring' | 'impulse'; amountCents: Cents; date: string }
export interface Profile { netIncomeCents: Cents; fixedCostsCents: Cents; impulseMonthlyAverageCents: Cents; fixedBreakdown: { label: string; cents: Cents }[] }
export interface AppState { version: 1; seededAt: string; profile: Profile; goals: Goal[]; vaults: Vault[]; ledger: LedgerItem[]; primaryGoalId: string | null; redirectedIds: string[] }
export interface GoalModel { goal: Goal; funded: boolean; isPrimary: boolean; effectiveAllocationCents: Cents; rateCents: Cents; boostCents: Cents; remainingCents: Cents; etaDays: number; etaDate: Date | null; progress: number }
export interface Model { surplusCents: Cents; allocatedCents: Cents; leftoverCents: Cents; impulseLumpCents: Cents; recurringRedirectCents: Cents; primaryGoalId: string | null; velocityCents: Cents; totalSavedCents: Cents; safeToSpendCents: Cents; vaultTotals: Record<string, Cents>; goals: GoalModel[] }
export interface DepositPlan { amountCents: Cents; draws: { vaultId: string; cents: Cents }[] }
export interface NewGoalInput { name: string; category: string; targetCents: Cents; startingCents: Cents; vaultId: string; allocationCents: Cents; makePrimary: boolean }
```

**Seed values (exact, in cents)**

Profile:
- `netIncomeCents` 85000000, `fixedCostsCents` 45200000, `impulseMonthlyAverageCents` 9500000.
- `fixedBreakdown`: Rent 18000000, Groceries 7200000, Domestic help 3500000, Transport & fuel 4200000, Insurance 2800000, Utilities 2400000, Phone & internet 1100000, Loan 6000000.

Vaults (id, name, kind, APY in bps, free cash, sealed):

| id | name | kind | apyBps | freeCash | sealed |
|---|---|---|---|---|---|
| `buffer` | Everyday Buffer | Savings account | 300 | 28500000 | no |
| `fixed-deposit` | Fixed Deposit Reserve | Fixed deposit | 850 | 12000000 | no |
| `t-bills` | Treasury Bill Ladder | Treasury bills | 790 | 40000000 | **yes** |
| `money-market` | Money Market Fund | Unit trust | 875 | 7500000 | no |

Goals, in this order (id, name, shortName, category, target, saved, allocation, vault):

| id | name | shortName | category | target | saved | allocation | vault |
|---|---|---|---|---|---|---|---|
| `leica` | Leica Q3 Camera | Leica Q3 | Equipment | 215000000 | 198500000 | 4000000 | `fixed-deposit` |
| `tokyo` | Tokyo Sabbatical Fund | Tokyo | Travel | 320000000 | 215000000 | 6500000 | `t-bills` |
| `reserve` | Emergency Liquidity Reserve | Reserve | Reserve | 360000000 | 288000000 | 6000000 | `fixed-deposit` |
| `embody` | Herman Miller Embody | Embody | Workspace | 78000000 | 55200000 | 2500000 | `fixed-deposit` |
| `op1` | Teenage Engineering OP-1 Field | OP-1 | Studio | 72000000 | 38000000 | 1800000 | `money-market` |

- `primaryGoalId` is `'leica'`, `redirectedIds` is `[]`.

Ledger (id, merchant, note, kind, cents, days ago). Dates are `addDays(now, -daysAgo)` as ISO strings.

| id | merchant | note | kind | cents | days ago |
|---|---|---|---|---|---|
| `daraz` | Daraz | Noise-cancelling earbuds | impulse | 4200000 | 2 |
| `netflix` | Netflix | Premium plan | recurring | 299000 | 3 |
| `pickme` | PickMe Food | Late dinner | impulse | 465000 | 4 |
| `gym` | Fitness club | Monthly membership | recurring | 1850000 | 5 |
| `odel` | ODEL | Linen shirt | impulse | 1480000 | 7 |
| `adobe` | Adobe Creative Cloud | All apps | recurring | 1790000 | 9 |
| `bar` | Cocktail bar | Friday tab | impulse | 1120000 | 11 |
| `youtube` | YouTube Premium | Family plan | recurring | 189000 | 12 |
| `icloud` | iCloud+ | 2 TB | recurring | 295000 | 14 |
| `lounge` | Airport lounge | Day pass | impulse | 990000 | 16 |
| `coffee` | Coffee subscription | Two bags | recurring | 680000 | 17 |
| `wine` | Wine club | Two bottles | recurring | 1240000 | 18 |
| `apple` | Apple reseller | MagSafe charger | impulse | 1650000 | 20 |
| `spotify` | Spotify | Premium | recurring | 74900 | 21 |

The recurring items total 6417900 cents, which makes `surplusCents` 23882100.

**Engine rules:** implement spec §4 exactly. Notes:
- `Model.goals` keeps `state.goals` order.
- `etaDays` is `0` when funded, `Infinity` when the rate is 0 and something remains, else `remaining / rate × DAYS_PER_MONTH`, floored at 0. `etaDate` is `null` when `etaDays` is `Infinity`.
- **Deposit draw order:**
  1. The goal's own vault, if it is unsealed.
  2. `buffer`.
  3. Remaining unsealed vaults by free cash, descending.
  - The request is capped at the goal's remaining amount.
  - Return `null` if the capped amount is ≤ 0 or exceeds Safe-to-Spend.
- `applyFundedRules` sets `allocationCents = 0` on every funded goal and clears `primaryGoalId` if it points at a funded goal.
- `clampAllocation` rounds to the nearest 100000, then clamps to `[0, largest multiple of 100000 ≤ maxAllocationCents]`.
- `trimAllocations` scales every allocation by `surplus / Σallocations` and floors each result to a multiple of 100000.
- `deriveShortName` takes the first two words, cut to at most 14 characters.

**Store:** `AppStore` is `{ data: AppState; ui: UiState; toasts: Toast[] }` plus the actions below.
- `UiState`: `{ drawer: { open: boolean; tab: 'allocate' | 'new'; focusGoalId: string | null }; openVaultId: string | null; highlightGoalId: string | null }`. Initial `openVaultId` is `'fixed-deposit'`.
- `Toast`: `{ id: string; text: string }`

Actions:
- `quickFund(goalId: string, cents: Cents): boolean`
- `setPrimary(goalId: string | null): void`. Ignored for funded goals; passing the current primary clears it.
- `setAllocation(goalId: string, cents: Cents): Cents`. Returns the clamped value.
- `restoreAllocations(snapshot: Record<string, Cents>): void`
- `addGoal(input: NewGoalInput): string | null`
  - Returns `null` at 8 active goals.
  - The starting amount is deposited through `planDeposit`/`applyDeposit`.
  - The allocation is clamped to the leftover.
  - Sets `ui.highlightGoalId`.
- `deleteGoal(id: string): void`. Saved money returns to its vault's free cash.
- `markPurchased(id: string): void`. The saved money leaves the system; pushes the toast "`{shortName}` purchased."
- `toggleRedirect(itemId: string): boolean`
  - Turning a redirect on with no primary returns `false`.
  - Turning it off when `surplus < allocated` runs `trimAllocations` and pushes "Allocations trimmed to fit your surplus".
- `sealVault(id: string)`, `unsealVault(id: string)`
- `resetDemo(): void`
- `openDrawer(tab: 'allocate' | 'new', focusGoalId?: string)`, `closeDrawer()`, `setDrawerTab(tab)`
- `setOpenVault(id: string | null)`, `clearHighlight()`
- `pushToast(text: string)`, `dismissToast(id: string)`

`useModel()` memoises `computeModel(data, new Date())` on the `data` object identity.

- [ ] **Step 1: Write the failing tests in `src/lib/finance.test.ts`.** All use `const now = new Date(2026, 11, 10, 12); const s = createSeedState(now)`.

```ts
test('seed model', () => { const m = computeModel(s, now);
  expect(m.surplusCents).toBe(23882100); expect(m.allocatedCents).toBe(20800000); expect(m.leftoverCents).toBe(3082100);
  expect(m.velocityCents).toBe(23882100); expect(m.totalSavedCents).toBe(794700000); expect(m.safeToSpendCents).toBe(48000000);
  const leica = m.goals.find(g => g.goal.id === 'leica')!; expect(leica.rateCents).toBe(7082100); expect(leica.etaDays).toBeCloseTo(70.912, 2);
  expect(m.goals.find(g => g.goal.id === 'op1')!.etaDays).toBeCloseTo(574.919, 2); });
test('daysFaster: recurring adds to leftover, impulse is a one-time lump', () => {
  expect(daysFaster(s, 'gym', now)).toBe(15); expect(daysFaster(s, 'daraz', now)).toBe(18); });
test('planDeposit draws own vault first, then buffer when own vault is sealed', () => {
  expect(planDeposit(s, 'leica', 5000000)).toEqual({ amountCents: 5000000, draws: [{ vaultId: 'fixed-deposit', cents: 5000000 }] });
  expect(planDeposit(s, 'tokyo', 5000000)!.draws).toEqual([{ vaultId: 'buffer', cents: 5000000 }]); });
test('planDeposit caps at remaining and splits across vaults', () => {
  const near = { ...s, goals: s.goals.map(g => g.id === 'embody' ? { ...g, savedCents: 77200000 } : g) };
  expect(planDeposit(near, 'embody', 5000000)!.amountCents).toBe(800000);
  const poor = { ...s, vaults: s.vaults.map(v => v.id === 'fixed-deposit' ? { ...v, freeCashCents: 2000000 } : v) };
  expect(planDeposit(poor, 'leica', 5000000)!.draws).toEqual([{ vaultId: 'fixed-deposit', cents: 2000000 }, { vaultId: 'buffer', cents: 3000000 }]); });
test('planDeposit returns null when safe-to-spend is short', () => {
  const broke = { ...s, vaults: s.vaults.map(v => ({ ...v, freeCashCents: v.sealed ? v.freeCashCents : 0 })) };
  expect(planDeposit(broke, 'leica', 1000000)).toBeNull(); });
test('funding the primary clears it and releases allocation', () => {
  const almost = { ...s, goals: s.goals.map(g => g.id === 'leica' ? { ...g, savedCents: 214900000 } : g) };
  const after = applyDeposit(almost, 'leica', planDeposit(almost, 'leica', 1000000)!);
  expect(after.primaryGoalId).toBeNull(); expect(after.goals.find(g => g.id === 'leica')!.allocationCents).toBe(0); });
test('no primary: velocity equals allocated and daysFaster is null', () => {
  const np = { ...s, primaryGoalId: null }; const m = computeModel(np, now);
  expect(m.velocityCents).toBe(20800000); expect(daysFaster(np, 'gym', now)).toBeNull(); });
test('clampAllocation never exceeds current plus leftover', () => {
  expect(clampAllocation(s, 'tokyo', 999999999)).toBe(9500000);
  expect(clampAllocation(s, 'tokyo', 6120000)).toBe(6100000); expect(clampAllocation(s, 'tokyo', -5)).toBe(0); });
test('trimAllocations scales down to fit and floors to Rs 1,000 steps', () => {
  expect(trimAllocations(s.goals, 20000000).map(g => g.allocationCents)).toEqual([3800000, 6200000, 5700000, 2400000, 1700000]); });
test('interest accrues by seconds elapsed this month', () => {
  expect(interestThisMonthCents(553700000, 850, new Date(2026, 11, 11))).toBeCloseTo(1289438.356, 2); });
```

- [ ] **Step 2: Run `npm test -- finance`.** Expected: FAIL (modules not found).

- [ ] **Step 3: Implement `types.ts`, `seed.ts` and `finance.ts`** to the interfaces and rules above.

- [ ] **Step 4: Run `npm test -- finance`.** Expected: PASS.

- [ ] **Step 5: Write the failing tests in `src/state/store.test.ts`** (`const st = createAppStore(createSeedState(now))`, a fresh store per test).

```ts
test('quickFund stops at zero safe-to-spend', () => {
  let n = 0; while (st.getState().quickFund('reserve', 5000000)) n++;
  expect(n).toBeGreaterThan(0); expect(st.getState().data.vaults.every(v => v.freeCashCents >= 0)).toBe(true);
  expect(computeModel(st.getState().data, now).safeToSpendCents).toBeLessThan(5000000); });
test('setAllocation clamps when leftover is nearly zero', () => {
  expect(st.getState().setAllocation('tokyo', 9500000)).toBe(9500000);
  expect(st.getState().setAllocation('op1', 5000000)).toBe(1800000); });
test('un-redirecting below allocations trims and toasts', () => {
  st.getState().toggleRedirect('wine'); st.getState().setAllocation('tokyo', 10800000); st.getState().toggleRedirect('wine');
  const m = computeModel(st.getState().data, now); expect(m.allocatedCents).toBeLessThanOrEqual(m.surplusCents);
  expect(st.getState().toasts.at(-1)!.text).toBe('Allocations trimmed to fit your surplus'); });
test('deleteGoal returns saved money to its vault and clears primary', () => {
  st.getState().deleteGoal('leica'); const d = st.getState().data;
  expect(d.primaryGoalId).toBeNull(); expect(d.vaults.find(v => v.id === 'fixed-deposit')!.freeCashCents).toBe(210500000); });
test('addGoal refuses a ninth goal', () => {
  const input = { name: 'Fellow Ode', category: 'Home', targetCents: 9500000, startingCents: 0, vaultId: 'fixed-deposit', allocationCents: 0, makePrimary: false };
  for (let i = 0; i < 3; i++) expect(st.getState().addGoal(input)).not.toBeNull();
  expect(st.getState().addGoal(input)).toBeNull(); });
```

- [ ] **Step 6: Run `npm test -- store`.** Expected: FAIL.

- [ ] **Step 7: Implement `store.ts`** with `zustand/vanilla` `createStore` and a `useStore`-based `useApp`. Every data action returns a new `data` object (never mutate) and runs `applyFundedRules`.

- [ ] **Step 8: Run `npm test`, then `npm run build`.** Expected: all pass, exit 0.

- [ ] **Step 9: Commit and push.** Message: `feat: add finance engine, seed data, and app store`

---

### Task 3: Bento layout, header, hero metric and SVG velocity curve

**Files:**
- Create:
  - Engine: `src/lib/projection.ts`, `src/lib/projection.test.ts`
  - Motion and hooks: `src/motion/springs.ts`, `src/hooks/useActiveSection.ts`
  - Shared UI: `src/components/ui/Card.tsx`, `src/components/ui/SectionHeader.tsx`, `src/components/ui/Odometer.tsx`
  - Header: `src/components/header/Header.tsx`, `src/components/header/NavPill.tsx`, `src/components/header/SafeToSpend.tsx`
  - Hero: `src/components/hero/HeroCard.tsx`, `src/components/hero/VelocityChart.tsx`
  - `src/components/Footer.tsx`, `scripts/shoot.mjs`
- Modify: `src/App.tsx`

**Interfaces:**
- Consumes: `useModel`, `useApp`, `Model`, `GoalModel`, `interestThisMonthCents` (Task 2); `formatMoney`, `formatDate`, `formatMonthLabel`, `formatCompact` (Task 1)
- Produces:
  - `projectionSeries(model: Model, samples?: number): { horizonDays: number; points: { day: number; cents: number }[]; markers: { goalId: string; label: string; day: number; cents: number }[] }`. The default is 120 samples.
  - `projectedTotalAt(model: Model, day: number): number`
  - `monotonePath(points: readonly [number, number][]): string`
  - Spring presets: `springs.snappy` = `{ type: 'spring', stiffness: 520, damping: 34 }`, `springs.soft` = `{ … 170, 26 }`, `springs.bouncy` = `{ … 600, 15 }`. Easing: `EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const`.
  - `<Card radius?: 'hero' | 'card' | 'vault'; className?; children>`: the surface, border, top-edge glow and radius (32/24/20 px). Task 8 adds the spotlight.
  - `<SectionHeader id: string; title: string; intro: string />`
  - `<Odometer value: string; ariaLabel: string; className?: string />`
  - Section ids: `overview`, `targets`, `cashflow`, `vaults`.

**Projection rules:**
- `P(t) = Σ min(target, saved + boost + rate × t / DAYS_PER_MONTH)` (spec §4).
- Horizon = max finite unfunded ETA × 1.1, clamped to [6, 60] × `DAYS_PER_MONTH`. If no goal has a finite ETA, it is 12 × `DAYS_PER_MONTH`.
- There is one marker per unfunded goal with a finite ETA within the horizon, carrying `label = shortName`.

**`monotonePath` algorithm (Fritsch–Carlson):**
1. Take the secant slopes `m[i]`.
2. Set tangents `t[0] = m[0]`, `t[n-1] = m[n-2]`. Interior tangents are 0 where the slopes change sign, else the average of the two neighbouring slopes.
3. For each segment where `a² + b² > 9` (with `a = t[i]/m[i]` and `b = t[i+1]/m[i]`), rescale both tangents by `3/√(a²+b²)`.
4. Emit `M x0,y0` then `C` segments with control points `x ± h/3` and `y ± t × h/3`.
5. Round numbers to 2 decimals.

- [ ] **Step 1: Write the failing tests in `src/lib/projection.test.ts`.**

```ts
test('series starts at total saved and has fixed sample count', () => { const p = projectionSeries(computeModel(seed, now));
  expect(p.points).toHaveLength(120); expect(p.points[0]!.cents).toBe(794700000); expect(p.horizonDays).toBeCloseTo(632.41, 1); });
test('markers sit on the curve at each ETA', () => { const m = computeModel(seed, now); const p = projectionSeries(m);
  expect(p.markers.map(k => k.label)).toEqual(['Leica Q3', 'Embody', 'Reserve', 'Tokyo', 'OP-1']);
  for (const k of p.markers) expect(k.cents).toBeCloseTo(projectedTotalAt(m, k.day), 6); });
test('flat projection when no goal has a rate', () => { const z = { ...seed, primaryGoalId: null, goals: seed.goals.map(g => ({ ...g, allocationCents: 0 })) };
  const p = projectionSeries(computeModel(z, now)); expect(p.horizonDays).toBeCloseTo(12 * 30.436875, 6);
  expect(new Set(p.points.map(q => q.cents)).size).toBe(1); expect(p.markers).toEqual([]); });
test('monotonePath never overshoots between points', () => { const d = monotonePath([[0, 0], [1, 10], [2, 10], [3, 20]]);
  const ys = [...d.matchAll(/-?\d+\.?\d*,(-?\d+\.?\d*)/g)].map(x => Number(x[1])); expect(Math.min(...ys)).toBeGreaterThanOrEqual(0); expect(Math.max(...ys)).toBeLessThanOrEqual(20);
  expect(d.startsWith('M0,0')).toBe(true); expect(d.endsWith('3,20')).toBe(true); });
```

- [ ] **Step 2: Run `npm test -- projection`.** Expected: FAIL. **Step 3:** implement `projection.ts`. **Step 4:** re-run. Expected: PASS.

- [ ] **Step 5: Build the shared UI pieces.**
  - **`Odometer`:** each digit sits in an `inline-block w-[0.56em] h-[1.05em] overflow-hidden` slot holding a 0–9 column. The column is a `motion.span` that animates `y` to `-(1.05 × digit)em` with `springs.soft` and a 0.06 s per-slot delay, starting from 0 so it rolls up on mount. Non-digits are static, with commas at `w-[0.22em]`. The whole thing has `aria-label` set and the slots are `aria-hidden`.
  - **`Card`:** the palette surface and border, plus a `radial-gradient(120% 55% at 50% 0%, rgba(255,255,255,.055), transparent 60%)` top glow over `#121215`.
  - **`SectionHeader`:**
    - A serif title, `text-[44px] md:text-[72px]`, upright, no index number and no italic accent word.
    - Beside it, a right-side intro paragraph in muted Inter, 14 px, `max-w-[360px]`, left-aligned.
    - Underneath, a hairline `border-line` rule.
    - Copy comes from the canvas comp.

- [ ] **Step 6: Build the header** (spec §5.1).
  - Sticky at `top-4`. `useScroll` + `useTransform` map scrollY 0→80 to vertical padding 12→8 px and background alpha 0.05→0.08.
  - **Brand lockup:** "Fluff Fund" in italic serif, 27 px, with `PRIVATE RESERVE // 01` underneath (9 px mono, tracked, muted).
  - **`NavPill`:**
    - Tabs: `Overview`, `Purchase Targets`, `Cashflow`, `Vaults`. The active pill is a `motion.span layoutId="nav-pill"`.
    - Each label is magnetic: it offsets toward the pointer by (dx × 0.18, dy × 0.25), clamped to ±6 px, and springs back on leave with `springs.snappy`.
    - `useActiveSection(ids)` uses an IntersectionObserver (`rootMargin: '-45% 0px -50% 0px'`) to track the active section.
    - Clicking a tab runs `scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' })`.
    - Below `md` it renders as a fixed floating pill at the bottom (`bottom-4`, centered), and the header shows brand, Safe-to-Spend and a 44 px "+" button only.
  - **`SafeToSpend`:** a 6 px emerald dot with a 1.6 s opacity pulse, the label "Safe to spend" (sentence case), and the value in a mono `Odometer`.
  - **"New goal":** a gold pill button that calls `openDrawer('new')`.

- [ ] **Step 7: Build `HeroCard`** (spec §5.2): one full-width `Card radius="hero"`. Top to bottom:
  1. **Figures row (`flex justify-between items-end flex-wrap`):**
     - Left: the label "Total allocated capital" (Inter 13 px, muted, sentence case), then the serif `Odometer` at `clamp(56px, 8vw, 112px)`, prefixed by a 0.4em muted `Rs`.
     - Right, right-aligned: "Monthly savings velocity", then a 52 px serif value with a muted " a month".
     - Under the velocity, an emerald text line: "Rs 30,821 a month goes to Leica Q3", or "Star a goal to put the leftover to work".
  2. **The full-width `VelocityChart`.**
  3. **Stat row:** three columns separated by hairlines.
     - Next to fund: name + date.
     - Goals funded: "0 of 5".
     - Interest this month: `formatMoney(Σ interestThisMonthCents, { decimals: 6, sign: true })` in emerald, refreshed every 1 s by a `setInterval` writing to a ref, not React state.
  - **Parallax:** `useScroll({ target, offset: ['start start', 'end start'] })` maps to `y` 0→−40 and opacity 1→0.5 on the figures row only.

- [ ] **Step 8: Build `VelocityChart`.**
  - **SVG:** `viewBox="0 0 1000 300"`, `preserveAspectRatio="none"`, 300 px tall at `lg` and 220 px on mobile.
    - The area path has a flat `fill` of gold at 0.06 opacity.
    - The line is a `motion.path`, gold, 2.2 stroke. It draws on mount with `pathLength` 0→1 over 1.8 s, `EASE_OUT_EXPO`. It morphs `d` with `springs.soft` when the model changes (the constant sample count makes the paths interpolable).
  - **Overlays, in HTML at % positions:**
    - Y-axis: `yMin = floor(P0 × 0.85 / 50000000) × 50000000`, `yMax = ceil(Pend × 1.08 / 50000000) × 50000000`.
    - 3 dashed gridlines with `formatCompact` labels.
    - Month labels every 3 months (`formatMonthLabel`).
    - 11 px ring markers with shortName labels (Inter 11 px, muted), alternating above and below the marker.
  - **Crosshair:**
    - Its x is a spring-driven motion value.
    - On pointer move, it snaps to a marker within 24 px, else to the nearest sample.
    - At rest it is pinned on the primary's marker (or 30% across with no primary).
    - A glass tooltip (`bg-white/5 backdrop-blur-md border border-white/12 rounded-2xl`) shows the date (`formatDate`), the projected value and "`{label}` fully funded" when on a marker. It flips to the left side past 62% of the width.
  - **Input:** touch scrubs with pointer events. The chart is `tabIndex={0}`, and ←/→ step between markers. `role="img"` with an `aria-label` summarising start → end value and horizon.

- [ ] **Step 9: Compose the page and footer.**
  - **`App.tsx`:**
    - Wraps everything in `<MotionConfig reducedMotion="user">`, with a centered `max-w-[1360px] px-5 md:px-10` container.
    - Order: Header, then `#overview` (HeroCard), then `#targets` ("Purchase targets"), `#cashflow` ("Cashflow") and `#vaults` ("Vaults"). The last three are each a `SectionHeader` plus an empty 12-column grid that later tasks fill.
  - **`Footer` (spec §5.8):**
    - The serif line "A private reserve for things worth waiting for." and "Data stays in this browser."
    - "Reset demo data" uses an inline confirm: the first click changes the label to "Click again to reset" for 4 s.

- [ ] **Step 10: Write `scripts/shoot.mjs`.**
  - Usage: `node scripts/shoot.mjs <outDir> [url=http://localhost:4173]`.
  - It uses Playwright Chromium (preinstalled; `require('playwright')` works globally).
  - It saves `desktop-1440.png` (1440×900, full page) and `mobile-390.png` (390×844, full page), both at `deviceScaleFactor: 1`, waiting 2500 ms after load.
  - It prints console errors and page errors, and exits 1 if there are any.

- [ ] **Step 11: Verify.**
  - Run `npm test` and `npm run build`.
  - Start `npx vite preview --port 4173 --strictPort` in the background, then run `node scripts/shoot.mjs /tmp/ff-shots`.
  - Expected:
    - Exit 0.
    - Screenshots show the header with "Rs 480,000", the hero with "Rs 7,947,000" on one line above the curve and its 5 markers, the three section headers, and the footer.
    - No horizontal overflow at 390 px.
  - Stop the preview server.

- [ ] **Step 12: Commit and push.** Message: `feat: build bento layout, hero liquidity metric, and SVG velocity curve`

---

### Task 4: Purchase target cards with quick-fund physics

**Files:**
- Create:
  - `src/lib/layout.ts`, `src/lib/layout.test.ts`
  - `src/components/goals/GoalGrid.tsx`, `src/components/goals/GoalCard.tsx`, `src/components/goals/SegmentedProgress.tsx`, `src/components/goals/QuickFundButton.tsx`, `src/components/goals/GoalMenu.tsx`
  - `src/components/ui/Toasts.tsx`
- Modify: `src/App.tsx` (fill `#targets`, mount `Toasts`)

**Interfaces:**
- Consumes: store actions `quickFund`, `setPrimary`, `deleteGoal`, `markPurchased`, `openDrawer`, `clearHighlight`; `planDeposit`, `QUICK_FUND_CENTS`; `useModel`; `Card`, `Odometer`, `springs`; `formatMoney`, `formatDate`, `monthsLabel` (Task 1)
- Produces:
  - `bentoSpans(count: number, hasPrimary: boolean): { goals: number[]; slot: number | null }`
  - `LG_SPAN: Record<3 | 4 | 6 | 12, string>`, a literal class map (`'lg:col-span-3'`, and so on)

**`bentoSpans` rule:**
- Items are the goals plus a trailing "new goal" slot, present when `count < 8`.
- With a primary, the first row is `[6, 3, 3]` (shrinking to `[6, 6]` for 2 items or `[12]` for 1). Without a primary, the first row is a normal row.
- Normal rows are `[4, 4, 4]`; a partial last row of 2 items is `[6, 6]`, and of 1 item is `[12]`.

- [ ] **Step 1: Write the failing tests in `src/lib/layout.test.ts`.**

```ts
expect(bentoSpans(5, true)).toEqual({ goals: [6, 3, 3, 4, 4], slot: 4 });
expect(bentoSpans(4, true)).toEqual({ goals: [6, 3, 3, 6], slot: 6 });
expect(bentoSpans(3, true)).toEqual({ goals: [6, 3, 3], slot: 12 });
expect(bentoSpans(1, true)).toEqual({ goals: [6], slot: 6 });
expect(bentoSpans(5, false)).toEqual({ goals: [4, 4, 4, 4, 4], slot: 4 });
expect(bentoSpans(0, false)).toEqual({ goals: [], slot: 12 });
expect(bentoSpans(8, true)).toEqual({ goals: [6, 3, 3, 4, 4, 4, 6, 6], slot: null });
```

- [ ] **Step 2: Run `npm test -- layout`.** Expected: FAIL. **Step 3:** implement. **Step 4:** re-run. Expected: PASS.

- [ ] **Step 5: Build `GoalCard`** (spec §5.3) with `Card radius="card"` (24 px), following the canvas anatomy top to bottom:
  - A category tag (Inter 12 px, sentence case, 1 px outline pill), plus the gold text "Primary focus" on the primary card.
  - A 44 px star toggle: `aria-pressed`, a gold-filled star when primary, disabled when funded.
  - Serif name: 52 px on the primary card, 30 px otherwise.
  - "Target" + mono price.
  - `SegmentedProgress`.
  - The saved amount (mono `Odometer`) and percentage.
  - The ETA block: date (`formatDate`) plus "in 2.3 mo", with the right side showing "Rs 70,821 a month" and, on the primary card, "Rs 40,000 plus Rs 30,821 leftover".
  - Quick-fund row, or the funded row.
  - **Grid placement:** `GoalGrid` sorts the primary first and applies `col-span-12 md:col-span-6 {LG_SPAN[n]}`. Cards are `motion.article layout` with `springs.soft` inside `LayoutGroup` + `AnimatePresence`, so removals collapse and the primary reorder animates.
  - **New-goal slot card:** dashed border, serif "Something worth waiting for", and "Add a purchase target". It opens `openDrawer('new')`.

- [ ] **Step 6: Build `SegmentedProgress({ progress: number; segments?: number })`.**
  - 20 pills, 10 px tall with a 3 px gap.
  - Filled pills are gold. The leading partial pill fills to its fraction and carries a slow 2.4 s shimmer sweep (CSS keyframe, off under reduced motion).
  - The fill animates from 0 with a 0.03 s per-segment stagger the first time the card enters the viewport (`useInView`, once).
  - `role="progressbar"` with `aria-valuenow`.

- [ ] **Step 7: Build `QuickFundButton({ goalId, cents })`** for `+ Rs 10,000` and `+ Rs 50,000`.
  - 44 px, mono. `whileTap={{ scale: 0.94 }}` with `springs.bouncy`.
  - On success, a ghost "+Rs 50,000" (the actual deposited amount) floats up 30 px and fades in 1.1 s, in emerald. It is keyed by a counter so repeated taps restart it.
  - Disabled when `planDeposit` returns null. The reason ("Not enough safe to spend" or "Already funded") is shown via `title` and `aria-describedby`.
  - `GoalGrid` owns one `aria-live="polite"` region announcing "Added Rs 50,000 to Leica Q3. New ETA 19 February 2027." (`formatLongDate`).
  - On narrow cards the two buttons stack if they cannot fit side by side at 13 px.

- [ ] **Step 8: Build the menu, funded state and toasts.**
  - **`GoalMenu`:** a "More options" icon button opening a small glass popover with "Adjust allocation" (`openDrawer('allocate', id)`) and "Delete goal". Delete uses the inline confirm: "Confirm delete" for 4 s. Esc and outside clicks close the popover.
  - **Funded cards:** show "Fully funded" and a gold "Mark purchased" button with the same inline confirm. Its toast reads "Leica Q3 purchased."
  - **Highlight:** when `ui.highlightGoalId` matches a card, it pulses a gold ring once and then calls `clearHighlight()`.
  - **`Toasts`:** a bottom-center glass stack that auto-dismisses after 4 s and animates in and out with `springs.snappy`.

- [ ] **Step 9: Verify.** Run `npm test`, `npm run build` and the screenshot routine from Task 3, Step 11.
  - Expected: five cards in the `[6,3,3,4,4]` + slot layout at 1440 px and a single column at 390 px.
  - Then, in the same Playwright session, click "+ Rs 50,000" on the Leica card and assert that the header's Safe-to-Spend text changes from `Rs 480,000` to `Rs 430,000`.

- [ ] **Step 10: Commit and push.** Message: `feat: implement interactive purchase target cards with quick-fund physics`

---

### Task 5: Allocator drawer with tactile sliders and new-goal form

**Files:**
- Create:
  - `src/lib/validation.ts`, `src/lib/validation.test.ts`
  - `src/hooks/useFocusTrap.ts`
  - `src/components/drawer/AllocatorDrawer.tsx`, `src/components/drawer/AllocateTab.tsx`, `src/components/drawer/AllocationSlider.tsx`, `src/components/drawer/NewGoalForm.tsx`
- Modify: `src/App.tsx` (mount the drawer)

**Interfaces:**
- Consumes: `ui.drawer`, `closeDrawer`, `setDrawerTab`, `setAllocation`, `restoreAllocations`, `addGoal`, `maxAllocationCents`, `ALLOCATION_STEP_CENTS`, `useModel`; `formatMoney`, `formatDate`, `monthsLabel` (Task 1)
- Produces:
  - `validateNewGoal(input: NewGoalInput, ctx: { safeToSpendCents: Cents; leftoverCents: Cents; activeGoalCount: number }): Partial<Record<keyof NewGoalInput | 'form', string>>`
  - `<AllocationSlider label: string; valueCents: Cents; maxCents: Cents; limitCents: Cents; onChange(cents: Cents): void />`

- [ ] **Step 1: Write the failing tests in `src/lib/validation.test.ts`.**
  - Context: `ctx = { safeToSpendCents: 48000000, leftoverCents: 3082100, activeGoalCount: 5 }`.
  - Valid input: `ok = { name: 'Fellow Ode', category: 'Home', targetCents: 9500000, startingCents: 0, vaultId: 'fixed-deposit', allocationCents: 1000000, makePrimary: false }`.

```ts
expect(validateNewGoal(ok, ctx)).toEqual({});
expect(validateNewGoal({ ...ok, name: '  ' }, ctx).name).toBe('Give it a name.');
expect(validateNewGoal({ ...ok, name: 'x'.repeat(41) }, ctx).name).toBe('Keep it under 40 characters.');
expect(validateNewGoal({ ...ok, targetCents: 0 }, ctx).targetCents).toBe('Enter a price above Rs 0.');
expect(validateNewGoal({ ...ok, targetCents: 10000000001 }, ctx).targetCents).toBe(`Keep it under ${formatMoney(10000000000)}.`);
expect(validateNewGoal({ ...ok, startingCents: ok.targetCents + 1 }, ctx).startingCents).toBe('Can’t start above the target.');
expect(validateNewGoal({ ...ok, startingCents: 60000000, targetCents: 90000000 }, ctx).startingCents).toBe(`Only ${formatMoney(48000000)} is safe to spend.`);
expect(validateNewGoal({ ...ok, allocationCents: 5000000 }, ctx).allocationCents).toBe(`Only ${formatMoney(3082100)} of surplus is unassigned.`);
expect(validateNewGoal(ok, { ...ctx, activeGoalCount: 8 }).form).toBe('You can hold 8 goals at once. Purchase or delete one first.');
```

- [ ] **Step 2: Run `npm test -- validation`.** Expected: FAIL. **Step 3:** implement. **Step 4:** re-run. Expected: PASS.

- [ ] **Step 5: Build `useFocusTrap(ref, active)`.** Tab and Shift+Tab cycle within the element, Esc calls `closeDrawer`, and on close focus returns to the element that was focused before opening.

- [ ] **Step 6: Build `AllocatorDrawer`** (spec §5.4).
  - A `role="dialog" aria-modal="true"` panel. At `md` and up it slides from the right, 480 px wide, full height, with `springs.soft`. Below `md` it is a bottom sheet at `max-h-[88vh]` with `rounded-t-[24px]`.
  - The backdrop is `bg-black/60 backdrop-blur-sm` and fades in. Clicking it closes the drawer. `AnimatePresence` handles the exit.
  - Tabs: "Allocate surplus" and "New goal", with a `layoutId` indicator.
  - On open it snapshots the allocations. "Undo changes" calls `restoreAllocations(snapshot)`.

- [ ] **Step 7: Build `AllocateTab`.**
  - **Top meter:**
    - A segmented bar with each goal's allocation in gold shades (`color-mix(in srgb, #D4AF37 {100,72,50,34,22,14,10,8}%, #1c1c20)`) and the leftover hatched (`repeating-linear-gradient(135deg, #D4AF37 0 3px, transparent 3px 6px)`).
    - Text: "Rs 208,000 of Rs 238,821 allocated".
    - Then "The leftover Rs 30,821 goes to Leica Q3, your Primary Focus", or "Unassigned. Star a goal to put it to work."
  - **One row per unfunded goal:** name, `AllocationSlider` (`maxCents = surplus`, `limitCents = maxAllocationCents`), a rolling mono "Months to purchase" `Odometer` (`monthsLabel`) and the ETA date.
  - When `focusGoalId` is set, that row scrolls into view and gets a 1.2 s gold ring.

- [ ] **Step 8: Build `AllocationSlider`** as custom markup (no native range styling).
  - **Track:** full width = `maxCents`. The fill is gold, and the region from `limitCents` to `maxCents` is hatched and muted ("locked").
  - **Ticks:** 11 tick marks at 0–100%. When the value crosses a tick, that tick flashes gold, scales to 1.6 and springs back, and `navigator.vibrate?.(4)` fires.
  - **Thumb:** 24 px, `#F4F4F6` with a gold ring.
  - **Drag:** pointer drag maps to cents, snapped to `ALLOCATION_STEP_CENTS`.
  - **Dragging past the limit:** the thumb follows up to 14 px past it with 0.3× resistance, then springs back on release (`springs.bouncy`). The value never exceeds the limit.
  - **Keyboard and ARIA:** `role="slider"`, `aria-valuemin={0}`, `aria-valuemax={limitCents}`, `aria-valuenow`, and `aria-valuetext="Rs 40,000 a month"`.
    - ←/→ change by ±100000; Shift+arrow and PageUp/PageDown by ±1000000; Home goes to 0; End goes to the limit.
  - **Changes apply live** through `setAllocation`, which returns the clamped value.

- [ ] **Step 9: Build `NewGoalForm`** (spec §5.4).
  - **Fields:**
    - Name.
    - Category: preset chips `Equipment`, `Travel`, `Reserve`, `Workspace`, `Studio`, `Home`, and "Custom" (which reveals a text input).
    - Target price and starting amount: numeric inputs in rupees with an `Rs` prefix, `inputMode="decimal"`, converted to cents.
    - Vault: select, defaulting to `fixed-deposit`.
    - Monthly allocation: an `AllocationSlider` with `max = limit = leftover`.
    - "Make this my Primary Focus" checkbox.
  - Every input has a visible `<label>`. Errors come from `validateNewGoal` and appear under their fields with `aria-describedby`.
  - **Submit:** the button reads "Add goal". On valid submit: `addGoal` → `closeDrawer` → scroll `#targets` into view.
  - At 8 goals the form shows the `form` error and "Add goal" is disabled.

- [ ] **Step 10: Verify.** Run `npm test`, `npm run build` and the screenshots. In Playwright:
  - Click "New goal"; expect a dialog visible with its "New goal" tab selected.
  - Fill in Name "Fellow Ode", Target "95000" and click "Add goal"; expect a card titled "Fellow Ode".
  - Reopen on "Allocate surplus" and press End on the Tokyo slider; expect its `aria-valuenow` to equal its `aria-valuemax`.
  - Save a screenshot with the drawer open at 1440 and 390.

- [ ] **Step 11: Commit and push.** Message: `feat: add cashflow allocator drawer with tactile sliders and new-goal form`

---

### Task 6: Expense leak analyzer, surplus split and localStorage persistence

**Files:**
- Create: `src/lib/storage.ts`, `src/lib/storage.test.ts`, `src/components/cashflow/LeakAnalyzer.tsx`, `src/components/cashflow/SurplusSplit.tsx`
- Modify: `src/state/store.ts` (load and save), `src/App.tsx` (fill `#cashflow`)

**Interfaces:**
- Consumes: `toggleRedirect`, `daysFaster`, `useModel`, `openDrawer`; `formatMoney`, `formatShortDate`, `formatDays` (Task 1)
- Produces:
  - `STORAGE_KEY = 'fluff-fund/state@1'`
  - `loadState(storage: Pick<Storage, 'getItem'> | null, now: Date): AppState`
  - `saveState(storage: Pick<Storage, 'setItem'> | null, state: AppState): void`

- [ ] **Step 1: Write the failing tests in `src/lib/storage.test.ts`.**

```ts
test('round-trips state', () => { const mem = new Map(); const fake = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v) };
  const s = { ...createSeedState(now), primaryGoalId: 'tokyo' }; saveState(fake, s); expect(loadState(fake, now)).toEqual(s); });
test('missing, corrupt or wrong-version data reseeds', () => {
  expect(loadState({ getItem: () => null }, now).primaryGoalId).toBe('leica');
  expect(loadState({ getItem: () => '{not json' }, now).goals).toHaveLength(5);
  expect(loadState({ getItem: () => JSON.stringify({ version: 0 }) }, now).version).toBe(1); });
test('null storage and throwing storage never throw', () => {
  expect(() => loadState(null, now)).not.toThrow();
  expect(() => saveState({ setItem: () => { throw new Error('QuotaExceeded'); } }, createSeedState(now))).not.toThrow(); });
```

- [ ] **Step 2: Run `npm test -- storage`.** Expected: FAIL. **Step 3:** implement. A loaded value must have `version === 1` and arrays for `goals`, `vaults` and `ledger`; anything else reseeds. **Step 4:** re-run. Expected: PASS.

- [ ] **Step 5: Wire persistence into the store.**
  - The `appStore` initial state comes from `loadState(safeLocalStorage(), new Date())`. `safeLocalStorage` returns `null` when access throws.
  - Subscribe to `data` changes and save with a 250 ms debounce.
  - `resetDemo` saves immediately.

- [ ] **Step 6: Build `LeakAnalyzer`** (spec §5.5) with `Card radius="card"`, `lg:col-span-7`.
  - **Header:** serif "Leak analyzer" and "Discretionary spending over the last three weeks".
  - **Filter pills:** "All 14", "Recurring 8" and "Impulse 6" (Inter, sentence case), with a `layoutId` indicator.
  - **Rows:** a `64px | 1fr | 120px | 176px` grid.
    - Date (mono, `formatShortDate`).
    - Merchant (Inter 14 px, medium), with the note and a small outline tag ("Monthly" or "One-off") on a second line, separated by spacing, not a `·`.
    - Amount (mono, 2 decimals, right-aligned).
    - Action.
    - Rows animate with `AnimatePresence` + `layout`.
  - **Action:**
    - A "Redirect" button followed by an emerald preview "15 days" from `daysFaster`, worded with `formatDays` (Spotify reads "1 day").
    - Redirected rows show strikethrough at 45% opacity and an emerald "15 days sooner" chip with an "Undo" button.
    - With no primary, the action reads "Set a Primary Focus first" and is disabled.
  - **Footer:** "Redirecting Rs 18,500 a month and Rs 42,000 once brings Leica Q3 29 days sooner." The figure is the primary's days with no redirects minus its days now. With nothing redirected, it reads "Redirect a leak to bring Leica Q3 closer."
  - **Mobile:** below `md` each row becomes two lines (merchant and amount, then the action).

- [ ] **Step 7: Build `SurplusSplit`** (spec §5.6) with `Card radius="card"`, `lg:col-span-5`.
  - Serif "Surplus split" with the mono surplus and "a month".
  - **Income bar:** Fixed / Discretionary / Surplus (gold) segments, with flex-grow animated by `springs.soft`.
  - **Funnel:** an SVG trapezoid (`viewBox 0 0 100 40`, `preserveAspectRatio="none"`) from the surplus segment's x-range down to the full width, at 10% gold, with a dashed edge.
  - **Split bar:** goal allocations in gold shades and the leftover hatched, with the same shades as the drawer.
  - **Legend rows:** swatch, name ("Leica Q3", "Tokyo", …, "Leftover for Leica Q3" or "Unassigned"), mono amount and % of surplus.
  - **Disclosure:** "Fixed costs breakdown" lists `profile.fixedBreakdown`.
  - **Button:** "Adjust allocation" calls `openDrawer('allocate')`.

- [ ] **Step 8: Verify.** Run `npm test`, `npm run build` and the screenshots. In Playwright:
  - Click Redirect on "Fitness club"; expect the Leica card's ETA text to change.
  - Reload the page; expect the row still redirected (persistence).
  - Then clear `localStorage` and reload; expect "Rs 480,000" in the header again.

- [ ] **Step 9: Commit and push.** Message: `feat: add expense leak analyzer, surplus split, and localStorage persistence`

---

### Task 7: Vaults wall with live interest tickers and press-to-break seals

**Files:**
- Create: `src/components/vaults/VaultWall.tsx`, `src/components/vaults/VaultBox.tsx`, `src/components/vaults/InterestTicker.tsx`, `src/components/vaults/WaxSeal.tsx`, `src/components/vaults/HoldToBreak.tsx`
- Modify: `src/App.tsx` (fill `#vaults`)

**Interfaces:**
- Consumes: `sealVault`, `unsealVault`, `setOpenVault`, `ui.openVaultId`, `interestThisMonthCents`, `vaultTotalsCents`, `useModel`; `formatMoney` (Task 1)
- Produces:
  - `<InterestTicker totalCents: Cents; apyBps: number />`
  - `<HoldToBreak label: string; durationMs?: number /* 2000 */; onComplete(): void />`

- [ ] **Step 1: Build `VaultBox`** (spec §5.7) with `Card radius="vault"` (20 px), `lg:col-span-3 md:col-span-6 col-span-12`.
  - **Face:** a brushed overlay (`repeating-linear-gradient(90deg, rgba(255,255,255,0.012) 0 1px, transparent 1px 3px)`). It shows the kind (Inter 12 px, muted, sentence case), the serif name and a rate pill ("8.50% a year").
  - **Inset plate:** `#0D0D10`, radius 12 px, with inner shadows. It holds the mono total, the `InterestTicker` in emerald, and "Interest earned this month".
  - **Controls row:** the seal state, then a 48 px chevron button (`aria-expanded`, `aria-label` "Show what's inside {name}") that toggles the drawer.
  - **Drawer:** `AnimatePresence` height auto with `springs.soft`, one open at a time via `setOpenVault`. It holds a stacked 8 px bar plus one row per goal inside (shortName, saved) and "Free cash".

- [ ] **Step 2: Build `InterestTicker`.** A `<span class="font-mono tnum">` whose `textContent` is written every 1000 ms by `setInterval` through a ref: `formatMoney(interestThisMonthCents(total, apy, new Date()), { decimals: 6, sign: true })`. It never calls `setState` and clears the interval on unmount.

- [ ] **Step 3: Build `WaxSeal` and the seal and unseal flows.**
  - **`WaxSeal`:** a 56 px gold disc (`radial-gradient(circle at 35% 30%, #F0D77A, #D4AF37 45%, #8C6F12)`) with a serif italic "ff" in `#3A2C05`, and `aria-label="Sealed"`.
  - **Mount animation:** scale 1.5→1 and rotate −14°→−8° with `springs.bouncy`, plus a one-shot ring burst (a circle scaling to 1.8 while fading out).
  - **Unsealed vaults** show a "Seal vault" button that calls `sealVault`. The header Safe-to-Spend rolls down.

- [ ] **Step 4: Build `HoldToBreak`.**
  - **Start:** pointerdown, or keydown Space/Enter without repeat, animates progress 0→1 linearly over `durationMs` on an SVG ring (`pathLength`). It reaches `onComplete` → `unsealVault`.
  - **Early release:** pointerup, pointerleave, keyup or blur springs the progress back to 0 (`springs.snappy`).
  - Label: "Hold to break seal".
  - **Reduced motion:** the ring still fills (it carries information) but there is no spring-back overshoot.

- [ ] **Step 5: Verify.** Run `npm test`, `npm run build` and the screenshots. In Playwright:
  - Read the Money Market Fund ticker text, wait 1.2 s, and expect a different value.
  - Click "Seal vault" on Money Market Fund; expect Safe-to-Spend `Rs 480,000` → `Rs 405,000`.
  - Hold the mouse on Treasury Bill Ladder's "Hold to break seal" for 2.2 s; expect "Seal vault" to appear there and Safe-to-Spend to read `Rs 805,000`.

- [ ] **Step 6: Commit and push.** Message: `feat: add vaults wall with live interest tickers and press-to-break seals`

---

### Task 8: Fractal noise, spotlight borders, staggered entrance and final pass

**Files:**
- Create: `src/components/effects/NoiseOverlay.tsx`
- Modify: `src/components/ui/Card.tsx`, `src/App.tsx`, `src/index.css`, `scripts/shoot.mjs`, `README.md`

**Interfaces:**
- Consumes: everything above. Produces no new APIs.

- [ ] **Step 1: Build `NoiseOverlay`.** A `fixed inset-0 pointer-events-none z-[100] opacity-[0.03]` `<svg aria-hidden>` with `<feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="3" stitchTiles="stitch">` applied to a full-size rect. Mount it once in `App`.

- [ ] **Step 2: Add the spotlight to `Card`.**
  - `onPointerMove` writes `--x`/`--y` CSS variables on the element (no React state).
  - A `::before` layer with `radial-gradient(260px circle at var(--x) var(--y), rgb(212 175 55 / .7), transparent 70%)` is masked to the 1 px border (`mask-composite: exclude`), plus a faint 4% inner wash.
  - It fades in on hover and is disabled under `@media (hover: none)`.

- [ ] **Step 3: Add the single orchestrated entrance.**
  - The root `motion.main` uses variants `hidden → show` with `transition: { staggerChildren: 0.06 }`, covering only what is above the fold on load: header, hero figures row, chart (its line draws as the last beat) and the first row of goal cards.
  - Each staggered child fades and lifts from `y: 20` with `ease: [0.16, 1, 0.3, 1]` over 0.9 s.
  - Nothing below the fold gets a scroll-reveal. Delete any `whileInView` added in earlier tasks except `SegmentedProgress`'s first-view fill.
  - Under reduced motion, everything appears without movement.

- [ ] **Step 4: Run the full responsive pass.**
  - Add a 768 px capture (`tablet-768.png`) to `shoot.mjs`. Make it assert `document.documentElement.scrollWidth <= innerWidth` at each width and exit 1 if not.
  - Run it, then fix any horizontal overflow, clipped text or overlap. `Rs 7,947,000` must stay on one line at every width.

- [ ] **Step 5: Update `README.md`.** Cover:
  - What Fluff Fund is, with amounts in Sri Lankan rupees.
  - The feature list and the commands.
  - "Data stays in this browser (localStorage key `fluff-fund/state@1`)".
  - That "Reset demo data" restores the seed.

- [ ] **Step 6: Verify.** Run `npm test`, `npm run build` and `node scripts/shoot.mjs /tmp/ff-shots`. Expected: exit 0, no console errors, and no overflow at 390, 768 or 1440 px.

- [ ] **Step 7: Commit and push.** Message: `style: apply fractal noise texture, spotlight hover borders, and staggered animations`
