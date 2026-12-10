# Fluff Fund Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build Fluff Fund, a single-page, client-only personal-finance showcase for saving toward purchases, in Sri Lankan rupees, at Awwwards Site-of-the-Day craft.

**Architecture:**
- All money math lives in pure TypeScript modules under `src/lib/`. They work in integer cents (LKR minor units) and are unit-tested with Vitest.
- A single Zustand store holds the persisted `AppState` plus UI state, and exposes a memoised `useModel()` that every component reads. That keeps numbers identical everywhere.
- Components are React + Tailwind v4. Charts are hand-built SVG.
- Motion is split three ways (spec §3 and §7): GSAP with `@gsap/react` runs the intro, the opening timeline and everything tied to scroll; Locomotive Scroll gives smooth scrolling and parallax; Framer Motion answers the person's actions.
- Two themes, dark and light, come from CSS variables. Components never hard-code a colour.
- The build must conform to WCAG 2.2 AA (spec §7; findings in `docs/design/accessibility-audit.md`).

**Tech Stack:**
- React 19, Vite 8, TypeScript (strict), Tailwind CSS 4 (`@tailwindcss/vite`).
- framer-motion 15, zustand 5, lucide-react, Vitest 5.
- gsap 3.15 with @gsap/react 2.1 (ScrollTrigger, SplitText, DrawSVGPlugin and CustomEase ship in the public package), and locomotive-scroll 5.1 (built on Lenis 1.3).
- axe-core (dev dependency) for automated accessibility scans.
- Fontsource: `@fontsource/instrument-serif`, `@fontsource-variable/inter`, `@fontsource-variable/jetbrains-mono`.

**Spec:** `docs/superpowers/specs/2026-12-10-fluff-fund-design.md`. Read §3 (palette, themes, formatting, labels and copy rules), §4 (the money model) and §7 (motion and accessibility) before any task.

**Visual reference:** `docs/design/canvas-main.dc.html` (the "Desktop — dark" artboard, which also has a working theme toggle) and `docs/design/canvas-light.dc.html` (the same page imported with `theme="light"`), the approved design comp in a canvas format. Port its *look* (spacing, type sizes, copy, card anatomy) and its accessibility markup (skip link, hidden headings, hidden name suffixes, live regions, the seal confirm). Do not port its code. Open it in a text editor; it is not runnable here.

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

**Palette and themes (exact; spec §3)**

Every colour is a CSS variable: `:root` holds the dark values and `[data-theme="light"]` the light ones.

| Variable | Dark | Light | Use |
|---|---|---|---|
| `--canvas` | `#0A0A0C` | `#EFEFF2` | page background |
| `--surface` | `#121215` | `#FFFFFF` | cards, drawer |
| `--ink` | `#F4F4F6` | `#0A0A0C` | primary text |
| `--muted` | `#8A8F98` | `#5D626C` | secondary text |
| `--fg` | `#FFFFFF` | `#0A0A0C` | hairlines and tints, only at an alpha: `border-fg/8`, `bg-fg/5` |
| `--control` | `#6E737C` | `#767B85` | borders that must reach 3:1: form fields, selected pills, state-carrying outline buttons |
| `--accent` | `#FF7A1A` | `#B93D0A` | orange marks and text: progress, stars, Primary Focus label, chart line, focus rings |
| `--accent-fill` | `#FF7A1A` | `#FF7A1A` | large orange fills: "New goal", "Mark purchased", surplus segment, wax seals |
| `--on-accent` | `#0A0A0C` | `#0A0A0C` | text on `--accent-fill` |
| `--growth` | `#14B8A6` | `#0F766E` | teal, growth only: interest, "days sooner", positive deltas |
| `--growth-soft` | `rgb(20 184 166 / .12)` | `rgb(15 118 110 / .10)` | teal chip background |
| `--glass` | `rgb(255 255 255 / .05)` | `rgb(255 255 255 / .72)` | header and tooltips, with `backdrop-blur-md` |
| `--glow` | `rgb(255 255 255 / .055)` | `transparent` | card top-edge glow |
| `--plate` | `#0D0D10` | `#F4F4F6` | vault inset plates |
| `--plate-shadow` | `inset 0 1px 0 rgb(0 0 0 / .6), inset 0 -1px 0 rgb(255 255 255 / .05)` | `inset 0 1px 2px rgb(10 10 12 / .06), inset 0 0 0 1px rgb(10 10 12 / .05)` | plate depth |
| `--shade-base` | `#1C1C20` | `#FFFFFF` | goal shades: `color-mix(in srgb, var(--accent) {100,72,50,34,22,14,10,8}%, var(--shade-base))` |
| `--scrim` | `rgb(0 0 0 / .6)` | `rgb(10 10 12 / .3)` | drawer backdrop |

- Card: `bg-surface`, `1px solid` `--fg` at 8%, and `radial-gradient(120% 55% at 50% 0%, var(--glow), transparent 60%)`.
- Wax seal: `radial-gradient(circle at 35% 30%, #FFB27A, var(--accent-fill) 45%, #A3410A)` with a serif italic "ff" in `#3D1503`.
- **Theme choice:** the first visit follows `prefers-color-scheme`. The header toggle stores the choice under `fluff-fund/theme`, separate from app state, so Reset leaves it alone. An inline script in `index.html` sets `data-theme` before first paint. Colours cross-fade over 400 ms on a switch, instantly under reduced motion. `color-scheme` follows the theme.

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

**Motion** (spec §7)
- Three libraries, one rule. GSAP (through `useGSAP`) owns the intro, the opening timeline and every scroll-linked effect. Locomotive Scroll owns smooth scrolling and `data-scroll-speed` parallax. Framer Motion owns responses to the person's actions. Two libraries never animate the same property of the same element: GSAP moves a wrapper, Framer Motion the element inside it.
- One ease everywhere, `[0.16, 1, 0.3, 1]`: `CustomEase` `fluff` in GSAP, `EASE_OUT_EXPO` in Framer Motion. One stagger, 0.06 s.
- Every GSAP effect is created inside `gsap.matchMedia()` under `(prefers-reduced-motion: no-preference)`. Under `reduce`, Locomotive is not created and everything renders in its final state. `MotionConfig reducedMotion="user"` wraps the app.
- No pinned sections, no scroll-jacking beyond Lenis smoothing, no motion on a figure while it updates, nothing that flashes more than three times a second.

**Accessibility: WCAG 2.2 AA** (spec §7, in both themes)
- Touch targets are ≥ 44 px; nothing interactive is under 24 px.
- Every control is a real `<button>`/`<a>`/`<input>` with a visible orange focus ring (`focus-visible:outline-2 outline-offset-3 outline-accent`).
- Landmarks `header`/`nav`/`main`/`footer`, a "Skip to content" link first, one hidden `h1` "Fluff Fund", an `h2` per section and `h3` per card.
- Accessible names start with the visible text; extra context goes in a hidden suffix (`<span class="sr-only"> to Leica Q3</span>`), not an `aria-label` that replaces it.
- No timed keystrokes, no required dragging, nothing the person must act on that vanishes on a timer, and an Undo for every change to saved data.
- `scroll-padding-top: 104px` and, below `md`, `scroll-padding-bottom: 96px`, so the sticky header, nav pill and toast never hide focus.
- A single polite live region (`Announcer`, Task 3) speaks deposits, redirects, seals and theme changes.
- Live figures stop when the person presses "Pause live figures" (`ui.livePaused`, Task 2).
- The layout must work from 320 px to 1440+ px and at 400% zoom without horizontal scrolling.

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
5. **Motion over content.** With reduced motion on, nothing is left at `opacity: 0` or clipped; with the drawer open the wheel scrolls the drawer, not the page; focus never lands under the intro curtain or behind the sticky header. Checks: Task 8, Step 8 (`shoot.mjs` reduced-motion, drawer-wheel and focus-visibility assertions). The zero-rate flat projection stays covered by Task 3's `flat projection when no goal has a rate`.

---

### Task 1: Project scaffold, design tokens and typography

**Files:**
- Create: `.gitignore`, `package.json`, `index.html`, `vite.config.ts`, `tsconfig.json`, `src/vite-env.d.ts`, `src/main.tsx`, `src/App.tsx`, `src/index.css`, `src/lib/money.ts`, `src/lib/money.test.ts`, `src/lib/dates.ts`, `src/lib/dates.test.ts`, `src/lib/theme.ts`, `src/lib/theme.test.ts`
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
  - `type Theme = 'dark' | 'light'`, `THEME_STORAGE_KEY = 'fluff-fund/theme'`, `resolveInitialTheme(stored: string | null, prefersDark: boolean): Theme`
  - Tailwind colour utilities from the palette variables: `canvas`, `surface`, `ink`, `muted`, `fg` (always with an alpha), `control`, `accent`, `accent-fill`, `on-accent`, `growth`, `growth-soft`, `glass`, `plate`, `scrim`; plus `font-serif`, `font-sans`, `font-mono` and an `sr-only` utility (Tailwind's built-in)

- [ ] **Step 1: Write `.gitignore` first.** It holds `node_modules/`, `dist/`, `.env*`, `.DS_Store`, `coverage/`, `*.log`, `.vite/`, `.idea/` and `.vscode/`. Write it before any `npm install`.

- [ ] **Step 2: Create the project by hand** (no interactive scaffolder).
  - `package.json`: `"type": "module"`, `"private": true`, `"name": "fluff-fund"`.
  - Scripts: `"dev": "vite"`, `"build": "tsc --noEmit && vite build"`, `"preview": "vite preview"`, `"test": "vitest run"`.
  - Install deps: `react react-dom framer-motion gsap @gsap/react locomotive-scroll zustand lucide-react @fontsource/instrument-serif @fontsource-variable/inter @fontsource-variable/jetbrains-mono`.
  - Install devDeps: `vite @vitejs/plugin-react tailwindcss @tailwindcss/vite typescript vitest @types/react @types/react-dom axe-core`. If a peer-dependency conflict appears, pick the newest mutually compatible versions and note them in the commit body.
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
// theme.test.ts
expect(resolveInitialTheme('light', true)).toBe('light');
expect(resolveInitialTheme('dark', false)).toBe('dark');
expect(resolveInitialTheme(null, true)).toBe('dark');
expect(resolveInitialTheme(null, false)).toBe('light');
expect(resolveInitialTheme('sepia', false)).toBe('light');
```

- [ ] **Step 4: Run `npm test`.** Expected: FAIL (modules not found).

- [ ] **Step 5: Implement `src/lib/money.ts` and `src/lib/dates.ts`.**
  - Grouping comes from `Intl.NumberFormat('en-US')`.
  - `formatCompact`: at ≥ Rs 1,000,000 show millions with one decimal, dropping a trailing `.0`; otherwise round to whole thousands with `k`.
  - Dates: build day-first strings from a fixed `['Jan', …, 'Dec']` array and `getDate()`/`getFullYear()`. Do not use `toLocaleDateString('en-GB')`: current ICU abbreviates September as "Sept". `formatLongDate` may use `toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })`.

- [ ] **Step 6: Run `npm test`.** Expected: all pass.

- [ ] **Step 7: Set up tokens, fonts and the shell.**
  - `src/index.css`: `@import "tailwindcss";` then an `@theme` block defining:
    - Colours: put every palette variable on `:root` (dark values, `color-scheme: dark`) and `[data-theme="light"]` (light values, `color-scheme: light`). Map them in `@theme inline`: `--color-canvas: var(--canvas)` and so on for each utility listed under Interfaces. Do not use Tailwind's `white`/`black` alphas for UI; use `fg`.
    - `html` transitions `background-color` and `color` over 400 ms, none under `prefers-reduced-motion: reduce`. `html { scroll-padding-top: 104px }`, and below `md` `scroll-padding-bottom: 96px`.
    - Fonts: `--font-serif: "Instrument Serif", Georgia, serif`, `--font-sans: "Inter Variable", system-ui, sans-serif`, `--font-mono: "JetBrains Mono Variable", ui-monospace, monospace`.
    - `--ease-out-expo: cubic-bezier(0.16, 1, 0.3, 1)`.
  - `body` is `bg-canvas text-ink font-sans antialiased`.
  - Add a `.tnum { font-variant-numeric: tabular-nums }` utility. Apply it with `font-mono` on every figure.
  - `main.tsx` imports `@fontsource/instrument-serif/400.css`, `@fontsource/instrument-serif/400-italic.css`, `@fontsource-variable/inter`, `@fontsource-variable/jetbrains-mono` and `./index.css`.
  - `App.tsx` renders only the brand lockup, centered on the canvas: "Fluff Fund" in italic serif, with `PRIVATE RESERVE // 01` underneath in 9 px mono, `tracking-[0.24em]`, muted. `index.html`: `<html lang="en">`, title `Fluff Fund — a private reserve`, and this inline script in `<head>` before any stylesheet, mirroring `resolveInitialTheme`:
    ```html
    <script>(function(){var t=null;try{t=localStorage.getItem('fluff-fund/theme')}catch(e){}var d=t==='light'||t==='dark'?t:(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.documentElement.dataset.theme=d})()</script>
    ```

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
- `UiState`: `{ drawer: { open: boolean; tab: 'allocate' | 'new'; focusGoalId: string | null }; openVaultId: string | null; highlightGoalId: string | null; livePaused: boolean; announcement: string }`. Initial `openVaultId` is `'fixed-deposit'`, `livePaused` is `false`, `announcement` is `''`.
- `Toast`: `{ id: string; text: string; undo?: AppState }`. `undo` is the `data` from just before the action; a toast that has it stays until dismissed or replaced. At most 3 toasts are kept.

Actions:
- `quickFund(goalId: string, cents: Cents): boolean`. On success pushes the undoable toast "Added `{formatMoney(amount)}` to `{shortName}`."
- `setPrimary(goalId: string | null): void`. Ignored for funded goals; passing the current primary clears it.
- `setAllocation(goalId: string, cents: Cents): Cents`. Returns the clamped value.
- `restoreAllocations(snapshot: Record<string, Cents>): void`
- `addGoal(input: NewGoalInput): string | null`
  - Returns `null` at 8 active goals.
  - The starting amount is deposited through `planDeposit`/`applyDeposit`.
  - The allocation is clamped to the leftover.
  - Sets `ui.highlightGoalId`.
- `deleteGoal(id: string): void`. Saved money returns to its vault's free cash; pushes the undoable toast "`{shortName}` deleted."
- `markPurchased(id: string): void`. The saved money leaves the system; pushes the undoable toast "`{shortName}` purchased."
- `toggleRedirect(itemId: string): boolean`
  - Turning a redirect on with no primary returns `false`.
  - Turning it off when `surplus < allocated` runs `trimAllocations` and pushes "Allocations trimmed to fit your surplus".
- `sealVault(id: string)`, `unsealVault(id: string)`
- `resetDemo(): void`
- `openDrawer(tab: 'allocate' | 'new', focusGoalId?: string)`, `closeDrawer()`, `setDrawerTab(tab)`
- `setOpenVault(id: string | null)`, `clearHighlight()`
- `pushToast(text: string, undo?: AppState)`, `dismissToast(id: string)`, `undoToast(id: string)` (restores `undo` as `data` and removes the toast)
- `setLivePaused(paused: boolean)`, `announce(text: string)` (sets `ui.announcement`; the `Announcer` speaks it)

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
test('quickFund pushes an undoable toast', () => {
  const before = st.getState().data; expect(st.getState().quickFund('leica', 5000000)).toBe(true);
  const t = st.getState().toasts.at(-1)!; expect(t.text).toBe(`Added ${formatMoney(5000000)} to Leica Q3.`); expect(t.undo).toBe(before);
  st.getState().undoToast(t.id); expect(st.getState().data).toBe(before); expect(st.getState().toasts.find(x => x.id === t.id)).toBeUndefined(); });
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
  - Motion and hooks: `src/motion/springs.ts`, `src/motion/gsap.ts`, `src/motion/SmoothScroll.tsx`, `src/motion/opening.ts`, `src/hooks/useActiveSection.ts`, `src/hooks/useTheme.ts`
  - Shared UI: `src/components/ui/Card.tsx`, `src/components/ui/SectionHeader.tsx`, `src/components/ui/Odometer.tsx`, `src/components/ui/Announcer.tsx`, `src/components/ui/SkipLink.tsx`
  - Header: `src/components/header/Header.tsx`, `src/components/header/NavPill.tsx`, `src/components/header/SafeToSpend.tsx`, `src/components/header/ThemeToggle.tsx`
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
  - `<Card radius?: 'hero' | 'card' | 'vault'; className?; children>`: the surface, border, top-edge glow and radius (32/24/20 px). Task 9 adds the spotlight.
  - `<SectionHeader id: string; title: string; intro: string />`
  - `<Odometer value: string; ariaLabel: string; className?: string />`
  - Section ids: `overview`, `targets`, `cashflow`, `vaults`; each section is `aria-labelledby` its `h2` (`{id}-title`).
  - `src/motion/gsap.ts`: registers `ScrollTrigger`, `SplitText`, `DrawSVGPlugin`, `CustomEase` and `useGSAP` once, creates `CustomEase` `fluff` = `"0.16,1,0.3,1"`, and re-exports `gsap`, `ScrollTrigger`, `SplitText`, `useGSAP`. Components import GSAP only from here.
  - `<SmoothScrollProvider>` and `useSmoothScroll(): { scrollTo(target: string | HTMLElement | number, opts?: { offset?: number; duration?: number; immediate?: boolean }): void; stop(): void; start(): void }`
  - `useOpening`: a zustand store `{ revealed: boolean; reveal(): void }`. Odometers and first-view fills wait for `revealed`.
  - `useTheme(): { theme: Theme; toggle(): void }`, `<ThemeToggle />`, `<Announcer />` (renders `ui.announcement` in an `sr-only` `aria-live="polite"` region), `<SkipLink />`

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

- [ ] **Step 5: Set up the motion layer.**
  - **`gsap.ts`** as in Interfaces. Call `gsap.ticker.lagSmoothing(0)` once.
  - **`SmoothScrollProvider`:** import `locomotive-scroll/dist/locomotive-scroll.css`. Inside a `gsap.matchMedia()` condition `(prefers-reduced-motion: no-preference)`, create:
    ```ts
    new LocomotiveScroll({
      lenisOptions: { lerp: 0.1, smoothWheel: true },
      scrollCallback: () => ScrollTrigger.update(),
      initCustomTicker: (render) => gsap.ticker.add(render),
      destroyCustomTicker: (render) => gsap.ticker.remove(render),
    });
    ```
    Destroy it when the condition reverts or on unmount. `scrollTo` uses the instance when it exists (default `offset: -96`, `duration: 1.2`) and otherwise falls back to `element.scrollIntoView()` or `window.scrollTo` without smoothing. `stop`/`start` are no-ops without an instance.
  - **`useTheme`:** reads `document.documentElement.dataset.theme`; `toggle()` flips it, writes `THEME_STORAGE_KEY` (inside `try`), and calls `announce('Light theme on')` or `announce('Dark theme on')`. While nothing is stored, it follows `matchMedia('(prefers-color-scheme: dark)')` changes.

- [ ] **Step 6: Build the shared UI pieces.**
  - **`Odometer`:** each digit sits in an `inline-block w-[0.56em] h-[1.05em]` slot with `overflow-y: clip` (never clip horizontally, so user letter-spacing cannot cut digits; WCAG 1.4.12), holding a 0–9 column. The column is a `motion.span` that animates `y` to `-(1.05 × digit)em` with `springs.soft` and a 0.06 s per-slot delay. It starts at 0 and rolls once `useOpening().revealed` is true; after that it re-rolls on every change. Non-digits are static, with commas at `w-[0.22em]`. The whole thing has `aria-label` set and the slots are `aria-hidden`.
  - **`Card`:** `bg-surface`, a `border-fg/8` hairline, and the `var(--glow)` top glow from the palette notes.
  - **`SectionHeader`:**
    - An `h2` serif title (`id="{id}-title"`), `text-[44px] md:text-[72px]`, upright, no index number and no italic accent word, `tabIndex={-1}` so nav clicks can move focus to it. It carries `data-anim="title"`; its wrapper carries `data-scroll data-scroll-speed="0.04"`, a slight Locomotive parallax (inert when Locomotive is not created).
    - Beside it, a right-side intro paragraph in muted Inter, 14 px, `max-w-[360px]`, left-aligned.
    - Underneath, a hairline `border-line` rule.
    - Copy comes from the canvas comp. The intro paragraph carries `data-anim="intro"`.
  - **`SkipLink`:** "Skip to content", `sr-only` until focused, then a pill at top-left in `bg-accent-fill text-on-accent`; it targets `#main` (`tabIndex={-1}`).
  - **`Announcer`:** as in Interfaces; mounted once in `App`.

- [ ] **Step 7: Build the header** (spec §5.1).
  - Sticky at `top-4`, `bg-glass backdrop-blur-md border-fg/8`. A ScrollTrigger (`start: 80`) toggles `data-compact` on it; CSS transitions padding 12→8 px and raises the glass opacity a little.
  - **Brand lockup:** "Fluff Fund" in italic serif, 27 px, with `PRIVATE RESERVE // 01` underneath (9 px mono, tracked, muted).
  - **`NavPill`:**
    - Tabs: `Overview`, `Purchase Targets`, `Cashflow`, `Vaults`, as links with `aria-current="true"` on the active one. The active pill is a `motion.span layoutId="nav-pill"` with `bg-fg/10` and a 1 px inset ring in `--control` (a tint alone is ~1.3:1; WCAG 1.4.11).
    - Each label is magnetic: it offsets toward the pointer by (dx × 0.18, dy × 0.25), clamped to ±6 px, and springs back on leave with `springs.snappy`.
    - `useActiveSection(ids)` creates one ScrollTrigger per section (`start: 'top 50%'`, `end: 'bottom 50%'`, `onToggle` sets the active id).
    - Clicking a tab calls `scrollTo('#' + id)` from `useSmoothScroll`, then focuses the section's `h2` with `preventScroll: true`.
    - Below `md` it renders as a fixed floating pill at the bottom (`bottom-4`, centered), and the header shows brand, Safe-to-Spend and a 44 px "+" button only.
  - **`SafeToSpend`:** a 6 px teal dot (`aria-hidden`) with a 1.6 s opacity pulse that stops while `ui.livePaused` is true, the label "Safe to spend" (sentence case), and the value in a mono `Odometer`.
  - **`ThemeToggle`:** a 44 px round button with a lucide `Sun` (in dark) or `Moon` (in light) icon and `aria-label` "Switch to light theme" / "Switch to dark theme".
  - **"New goal":** a `bg-accent-fill text-on-accent` pill button that calls `openDrawer('new')`.

- [ ] **Step 8: Build `HeroCard`** (spec §5.2): one full-width `Card radius="hero"` inside `<section id="overview" aria-labelledby="overview-title">` with a hidden `<h2 id="overview-title">Overview</h2>`. Top to bottom:
  1. **Figures row (`flex justify-between items-end flex-wrap`):**
     - Left: the label "Total allocated capital" (Inter 13 px, muted, sentence case), then the serif `Odometer` at `clamp(40px, 8vw, 112px)` (fits 320 px), prefixed by a 0.4em muted `Rs`. The labels carry `data-anim="hero-label"`.
     - Right, right-aligned: "Monthly savings velocity", then a 52 px serif value with a muted " a month".
     - Under the velocity, a teal text line: "Rs 30,821 a month goes to Leica Q3", or "Star a goal to put the leftover to work".
  2. **The full-width `VelocityChart`.**
  3. **Stat row:** three columns separated by hairlines.
     - Next to fund: name + date.
     - Goals funded: "0 of 5".
     - Interest this month: `formatMoney(Σ interestThisMonthCents, { decimals: 6, sign: true })` in teal, refreshed every 1 s by a `setInterval` writing to a ref, not React state, and frozen while `ui.livePaused`.
     - Beside it, a 44 px outline button (`border-control`) with a lucide `Pause`/`Play` icon reading "Pause live figures" / "Resume live figures", calling `setLivePaused` (WCAG 2.2.2). It pauses every ticker, the pulse and the shimmer.
  - **Parallax:** the figures row's wrapper carries `data-scroll data-scroll-speed="0.1"` (flip the sign if it leads instead of trails; tune so it lags about 40 px across the hero) and a `useGSAP` scrub fades it 1→0.5 from `top top` to `bottom top`, inside the reduced-motion `matchMedia` condition.

- [ ] **Step 9: Build `VelocityChart`.**
  - **SVG:** `viewBox="0 0 1000 300"`, `preserveAspectRatio="none"`, 300 px tall at `lg` and 220 px on mobile.
    - The area path is `fill-accent` at 0.06 opacity, with `data-anim="curve-area"`.
    - The line is a `motion.path`, `stroke-accent`, 2.2 stroke, `vector-effect="non-scaling-stroke"`, `data-anim="curve-line"`. It renders fully drawn here (Task 8 draws it in during the opening). It morphs `d` with `springs.soft` when the model changes (the constant sample count makes the paths interpolable).
  - **Overlays, in HTML at % positions:**
    - Y-axis: `yMin = floor(P0 × 0.85 / 50000000) × 50000000`, `yMax = ceil(Pend × 1.08 / 50000000) × 50000000`.
    - 3 dashed gridlines with `formatCompact` labels.
    - Month labels every 3 months (`formatMonthLabel`).
    - 11 px ring markers (`bg-surface`, 1.5 px `border-accent`) with shortName labels (Inter 11 px, muted), alternating above and below the marker. Each marker wrapper carries `data-anim="marker"` and `data-x` (its 0–1 position) for Task 8.
  - **Crosshair:**
    - Its x is a spring-driven motion value.
    - On pointer move, it snaps to a marker within 24 px, else to the nearest sample.
    - At rest it is pinned on the primary's marker (or 30% across with no primary).
    - A glass tooltip (`bg-glass backdrop-blur-md border border-fg/12 rounded-2xl`) shows the date (`formatDate`), the projected value and "`{label}` fully funded" when on a marker. It flips to the left side past 62% of the width. It stays while the pointer is anywhere over the chart and Esc hides it (WCAG 1.4.13).
  - **Input:** tap or drag scrubs with pointer events; dragging is never required. The chart container is `tabIndex={0}`, `role="group"`, with an `aria-label` summarising start value, end value and horizon, and `aria-describedby` pointing at a hidden help line ("Use the left and right arrow keys to step through goal milestones.") and a hidden `<ul>` of milestones ("Leica Q3 fully funded by 19 Feb 2027"). ←/→ step between markers and Home/End jump to the first and last; each step updates a hidden polite readout ("14 Sep 2027: Rs 9,644,160, Embody fully funded"). The SVG itself is `aria-hidden`.

- [ ] **Step 10: Compose the page and footer.**
  - **`App.tsx`:**
    - Wraps everything in `<MotionConfig reducedMotion="user">` and `<SmoothScrollProvider>`, with a centered `max-w-[1360px] px-5 md:px-10` container. Calls `useOpening.getState().reveal()` in a mount effect (Task 8 moves this into the opening timeline).
    - Order: `SkipLink`, `Announcer`, Header, then `<main id="main" tabIndex={-1}>` holding a hidden `<h1>Fluff Fund</h1>`, `#overview` (HeroCard), then `#targets` ("Purchase targets"), `#cashflow` ("Cashflow") and `#vaults` ("Vaults"). The last three are each a `SectionHeader` plus an empty 12-column grid that later tasks fill.
  - **`Footer` (spec §5.8):**
    - The serif line "A private reserve for things worth waiting for." and "Data stays in this browser."
    - The tagline carries `data-anim="footer-line"` for Task 8.
    - "Reset demo data" uses an inline confirm: the first click changes the label to "Click again to reset", which stays armed until focus leaves the button or Esc (no timer; WCAG 2.2.1).

- [ ] **Step 11: Write `scripts/shoot.mjs`.**
  - Usage: `node scripts/shoot.mjs <outDir> [url=http://localhost:4173]`.
  - It uses Playwright Chromium (preinstalled; `require('playwright')` works globally).
  - For each theme (`dark`, `light`, set with `addInitScript` writing `fluff-fund/theme`) it saves `desktop-1440-{theme}.png` (1440×900, full page) and `mobile-390-{theme}.png` (390×844, full page), both at `deviceScaleFactor: 1`, waiting 2500 ms after load.
  - **Accessibility scan:** in each theme it injects `axe-core/axe.min.js` (`page.addScriptTag({ path })`) and runs `axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })`, printing each violation's id, impact and first target.
  - **Reflow:** at 320×640 it asserts `document.documentElement.scrollWidth <= innerWidth`.
  - It prints console errors and page errors, and exits 1 if there are any errors, axe violations or overflow.

- [ ] **Step 12: Verify.**
  - Run `npm test` and `npm run build`.
  - Start `npx vite preview --port 4173 --strictPort` in the background, then run `node scripts/shoot.mjs /tmp/ff-shots`.
  - Expected:
    - Exit 0.
    - Screenshots in both themes show the header with "Rs 480,000", the hero with "Rs 7,947,000" on one line above the curve and its 5 markers, the three section headers, and the footer.
    - No horizontal overflow at 320 or 390 px, and zero axe violations in either theme.
    - Pressing Tab once from load focuses "Skip to content".
  - Stop the preview server.

- [ ] **Step 13: Commit and push.** Message: `feat: build bento layout, hero liquidity metric, and SVG velocity curve`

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
  - A category tag (Inter 12 px, sentence case, 1 px outline pill), plus the orange text "Primary focus" (`text-accent`) on the primary card.
  - A 44 px star toggle: `aria-pressed`, `aria-label` "Make {name} your Primary Focus", an accent-filled star when primary, disabled when funded.
  - Serif name in an `h3`: 52 px on the primary card, 30 px otherwise.
  - "Target" + mono price.
  - `SegmentedProgress`.
  - The saved amount (mono `Odometer`) and percentage.
  - The ETA block: date (`formatDate`) plus "in 2.3 mo", with the right side showing "Rs 70,821 a month" and, on the primary card, "Rs 40,000 plus Rs 30,821 leftover".
  - Quick-fund row, or the funded row.
  - **Grid placement:** `GoalGrid` sorts the primary first and applies `col-span-12 md:col-span-6 {LG_SPAN[n]}`. Cards are `motion.article layout` with `springs.soft` inside `LayoutGroup` + `AnimatePresence`, so removals collapse and the primary reorder animates. Each card sits in a plain `<div data-rise>` wrapper that carries the grid span; Task 8 animates the wrapper, Framer Motion the card.
  - **New-goal slot card:** dashed border, serif "Something worth waiting for", and "Add a purchase target". It opens `openDrawer('new')`.

- [ ] **Step 6: Build `SegmentedProgress({ progress: number; segments?: number })`.**
  - 20 pills, 10 px tall with a 3 px gap.
  - Filled pills are `bg-accent`. The leading partial pill fills to its fraction and carries a slow 2.4 s shimmer sweep: three sweeps after mount or a change, then still; none while `ui.livePaused` or under reduced motion (WCAG 2.2.2).
  - The fill animates from 0 with a 0.03 s per-segment stagger the first time the card enters the viewport (`useInView`, once), and only after `useOpening().revealed`.
  - The percentage is always shown as text beside the bar (WCAG 1.4.1).
  - `role="progressbar"` with `aria-valuenow`.

- [ ] **Step 7: Build `QuickFundButton({ goalId, cents })`** for `+ Rs 10,000` and `+ Rs 50,000`.
  - 44 px, mono. `whileTap={{ scale: 0.94 }}` with `springs.bouncy`.
  - Visible text "+ Rs 50,000" followed by `<span class="sr-only"> to {name}</span>`, so the accessible name starts with what is seen (WCAG 2.5.3).
  - On success, a ghost "+Rs 50,000" (the actual deposited amount, `aria-hidden`) floats up 30 px and fades in 1.1 s, in teal. It is keyed by a counter so repeated taps restart it.
  - Disabled when `planDeposit` returns null. The reason ("Not enough safe to spend." or "Already funded.") appears as visible muted text under the row, tied by `aria-describedby`.
  - On success it calls `announce("Added Rs 50,000 to Leica Q3. New ETA 19 February 2027.")` (`formatLongDate`).
  - On narrow cards the two buttons stack if they cannot fit side by side at 13 px.

- [ ] **Step 8: Build the menu, funded state and toasts.**
  - **`GoalMenu`:** a "More options for {name}" icon button (`aria-haspopup="menu"`, `aria-expanded`) opening a small glass popover (`role="menu"`, ↑/↓ move, focus to the first item, Esc closes and refocuses the button, outside clicks close) with "Adjust allocation" (`openDrawer('allocate', id)`) and "Delete goal". Delete uses the inline confirm "Confirm delete", which stays armed until focus leaves or Esc.
  - **Funded cards:** show "Fully funded" and a `bg-accent-fill text-on-accent` "Mark purchased" button with the same inline confirm. Its toast reads "Leica Q3 purchased." with Undo.
  - **Highlight:** when `ui.highlightGoalId` matches a card, it pulses an orange ring once, moves focus to the card's `h3` (`tabIndex={-1}`), and then calls `clearHighlight()`.
  - **`Toasts`:** bottom-center glass, newest only visible (the store keeps 3), above the mobile nav pill. A toast with `undo` shows an "Undo" button (`undoToast`) and a close button, and stays until dismissed or replaced. A toast without `undo` closes itself after 6 s, but never while hovered or focused. Animates in and out with `springs.snappy`. Toast text is also announced through `announce`.

- [ ] **Step 9: Verify.** Run `npm test`, `npm run build` and the screenshot routine from Task 3, Step 11.
  - Expected: five cards in the `[6,3,3,4,4]` + slot layout at 1440 px and a single column at 390 px.
  - Then, in the same Playwright session, click "+ Rs 50,000" on the Leica card and assert that the header's Safe-to-Spend text changes from `Rs 480,000` to `Rs 430,000`; click the toast's "Undo" and assert it reads `Rs 480,000` again.
  - Run the axe scan from `shoot.mjs`; expect zero violations in both themes.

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
  - The backdrop is `bg-scrim backdrop-blur-sm` and fades in. Clicking it closes the drawer. `AnimatePresence` handles the exit.
  - **Smooth scroll:** on open call `stop()` from `useSmoothScroll`, on close `start()`. The panel's scroll container has `data-lenis-prevent`, so the wheel scrolls the drawer, not the page.
  - It is labelled by its visible title (`aria-labelledby`) and has a 44 px close button. Focus moves to the first field or slider on open and back to the trigger on close.
  - Tabs: "Allocate surplus" and "New goal" as a `role="tablist"` (←/→ move between tabs), with a `layoutId` indicator plus a `--control` ring on the selected tab.
  - On open it snapshots the allocations. "Undo changes" calls `restoreAllocations(snapshot)`.

- [ ] **Step 7: Build `AllocateTab`.**
  - **Top meter:**
    - A segmented bar with each goal's allocation in the accent shades from the palette notes and the leftover hatched (`repeating-linear-gradient(135deg, var(--accent) 0 3px, transparent 3px 6px)`). The figures beside it carry the meaning in text.
    - Text: "Rs 208,000 of Rs 238,821 allocated".
    - Then "The leftover Rs 30,821 goes to Leica Q3, your Primary Focus", or "Unassigned. Star a goal to put it to work."
  - **One row per unfunded goal:** name, `AllocationSlider` (`maxCents = surplus`, `limitCents = maxAllocationCents`), a rolling mono "Months to purchase" `Odometer` (`monthsLabel`) and the ETA date.
  - When `focusGoalId` is set, that row scrolls into view, its slider takes focus and the row gets a 1.2 s orange ring.

- [ ] **Step 8: Build `AllocationSlider`** as custom markup (no native range styling).
  - **Track:** full width = `maxCents`, 44 px tall hit area. The fill is `bg-accent`, and the region from `limitCents` to `maxCents` is hatched and muted ("locked").
  - **Ticks:** 11 tick marks at 0–100%. When the value crosses a tick, that tick flashes orange, scales to 1.6 and springs back, and `navigator.vibrate?.(4)` fires.
  - **Thumb:** 24 px, `bg-surface` with a 2 px `--accent` ring and a soft shadow.
  - **Tap or click** anywhere on the track sets the value there, clamped and snapped (no dragging required; WCAG 2.5.7).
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
  - Every input has a visible `<label>` and a `--control` border (3:1). Errors come from `validateNewGoal`, appear under their fields as text that says how to fix them, are tied with `aria-describedby`, set `aria-invalid`, and on submit focus moves to the first invalid field.
  - Category chips are a `role="radiogroup"`; the selected chip has a `--control` ring as well as its fill.
  - **Submit:** the button reads "Add goal". On valid submit: `addGoal` → `closeDrawer` → `scrollTo('#targets')`; the highlight then focuses the new card's heading.
  - At 8 goals the form shows the `form` error and "Add goal" is disabled.

- [ ] **Step 10: Verify.** Run `npm test`, `npm run build` and the screenshots. In Playwright:
  - Click "New goal"; expect a dialog visible with its "New goal" tab selected.
  - Fill in Name "Fellow Ode", Target "95000" and click "Add goal"; expect a card titled "Fellow Ode".
  - Reopen on "Allocate surplus" and press End on the Tokyo slider; expect its `aria-valuenow` to equal its `aria-valuemax`.
  - Press Tab repeatedly inside the drawer; expect focus to stay inside it, and Esc to close it and refocus "New goal".
  - With the drawer open, dispatch a wheel event over the panel; expect the panel's `scrollTop` to change and `window.scrollY` not to.
  - Click 25% along the Tokyo track; expect `aria-valuenow` to change without a drag.
  - Save a screenshot with the drawer open at 1440 and 390 in both themes, and run the axe scan with the drawer open.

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
  - **Filter pills:** "All 14", "Recurring 8" and "Impulse 6" (Inter, sentence case), as buttons with `aria-pressed`, a `layoutId` indicator and a `--control` ring on the selected one; its count uses ink, not muted (muted on the tint is 4.4:1).
  - **Rows:** a `<ul>` with one `<li>` per transaction, each a `64px | 1fr | 120px | 176px` grid.
    - Date (mono, `formatShortDate`).
    - Merchant (Inter 14 px, medium), with the note and a small outline tag ("Monthly" or "One-off") on a second line, separated by spacing, not a `·`.
    - Amount (mono, 2 decimals, right-aligned).
    - Action.
    - Rows animate with `AnimatePresence` + `layout`.
  - **Action:**
    - A "Redirect" button followed by a teal preview "15 days" from `daysFaster`, worded with `formatDays` (Spotify reads "1 day"), then `<span class="sr-only"> sooner: {merchant}, {amount}</span>`.
    - Redirected rows show strikethrough at 45% opacity and a teal "15 days sooner, undo" chip button (`bg-growth-soft text-growth`) with a hidden suffix " redirect of {merchant}". Never an `aria-label` that drops the visible text.
    - Each toggle calls `announce` ("Fitness club redirected. Leica Q3 is 15 days sooner.").
    - With no primary, the action reads "Set a Primary Focus first" and is disabled.
  - **Footer:** "Redirecting Rs 18,500 a month and Rs 42,000 once brings Leica Q3 29 days sooner." The figure is the primary's days with no redirects minus its days now. With nothing redirected, it reads "Redirect a leak to bring Leica Q3 closer."
  - **Mobile:** below `md` each row becomes two lines (merchant and amount, then the action).

- [ ] **Step 7: Build `SurplusSplit`** (spec §5.6) with `Card radius="card"`, `lg:col-span-5`.
  - Serif "Surplus split" with the mono surplus and "a month".
  - **Income bar:** Fixed / Discretionary / Surplus (`bg-accent-fill text-on-accent`) segments, with flex-grow animated by `springs.soft`. Each segment's inner fill carries `data-anim="income-seg"`.
  - **Funnel:** an SVG trapezoid (`viewBox 0 0 100 40`, `preserveAspectRatio="none"`, `aria-hidden`) from the surplus segment's x-range down to the full width, at 10% accent, with a dashed edge, and `data-anim="funnel"`.
  - **Split bar:** goal allocations in the accent shades and the leftover hatched, with the same shades as the drawer; inner fills carry `data-anim="split-seg"`.
  - **Legend rows:** a `<ul>`; swatch (`aria-hidden`), name ("Leica Q3", "Tokyo", …, "Leftover for Leica Q3" or "Unassigned"), mono amount and % of surplus. The bars are `aria-hidden`; the legend carries the numbers.
  - **Disclosure:** "Fixed costs breakdown" lists `profile.fixedBreakdown`.
  - **Button:** "Adjust allocation" calls `openDrawer('allocate')`.

- [ ] **Step 8: Verify.** Run `npm test`, `npm run build` and the screenshots. In Playwright:
  - Click Redirect on "Fitness club"; expect the Leica card's ETA text to change.
  - Reload the page; expect the row still redirected (persistence).
  - Then clear `localStorage` and reload; expect "Rs 480,000" in the header again.
  - Run the axe scan in both themes; expect zero violations.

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
  - **Wrapper:** each box sits in a plain `<div data-rise>` carrying its grid span, for Task 8.
  - **Face:** a brushed overlay (`repeating-linear-gradient(90deg, color-mix(in srgb, var(--fg) 1.2%, transparent) 0 1px, transparent 1px 3px)`). It shows the kind (Inter 12 px, muted, sentence case), the serif name and a rate pill ("8.50% a year").
  - **Inset plate:** `bg-plate` with `var(--plate-shadow)`, radius 12 px. It holds the mono total, the `InterestTicker` in teal, and "Interest earned this month".
  - **Controls row:** the seal state, then a 48 px chevron button (`aria-expanded`, `aria-controls`, `aria-label` "Show what's inside {name}") that toggles the drawer.
  - **Drawer:** `AnimatePresence` height auto with `springs.soft`, one open at a time via `setOpenVault`. It holds a stacked 8 px bar plus one row per goal inside (shortName, saved) and "Free cash".

- [ ] **Step 2: Build `InterestTicker`.** A `<span class="font-mono tnum">` whose `textContent` is written every 1000 ms by `setInterval` through a ref: `formatMoney(interestThisMonthCents(total, apy, new Date()), { decimals: 6, sign: true })`. It never calls `setState`, skips updates while `ui.livePaused` is true, and clears the interval on unmount. It is `aria-hidden` (a value that changes every second must not be announced); the plate's static total and an hourly-rounded `sr-only` "Interest this month: Rs 12,894" carry it for screen readers.

- [ ] **Step 3: Build `WaxSeal` and the seal and unseal flows.**
  - **`WaxSeal`:** a 56 px orange wax disc (the palette's seal gradient) with a serif italic "ff" in `#3D1503`, `role="img"` and `aria-label="Sealed"`, inside a plain `<span data-anim="seal">` wrapper that Task 8 animates.
  - **Stamp animation:** scale 1.5→1 and rotate −14°→−8° with `springs.bouncy`, plus a one-shot ring burst (a circle scaling to 1.8 while fading out). It plays only when the person seals the vault (`initial={false}` for seals present at first render; Task 8 stamps those on scroll).
  - **Unsealed vaults** show a "Seal vault" button (hidden suffix ": {name}") that calls `sealVault` and `announce("{name} sealed. Safe to spend is now Rs 405,000.")`. The header Safe-to-Spend rolls down.

- [ ] **Step 4: Build `HoldToBreak`.**
  - **Start:** pointerdown, or keydown Space/Enter without repeat, animates progress 0→1 linearly over `durationMs` on an SVG ring (`pathLength`). It reaches `onComplete` → `unsealVault`.
  - **Short press:** a pointerup before `durationMs` springs the ring back to 0 (`springs.snappy`) and opens the confirm. Pointerleave or blur while holding just springs back.
  - **Keyboard and the confirm (WCAG 2.1.1: no timed keystrokes):** Enter or Space opens an inline confirm in place of the button: a `role="group"` labelled "Break the seal on {name}?" with **Break seal** (`bg-accent-fill text-on-accent`, receives focus) and **Keep sealed** (`--control` border). Break seal → `onComplete`; Keep sealed or Esc closes it and returns focus to the hold button.
  - Label: "Hold to break seal" with a hidden suffix " on {name}".
  - `onComplete` also calls `announce("Seal broken on {name}. Its free cash is now safe to spend.")`.
  - **Reduced motion:** the ring still fills (it carries information) but there is no spring-back overshoot.

- [ ] **Step 5: Verify.** Run `npm test`, `npm run build` and the screenshots. In Playwright:
  - Read the Money Market Fund ticker text, wait 1.2 s, and expect a different value.
  - Click "Seal vault" on Money Market Fund; expect Safe-to-Spend `Rs 480,000` → `Rs 405,000`.
  - Hold the mouse on Treasury Bill Ladder's "Hold to break seal" for 2.2 s; expect "Seal vault" to appear there and Safe-to-Spend to read `Rs 805,000`.
  - Reload, focus that hold button and press Enter (no hold); expect "Break seal" to be focused, press Enter again, and expect `Rs 805,000`.
  - Press "Pause live figures"; read a ticker, wait 1.2 s, and expect the same value.
  - Run the axe scan in both themes; expect zero violations.

- [ ] **Step 6: Commit and push.** Message: `feat: add vaults wall with live interest tickers and press-to-break seals`

---

### Task 8: GSAP intro, opening timeline and scroll choreography

**Files:**
- Create: `src/lib/intro.ts`, `src/lib/intro.test.ts`, `src/motion/Intro.tsx`, `src/motion/useOpeningTimeline.ts`, `src/motion/useScrollMoments.ts`
- Modify: `src/App.tsx` (mount `Intro`, run the timeline, drop the mount-time `reveal()`), `scripts/shoot.mjs`

**Interfaces:**
- Consumes: `gsap`, `ScrollTrigger`, `SplitText`, `useGSAP`, `useSmoothScroll`, `useOpening` (Task 3); the `data-anim`, `data-rise` and `data-scroll` hooks from Tasks 3, 4, 6 and 7
- Produces:
  - `INTRO_SESSION_KEY = 'fluff-fund/intro-seen'`
  - `shouldPlayIntro(seenThisSession: boolean, reducedMotion: boolean): boolean`
  - `markerBeat(xFraction: number, drawStart: number, drawDuration: number): number`, the time (s) at which the drawing line reaches a marker

- [ ] **Step 1: Write the failing tests in `src/lib/intro.test.ts`.**

```ts
expect(shouldPlayIntro(false, false)).toBe(true);
expect(shouldPlayIntro(true, false)).toBe(false);
expect(shouldPlayIntro(false, true)).toBe(false);
expect(markerBeat(0, 1, 1.8)).toBe(1);
expect(markerBeat(0.5, 1, 1.8)).toBeCloseTo(1.9, 6);
expect(markerBeat(1.2, 1, 1.8)).toBeCloseTo(2.8, 6); // clamped to the end
```

- [ ] **Step 2: Run `npm test -- intro`.** Expected: FAIL. **Step 3:** implement `intro.ts` (`markerBeat` clamps `xFraction` to [0, 1]). **Step 4:** re-run. Expected: PASS.

- [ ] **Step 5: Build `Intro`** (spec §7), shown only when `shouldPlayIntro(sessionStorage flag, reduced)` (read `sessionStorage` inside `try`; if it throws, treat it as seen).
  - A fixed `bg-canvas` curtain (`z-[200]`, `aria-hidden`) with the serif italic wordmark "Fluff Fund" at 64 px and a 1 px `bg-accent` hairline beneath it.
  - While it shows: `stop()` the smooth scroll and set `inert` on `#main` and the header.
  - Timeline (≤ 1.4 s, ease `fluff`): SplitText `type: 'chars', mask: 'chars'`, chars from `yPercent: 100`, stagger 0.03, 0.6 s; the hairline `scaleX` 0→1 from the left, 0.5 s, overlapping by 0.2 s; the curtain `clipPath` `inset(0 0 0 0)` → `inset(0 0 100% 0)`, 0.6 s.
  - Any `keydown` or `pointerdown` jumps the timeline to its end. On complete: remove the curtain, clear `inert`, `start()` the smooth scroll, set the session flag, and start the opening.

- [ ] **Step 6: Build `useOpeningTimeline`**, one `gsap.timeline({ defaults: { ease: 'fluff' } })` run once after `document.fonts.ready`, inside the reduced-motion `matchMedia` condition:
  1. Header: from `y: -24, autoAlpha: 0`, 0.8 s.
  2. `[data-anim="hero-label"]`: SplitText `type: 'lines', mask: 'lines', autoSplit: true, aria: 'auto'`, lines from `yPercent: 100`, stagger 0.06.
  3. A `call` to `useOpening.getState().reveal()` (odometers roll; first-row segments fill).
  4. `[data-anim="curve-line"]`: `drawSVG: '0% 0%'` → `'0% 100%'`, 1.8 s; `[data-anim="curve-area"]` `opacity` 0 → 1 alongside.
  5. Each `[data-anim="marker"]`: from `scale: 0, autoAlpha: 0`, 0.4 s, `back.out(2)`, placed at `markerBeat(Number(el.dataset.x), lineStart, 1.8)`.
  6. The `[data-rise]` wrappers whose top is inside the first viewport: from `y: 40, autoAlpha: 0`, stagger 0.06.
  - Under reduced motion: just call `reveal()`.

- [ ] **Step 7: Build `useScrollMoments`** (spec §7), all inside the reduced-motion condition and created after `document.fonts.ready`, then `ScrollTrigger.refresh()`:
  - **Titles:** each `[data-anim="title"]` gets SplitText lines with masks (`aria: 'auto'`), from `yPercent: 100`, stagger 0.06, `scrollTrigger: { trigger, start: 'top 85%', once: true }`; its `[data-anim="intro"]` follows from `y: 16, autoAlpha: 0`, 0.1 s later.
  - **Rows:** `ScrollTrigger.batch('[data-rise]', { start: 'top 88%', once: true, onEnter: els => gsap.from(els, { y: 40, autoAlpha: 0, stagger: 0.06, ease: 'fluff' }) })`, skipping wrappers the opening already played.
  - **The pour (scrubbed):** a timeline on the Surplus split card, `scrollTrigger: { trigger, start: 'top 80%', end: 'center 45%', scrub: 0.6 }`: `[data-anim="income-seg"]` `scaleX` 0→1 from the left, stagger 0.15; `[data-anim="funnel"]` `clipPath` `inset(0 0 100% 0)` → `inset(0 0 0% 0)`; `[data-anim="split-seg"]` `scaleX` 0→1 from the left, stagger 0.1.
  - **Seals:** each `[data-anim="seal"]` wrapper present at load: from `scale: 1.5, rotate: -14, autoAlpha: 0`, `back.out(2)`, once at `top 85%`.
  - **Footer (scrubbed):** `[data-anim="footer-line"]` SplitText words (`aria: 'auto'`), `opacity` 0.15 → 1, stagger 0.1, `scrub: true`, from `top 85%` to `bottom 60%`.
  - Under reduced motion none of these are created, so everything shows in its final state.

- [ ] **Step 8: Extend `shoot.mjs` with motion-safety checks** (Review Focus 5). Each exits 1 on failure.
  - **Reduced motion:** a context with `reducedMotion: 'reduce'`; after load, every `h2`, `[data-rise]`, `[data-anim]` and `[role="img"]` has computed `opacity` of 1 and no `clip-path` other than `none`. No element with `aria-hidden="true"` and `position: fixed` covers the viewport.
  - **Intro:** in a fresh context, the curtain is present at 200 ms and gone by 2000 ms; pressing a key at 300 ms removes it within 200 ms.
  - **Drawer wheel:** open the drawer, wheel 400 px over the panel; the panel's `scrollTop` grows and `window.scrollY` is unchanged. Close it; a 400 px wheel scrolls the page again.
  - **Focus not obscured:** Tab through the whole page at 1440 and 390; for each focused element, its rect is inside the viewport and not under the header's or nav pill's rect.
  - **Anchors:** clicking "Vaults" in the nav ends with `#vaults-title` focused and its top between 80 and 160 px.

- [ ] **Step 9: Verify.** Run `npm test`, `npm run build` and `node scripts/shoot.mjs /tmp/ff-shots`. Expected: exit 0 in both themes. Also look at the screenshots taken mid-intro (300 ms) and after the opening (2500 ms).

- [ ] **Step 10: Commit and push.** Message: `feat: add GSAP intro, opening timeline, and scroll choreography`

---

### Task 9: Fractal noise, spotlight borders, staggered animations and final pass

**Files:**
- Create: `src/components/effects/NoiseOverlay.tsx`
- Modify: `src/components/ui/Card.tsx`, `src/App.tsx`, `src/index.css`, `scripts/shoot.mjs`, `README.md`

**Interfaces:**
- Consumes: everything above. Produces no new APIs.

- [ ] **Step 1: Build `NoiseOverlay`.** A `fixed inset-0 pointer-events-none z-[100] opacity-[0.03]` `<svg aria-hidden>` with `<feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="3" stitchTiles="stitch">` applied to a full-size rect. Mount it once in `App`.

- [ ] **Step 2: Add the spotlight to `Card`.**
  - `onPointerMove` writes `--x`/`--y` CSS variables on the element (no React state).
  - A `::before` layer with `radial-gradient(260px circle at var(--x) var(--y), color-mix(in srgb, var(--accent) 70%, transparent), transparent 70%)` is masked to the 1 px border (`mask-composite: exclude`), plus a faint 4% inner wash. It is decoration only; the card's own border still carries its edge.
  - It fades in on hover and is disabled under `@media (hover: none)`.

- [ ] **Step 3: Stagger audit.**
  - Every stagger in the app is 0.06 s with the `fluff` ease (or `EASE_OUT_EXPO`): the opening, the row batches, ledger rows entering and leaving, legend rows, and toasts. Segment fills keep their 0.03 s step.
  - Remove any `whileInView` or scroll-triggered fade left in components from earlier tasks: the only scroll motion is Task 8's list. `SegmentedProgress`'s first-view fill stays.
  - The noise overlay and spotlight have no motion under reduced motion.

- [ ] **Step 4: Run the full responsive pass.**
  - Add 768 px captures (`tablet-768-{theme}.png`) to `shoot.mjs`. Make it assert `document.documentElement.scrollWidth <= innerWidth` at 320, 390, 768 and 1440 px and exit 1 if not.
  - Run it, then fix any horizontal overflow, clipped text or overlap in either theme. `Rs 7,947,000` must stay on one line at every width.
  - Emulate 400% zoom (a 360×800 viewport at `deviceScaleFactor: 4`) and check the same.

- [ ] **Step 5: Update `README.md`.** Cover:
  - What Fluff Fund is, with amounts in Sri Lankan rupees.
  - The feature list and the commands.
  - "Data stays in this browser (localStorage key `fluff-fund/state@1`)".
  - That "Reset demo data" restores the seed, and that the theme follows the device until you pick one.
  - The accessibility statement: WCAG 2.2 AA target, keyboard map (the Keyboard Navigation table in `docs/design/accessibility-audit.md`), "Pause live figures", and reduced-motion behaviour.

- [ ] **Step 6: Final accessibility pass** (WCAG 2.2 AA, both themes).
  - `shoot.mjs` reports zero axe violations for `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` and `wcag22aa` in both themes, with the drawer closed and open.
  - Add a keyboard walkthrough to `shoot.mjs` that drives the Keyboard Navigation table in `docs/design/accessibility-audit.md` row by row with Playwright `keyboard.press` (Tab order, Enter/Space, Esc, arrows) and asserts each row's result; every row behaves as written.
  - Re-run the contrast table in the audit against the shipped CSS variables (a small Node script reading `index.css`); every pair still passes.

- [ ] **Step 7: Verify.** Run `npm test`, `npm run build` and `node scripts/shoot.mjs /tmp/ff-shots`. Expected: exit 0, no console errors, no overflow at 320, 390, 768 or 1440 px, and zero axe violations in either theme.

- [ ] **Step 8: Commit and push.** Message: `style: apply fractal noise texture, spotlight hover borders, and staggered animations`

---

## Upgrades (Tasks 10 to 12)

Spec: `docs/superpowers/specs/2026-12-11-fluff-fund-upgrades-design.md` (section 11). Owner request: `docs/superpowers/specs/2026-12-11-fluff-fund-upgrades-request.md`. Global Constraints above bind every task. All tests use `const now = new Date(2026, 11, 10, 12); const s = createSeedState(now)` unless a test says otherwise.

### Task 10: Data model v2 and the routing canvas

**Files:**
- Modify: `src/lib/types.ts`, `src/lib/seed.ts`, `src/lib/finance.ts` (surplus uses `discretionaryBudgetCents`), `src/lib/storage.ts`, `src/state/store.ts`, `src/App.tsx`, `scripts/shoot.mjs`
- Create: `src/lib/router.ts`, `src/lib/router.test.ts`, `src/components/cashflow/RoutingCanvas.tsx`, `src/components/cashflow/SplitPill.tsx`
- Test: `src/lib/storage.test.ts`, `src/lib/router.test.ts`

**Interfaces:**
- Consumes: `surplusCents`, `computeModel`, `ALLOCATION_STEP_CENTS`, `useModel`, `announce`, `ui.livePaused`, `Card`, `formatMoney`.
- Produces:
  - Types: `AppState.version: 2`, `Profile.discretionaryBudgetCents: Cents`, `AppState.autoSweep: boolean`, `AppState.rules: SavingsRule[]`, `SavingsRule` exactly as spec §11.1.
  - `SEED_RULES: SavingsRule[]` (seed.ts)
  - `migrateState(raw: unknown): AppState | null` (storage.ts; v1 → v2, v2 validated, else null)
  - `routeSplits(state: AppState): { incomeCents: Cents; essentialsCents: Cents; discretionaryCents: Cents; goalPoolCents: Cents }`
  - `maxDiscretionaryCents(state: AppState): Cents`
  - `clampDiscretionary(state: AppState, requestedCents: Cents): Cents`
  - `formatPercent(part: Cents, whole: Cents): string` (one decimal, "11.2%")
  - `pulseCount(share: number): number` (`1 + Math.round(clamp(share, 0, 1) × 4)`)
  - `bezierPath(x1: number, y1: number, x2: number, y2: number, axis: 'x' | 'y'): string`
  - Store: `setDiscretionaryBudget(cents: Cents): Cents` (returns the applied value)

- [ ] **Step 1: Write the failing tests.**

```ts
// router.test.ts
test('seed splits', () => {
  expect(routeSplits(s)).toEqual({ incomeCents: 85000000, essentialsCents: 51617900, discretionaryCents: 9500000, goalPoolCents: 23882100 });
  expect([formatPercent(51617900, 85000000), formatPercent(9500000, 85000000), formatPercent(23882100, 85000000)]).toEqual(['60.7%', '11.2%', '28.1%']);
  expect(maxDiscretionaryCents(s)).toBe(12582100);
});
test('clampDiscretionary rounds to Rs 1,000 and stops at the promised allocations', () => {
  expect(clampDiscretionary(s, 10450000)).toBe(10500000);
  expect(clampDiscretionary(s, 99000000)).toBe(12582100);
  expect(clampDiscretionary(s, -5)).toBe(0);
});
test('a bigger buffer shrinks the leftover and slows the primary', () => {
  const t = { ...s, profile: { ...s.profile, discretionaryBudgetCents: 10500000 } };
  const m = computeModel(t, now);
  expect(m.leftoverCents).toBe(2082100);
  expect(m.goals.find(g => g.goal.id === 'leica')!.etaDays).toBeCloseTo(82.572, 2);
});
test('redirecting a recurring item moves it from essentials to the pool', () => {
  const r = routeSplits({ ...s, redirectedIds: ['gym'] });
  expect(r.essentialsCents).toBe(49767900); expect(r.goalPoolCents).toBe(25732100);
});
test('pulseCount', () => { expect([pulseCount(0), pulseCount(0.3), pulseCount(1), pulseCount(4)]).toEqual([1, 2, 5, 5]); });
test('bezierPath', () => {
  expect(bezierPath(0, 0, 100, 40, 'x')).toBe('M 0 0 C 50 0, 50 40, 100 40');
  expect(bezierPath(0, 0, 40, 100, 'y')).toBe('M 0 0 C 0 50, 40 50, 40 100');
});

// storage.test.ts (additions)
test('migrates v1 to v2', () => {
  const { discretionaryBudgetCents, ...profile } = s.profile;
  const v1 = { ...s, version: 1, profile } as Record<string, unknown>;
  delete v1.autoSweep; delete v1.rules;
  const m = migrateState(JSON.parse(JSON.stringify(v1)))!;
  expect(m.version).toBe(2); expect(m.profile.discretionaryBudgetCents).toBe(9500000);
  expect(m.autoSweep).toBe(false); expect(m.rules.map(r => r.id)).toEqual(['skip-dining', 'roundup-impulse']);
});
test('rejects malformed v2 fields', () => {
  const bad = (patch: object) => migrateState(JSON.parse(JSON.stringify({ ...s, ...patch })));
  expect(bad({ primaryGoalId: 7 })).toBeNull();
  expect(bad({ redirectedIds: [1] })).toBeNull();
  expect(bad({ goals: [{ ...s.goals[0], savedCents: 'x' }] })).toBeNull();
  expect(bad({ rules: [{ ...s.rules[0], kind: 'boost' }] })).toBeNull();
  expect(bad({ profile: { ...s.profile, netIncomeCents: null } })).toBeNull();
  expect(migrateState(JSON.parse(JSON.stringify(s)))).toEqual(s);
});
```

- [ ] **Step 2: Run `npm test -- router storage`.** Expected: FAIL (missing exports).

- [ ] **Step 3: Implement the data model.** Types, `SEED_RULES` (spec §11.1, exact values), seed `version: 2`, `discretionaryBudgetCents: 9500000`, `autoSweep: false`, `rules: SEED_RULES`. `surplusCents` subtracts `discretionaryBudgetCents`. `loadState` calls `migrateState` and falls back to the seed on null. `resetDemo` returns the v2 seed. Existing tests keep their expected values.

- [ ] **Step 4: Implement `router.ts` and `setDiscretionaryBudget`** (clamps through `clampDiscretionary`, returns the applied cents).

- [ ] **Step 5: Run `npm test`.** Expected: PASS, including every earlier test unchanged.

- [ ] **Step 6: Build `RoutingCanvas` and `SplitPill`** per spec §11.2: node columns (stacked below md), the measured `aria-hidden` SVG overlay with `bezierPath`, stroke widths, CSS pulse overlays (`@keyframes route-pulse` in `index.css`, paused by a `data-paused` attribute from `ui.livePaused`, absent under reduced motion), the locked essentials pill, the two linked `role="slider"` pills with ± buttons, live ETA with the primary's delta chip, and the release announcement. Mount it first in the `#cashflow` grid inside `<div data-rise className="col-span-12">`.

- [ ] **Step 7: Extend `shoot.mjs`** (fresh context per group, intro flag set):
  - The canvas shows "60.7%", "11.2%", "28.1%" and one goal node per unfunded goal (5).
  - Focus the discretionary pill, press ArrowRight 10 times: its `aria-valuenow` reads 10500000, the goal pool pill reads 28.1% → 26.9%, and the Leica node's ETA text changes from 19 Feb 2027 to 3 Mar 2027.
  - Press End: `aria-valuenow` 12582100. The Unassigned/leftover in the drawer reads Rs 0.
  - Reload: the value persists.
  - `ui.livePaused` on: every pulse path reports `animation-play-state: paused`. Reduced-motion context: zero pulse paths.
  - No overflow at 320, 375, 768 and 1440 px; axe zero violations in both themes.

- [ ] **Step 8: Verify.** `npm test`, `npm run build`, `node scripts/shoot.mjs <shots dir>`: exit 0. Look at the canvas at 1440 and 375 in both themes.

- [ ] **Step 9: Commit and push.** Message: `feat: add Sequence-inspired SVG cashflow router`

---

### Task 11: Unassigned cash pill, rebalance tradeoff, monthly pacing and rollover

**Files:**
- Create: `src/lib/tradeoff.ts`, `src/lib/tradeoff.test.ts`, `src/lib/pacing.ts`, `src/lib/pacing.test.ts`, `src/components/header/UnassignedPill.tsx`, `src/components/drawer/TradeoffGroup.tsx`, `src/components/overview/PacingCard.tsx`
- Modify: `src/lib/types.ts` (`GoalModel.rolloverCents`), `src/lib/finance.ts` (rollover in the ETA), `src/state/store.ts`, `src/components/header/Header.tsx`, `src/components/hero/HeroCard.tsx`, `src/components/drawer/AllocationSlider.tsx` and `AllocateTab.tsx`, `src/components/goals/SegmentedProgress.tsx`, `src/App.tsx`, `scripts/shoot.mjs`

**Interfaces:**
- Consumes: Task 10's v2 state (`autoSweep`, `discretionaryBudgetCents`), `computeModel`, `clampAllocation`, `maxAllocationCents`, `announce`, `springs`.
- Produces:
  - `assignPreview(state: AppState, goalId: string, now: Date): { cents: Cents; gainDays: number; primaryDelayDays: number } | null`
  - `tradeoffDonors(state: AppState, goalId: string): string[]` (candidate ids, lowest priority first)
  - `planTradeoff(state: AppState, goalId: string, pullCents: Cents, now: Date, donorId?: string): { donorId: string; pullCents: Cents; gainDays: number; donorDelayDays: number; donorPaused: boolean } | null`
  - `monthPacing(state: AppState, now: Date): { dayOfMonth: number; daysInMonth: number; budgetCents: Cents; spentCents: Cents; paceCents: Cents; projectedSpendCents: Cents; rolloverCents: Cents; overPaceCents: Cents; series: { day: number; cents: Cents }[] }`
  - Store: `assignUnassigned(goalId: string): void`, `rebalance(goalId: string, donorId: string, pullCents: Cents): void`, `setAutoSweep(on: boolean): void`

- [ ] **Step 1: Write the failing tests.**

```ts
// tradeoff.test.ts
const atMax = { ...s, goals: s.goals.map(g => g.id === 'leica' ? { ...g, allocationCents: 7000000 } : g) };
test('donors run lowest priority first', () => { expect(tradeoffDonors(atMax, 'leica')).toEqual(['op1', 'embody', 'reserve', 'tokyo']); });
test('default donor keeps a rate', () => {
  expect(planTradeoff(atMax, 'leica', 2500000, now)).toEqual({ donorId: 'reserve', pullCents: 2500000, gainDays: 19, donorDelayDays: 261, donorPaused: false });
});
test('a chosen small donor is capped and paused', () => {
  const p = planTradeoff(atMax, 'leica', 2500000, now, 'op1')!;
  expect(p.pullCents).toBe(1800000); expect(p.donorPaused).toBe(true);
});
test('no donor, no plan', () => {
  const lone = { ...s, goals: s.goals.map(g => g.id === 'leica' ? g : { ...g, allocationCents: 0 }) };
  expect(planTradeoff(lone, 'leica', 2500000, now)).toBeNull();
});
test('assignPreview', () => {
  expect(assignPreview(s, 'tokyo', now)).toEqual({ cents: 3082100, gainDays: 158, primaryDelayDays: 55 });
  expect(assignPreview(s, 'leica', now)).toEqual({ cents: 3082100, gainDays: 0, primaryDelayDays: 0 });
});

// pacing.test.ts
test('seed on 10 Dec runs over pace', () => {
  const p = monthPacing(s, now);
  expect([p.dayOfMonth, p.daysInMonth, p.budgetCents, p.spentCents, p.paceCents]).toEqual([10, 31, 9500000, 6145000, 3064516]);
  expect(p.overPaceCents).toBe(3080484); expect(p.rolloverCents).toBe(0);
});
test('under pace projects a rollover', () => {
  const june = new Date(2026, 5, 15, 12);
  const t = { ...createSeedState(june), ledger: [{ id: 'x', merchant: 'M', note: '', kind: 'impulse' as const, amountCents: 1000000, date: new Date(2026, 5, 3, 12).toISOString() }] };
  const p = monthPacing(t, june);
  expect(p.paceCents).toBe(4750000); expect(p.projectedSpendCents).toBe(5750000); expect(p.rolloverCents).toBe(3750000);
});
test('auto-sweep boosts only the primary', () => {
  const quiet = { ...s, autoSweep: true, ledger: s.ledger.filter(i => !(i.kind === 'impulse' && ['daraz', 'pickme', 'odel'].includes(i.id))) };
  const m = computeModel(quiet, now);
  const leica = m.goals.find(g => g.goal.id === 'leica')!;
  expect(leica.rolloverCents).toBe(3064516); expect(leica.etaDays).toBeCloseTo(57.742, 2);
  expect(m.goals.filter(g => g.goal.id !== 'leica').every(g => g.rolloverCents === 0)).toBe(true);
  expect(computeModel({ ...quiet, autoSweep: false }, now).goals.find(g => g.goal.id === 'leica')!.rolloverCents).toBe(0);
});
```

- [ ] **Step 2: Run `npm test -- tradeoff pacing`.** Expected: FAIL.

- [ ] **Step 3: Implement `tradeoff.ts`, `pacing.ts`, the rollover term in `computeModel`, and the three store actions.** Priority is the primary first, then `state.goals` order. Day deltas are `Math.round` of eta differences; `Infinity` deltas set `donorPaused`. `rebalance` and `assignUnassigned` skip the Rs 1,000 snap (spec §11.3).

- [ ] **Step 4: Run `npm test`.** Expected: PASS.

- [ ] **Step 5: Build `UnassignedPill`** (spec §11.3): header copy at md and up, hero copy below md, the accent ring and CSS pulse (`@keyframes unassigned-pulse`, paused by `ui.livePaused`, none under reduced motion), and the "Give it a job" dialog built from `assignPreview`.

- [ ] **Step 6: Build `TradeoffGroup`** and wire it into the drawer's sliders: opens on an attempt past the limit or from the "Pull from another goal" link button, donor `<select>`, copy from `planTradeoff`, confirm and dismiss focus rules.

- [ ] **Step 7: Build `PacingCard`** (spec §11.4) in a new Overview row under the hero, and the dashed rollover segment in `SegmentedProgress`.

- [ ] **Step 8: Extend `shoot.mjs`** (fresh context per group):
  - The header pill reads Rs 30,821 with the ring present; at 375 px the hero copy is visible and the header copy is `display: none`.
  - Open the pill, press the Tokyo option: the pill reads Rs 0, focus returns to it, and the announcement names Tokyo.
  - In the drawer, raise Leica to its limit, press ArrowRight: the tradeoff group appears with "Reserve" and "19 days sooner", and "Pull Rs 25,000" has focus. Press Enter: the Leica card's ETA reads 1 Feb 2027. Esc on a second opening returns focus to the slider.
  - Pacing card on the seed: "Rs 30,805 over pace". With `page.clock.setFixedTime(new Date(2026, 11, 1, 12))` and a fresh seed: rollover above Rs 0, switch on, and the Leica progress bar shows a dashed segment at least 6 px wide.
  - Livepaused and reduced motion stop the pill pulse. Axe zero in both themes, drawer closed and open with the tradeoff group showing. No overflow at 320, 375, 768 and 1440 px.

- [ ] **Step 9: Verify.** `npm test`, `npm run build`, `shoot.mjs`: exit 0. Look at the header, the pacing card and the drawer tradeoff in both themes.

- [ ] **Step 10: Commit and push.** Message: `feat: implement YNAB tradeoff rebalancer and Copilot rollover pacing`

---

### Task 12: Savings micro-rules in the leak analyzer

**Files:**
- Create: `src/lib/rules.ts`, `src/lib/rules.test.ts`, `src/components/cashflow/RulesPanel.tsx`, `src/components/cashflow/RuleForm.tsx`, `src/components/cashflow/SkipButton.tsx`
- Modify: `src/state/store.ts`, `src/components/cashflow/LeakAnalyzer.tsx`, `README.md`, `scripts/shoot.mjs`

**Interfaces:**
- Consumes: v2 `rules`, `planDeposit`, `applyDeposit`, `BUFFER_VAULT_ID`, `commitWithToast` pattern (deposit toasts with Undo), `Odometer`, `announce`, `springs`.
- Produces:
  - `ruleMatches(rule: SavingsRule, item: LedgerItem): boolean`
  - `roundUpCents(amountCents: Cents, unitCents: Cents): Cents`
  - `pendingRoundUp(state: AppState, ruleId: string, now: Date): { cents: Cents; itemIds: string[] }`
  - `planTrigger(state: AppState, ruleId: string, now: Date): AppState | null` (the next state, or null when the rule cannot run)
  - `validateRule(input: NewRuleInput, state: AppState): Partial<Record<keyof NewRuleInput | 'form', string>>`, with `NewRuleInput = { kind; merchant; amountCents; targetVaultId; label }`
  - Store: `triggerRule(ruleId: string): boolean`, `addRule(input: NewRuleInput): string | null`, `toggleRule(id: string): void`, `deleteRule(id: string): void`

- [ ] **Step 1: Write the failing tests.**

```ts
test('roundUpCents', () => { expect([roundUpCents(465000, 50000), roundUpCents(1480000, 50000), roundUpCents(4200000, 50000)]).toEqual([35000, 20000, 0]); });
test('seed round-ups this month', () => { expect(pendingRoundUp(s, 'roundup-impulse', now)).toEqual({ cents: 55000, itemIds: ['pickme', 'odel'] }); });
test('skip rule deposits Rs 1,500 into the primary', () => {
  const n = planTrigger(s, 'skip-dining', now)!;
  expect(n.goals.find(g => g.id === 'leica')!.savedCents).toBe(198650000);
  expect(n.vaults.find(v => v.id === 'fixed-deposit')!.freeCashCents).toBe(11850000);
  expect(n.rules.find(r => r.id === 'skip-dining')!.movedCents).toBe(150000);
});
test('round-up sweeps the buffer into the vault once', () => {
  const n = planTrigger(s, 'roundup-impulse', now)!;
  expect(n.vaults.find(v => v.id === 'buffer')!.freeCashCents).toBe(28445000);
  expect(n.vaults.find(v => v.id === 'money-market')!.freeCashCents).toBe(7555000);
  expect(n.rules.find(r => r.id === 'roundup-impulse')!.sweptIds).toEqual(['pickme', 'odel']);
  expect(planTrigger(n, 'roundup-impulse', now)).toBeNull();
});
test('no primary, no skip', () => { expect(planTrigger({ ...s, primaryGoalId: null }, 'skip-dining', now)).toBeNull(); });
test('disabled rules do not run', () => {
  expect(planTrigger({ ...s, rules: s.rules.map(r => ({ ...r, enabled: false })) }, 'skip-dining', now)).toBeNull();
});
test('validateRule', () => {
  const ok = { kind: 'skip' as const, merchant: 'Cocktail bar', amountCents: 150000, targetVaultId: null, label: 'Skip a bar tab' };
  expect(validateRule(ok, s)).toEqual({});
  expect(validateRule({ ...ok, amountCents: 5000 }, s).amountCents).toBe('Enter at least Rs 100.');
  expect(validateRule({ ...ok, amountCents: 5000001 }, s).amountCents).toBe('Enter Rs 50,000 or less.');
  expect(validateRule({ ...ok, merchant: null }, s).merchant).toBe('Choose a merchant for a skip rule.');
});
```

- [ ] **Step 2: Run `npm test -- rules`.** Expected: FAIL.

- [ ] **Step 3: Implement `rules.ts` and the store actions.** `triggerRule` commits with a toast and Undo ("Rs 1,500 moved to Leica Q3") and announces per spec §11.5. `addRule` refuses a 9th rule (returns null).

- [ ] **Step 4: Run `npm test`.** Expected: PASS.

- [ ] **Step 5: Build `SkipButton`, `RulesPanel` and `RuleForm`** per spec §11.5: row micro-buttons, the panel with the primary counter (`Odometer`), switches, two-step delete, the round-up trigger, the Framer chip flight (none under reduced motion) and the inline form with named errors.

- [ ] **Step 6: Update `README.md`.** Add the four upgrades to the feature list, one line each, and note the v2 migration under the same storage key.

- [ ] **Step 7: Extend `shoot.mjs`** (fresh context per group):
  - The PickMe Food row has "+ Rs 1,500"; no other impulse row has one.
  - Press it: the counter's text becomes Rs 1,986,500, a toast with Undo appears, and the announcement names Leica Q3. Undo restores Rs 1,985,000.
  - "Trigger rule now (+ Rs 550)" moves Rs 550; the button then disappears or disables, and "Rs 550 moved so far" shows.
  - Add a skip rule on Cocktail bar for Rs 2,000: the Cocktail bar row gains "+ Rs 2,000". Reload: it persists.
  - Submit the form empty: inline errors appear and focus moves to the first one.
  - Reduced motion: no chip overlay element appears on trigger. Axe zero in both themes with the form open. No overflow at 320 px.

- [ ] **Step 8: Verify.** `npm test`, `npm run build`, `shoot.mjs`: exit 0. Look at the leak analyzer in both themes at 1440 and 375.

- [ ] **Step 9: Commit and push.** Message: `feat: add Qapital impulse-skip micro-rules`
