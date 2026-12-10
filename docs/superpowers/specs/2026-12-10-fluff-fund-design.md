# Fluff Fund — Design

**Date:** 2026-12-10
**Repo:** `HellRtd/fluff-fund` (cloned at `/home/user/fluff-fund`, branch `main`)
**Status:** Approved 2026-12-10; revised the same day for Sri Lankan rupees (owner's request) and a design-critique pass

## 1. Intent

A single-page personal-finance app for saving toward specific purchases (a camera, a trip, a chair, an emergency reserve). It should hold up to **Awwwards Site of the Day** standards for visual craft, typography, layout rhythm and micro-interactions, under the aesthetic "Editorial Private Wealth & Tactile Minimalism".

**Why (assumed; the owner didn't say):** this is a **showcase piece**. It has to look exceptional on first load and every listed interaction has to really work, on believable sample data, with no setup. It is not someone's real books: income and the spending ledger are sample data, not something the user maintains.

**Brand:** "Fluff Fund", set in Instrument Serif *italic*, with a small mono subline `PRIVATE RESERVE // 01`. The joke is posh type for a silly name. *(My call; the original spec offered "AURELIA" or "LEDGER // 01".)*

## 2. Goals, non-goals, anti-goals

**Goals**
- Every module in §5 is fully implemented and interactive: no placeholders and no `TODO`s.
- The money math is consistent everywhere. A goal's ETA reads the same on its card, in the allocator drawer, on the hero curve and in the leak analyzer.
- State persists in `localStorage` and survives reloads. A one-click "Reset demo data" restores the seed.
- The layout works from a 375 px phone up to a 1440+ px desktop without losing the editorial hierarchy.
- Figures never jitter while animating (tabular numbers or fixed-width digit slots everywhere).

**Non-goals**
- Bank connections, a backend, accounts or auth, multiple currencies. **Everything is in Sri Lankan rupees (LKR)** (owner's request).
- Editing income, fixed costs or ledger transactions. They are seed data.
- Interest in projections. ETAs exclude interest, and interest is display-only (see Vaults).
- Moving one goal's allocation to another when it completes, beyond the rules in §4.
- Deployment (GitHub Pages is a natural follow-up, not part of this work).
- Chart libraries. All charts are hand-built SVG.

**Anti-goals** (failure even if it "works")
- Looks like a generic dashboard template: centered cards, default shadows, stock chart styling.
- Numbers disagree between modules, or a quick-fund changes a card but not the hero.
- Motion that blocks input, stutters, or ignores `prefers-reduced-motion`.
- Per-second tickers re-rendering the whole tree (jank on mid-range laptops and phones).

## 3. Constraints

**Stack** *(decided: approach A, see §8)*
- React + Vite + TypeScript (strict).
- Tailwind CSS v4 (CSS-first `@theme` tokens, `@tailwindcss/vite`).
- `framer-motion` (springs, `layout`/`layoutId`, `useScroll`, `useTransform`, `useMotionValue`).
- `lucide-react`, always `strokeWidth={1.5}` and used sparingly.
- Self-hosted fonts via Fontsource: `@fontsource/instrument-serif` (regular and italic), `@fontsource-variable/inter`, `@fontsource-variable/jetbrains-mono`.
- Vitest for the finance engine.

**Palette (strict)**
| Token | Value | Use |
|---|---|---|
| canvas | `#0A0A0C` | page background |
| surface | `#121215` | cards, drawer; `1px solid rgba(255,255,255,0.08)` border and a radial top-edge inner glow |
| text | `#F4F4F6` | primary text |
| muted | `#8A8F98` | secondary text, axis labels |
| gold | `#D4AF37` | **primary accent**: progress fills, Primary Focus, seals, CTA, focus rings |
| emerald | `#10B981` | **growth only**: interest tickers, "days faster", positive deltas |
| highlight | `#FFFFFF` with `backdrop-blur-md bg-white/5` | glass header, tooltips, hover states |

*(Gold as primary and emerald reserved for growth is my call; the spec offered either.)*

**Typography**
- Display and headings: Instrument Serif.
- UI and body: Inter.
- All financial figures: JetBrains Mono with `font-variant-numeric: tabular-nums`.
- Exception: the hero's oversized numbers are set in Instrument Serif (the spec asks for serif display). They don't jitter because each digit sits in a fixed-width slot of the odometer (§5.2).

**Money and date formatting (LKR)**
- Amounts read `Rs 238,821`: `Rs`, a no-break space, then international digit grouping.
- Negatives use U+2212 (`−Rs 5,000`). Signed amounts read `+Rs 10,000`.
- Whole rupees everywhere except ledger amounts (2 decimals) and interest tickers (6 decimals).
- Compact axis labels: `Rs 7.5M`, `Rs 500k`.
- Dates are day-first, as Sri Lankans write them: `19 Feb 2027`, `8 Dec`. Month labels read `Jan ’27`.

**Labels, structure and copy** *(my calls from a frontend-design critique; they override any conflicting detail below)*
- Mono is for figures only. Labels, tags and section intros are Inter in sentence case. No tracked all-caps eyebrows, except the brand subline `PRIVATE RESERVE // 01`, which is part of the brand lockup.
- Sections are not numbered: they are not a sequence. Section titles are plain serif with no single-word italic accent; the italic belongs to the brand mark alone.
- No `·` middle-dot meta strings and no `→` in copy. Say it in words ("Leftover goes to Leica Q3").
- Corner radius encodes hierarchy: hero 32 px, goal and cashflow cards 24 px, vault boxes 20 px, inset plates 12 px, pills fully rounded.
- The area under the projection curve is a flat 6% gold fill, not a gradient wash.

**Git workflow** (from the owner's spec, extended)
1. `docs: add fluff-fund design spec` (this file) and `docs: add implementation plan`
2. `chore: initialize project structure, design tokens, and typography`
3. `feat: build bento layout, hero liquidity metric, and SVG velocity curve`
4. `feat: implement interactive purchase target cards with quick-fund physics`
5. `feat: add cashflow allocator drawer, expense leak analyzer, and localStorage persistence`
6. `feat: add vaults wall with live interest tickers and press-to-break seals` (*added by me: Vaults wasn't in the owner's list and doesn't fit any of their messages*)
7. `style: apply fractal noise texture, spotlight hover borders, and staggered animations`

- `.gitignore` excludes `node_modules/`, `dist/`, `.env*`, `.DS_Store`, coverage and editor folders, and is in place before anything is staged.
- `npm run build` and `npm test` pass before every commit.
- The repo already has an `Initial commit` (README and MIT LICENSE). Build on top of it.
- Push `main` to `origin` after each commit, because the cloud container is ephemeral.

## 4. The money model

All money is **integer cents** internally (LKR minor units: Rs 1 = 100). All math lives in one pure module (`src/lib/finance.ts` or similar) with no React. Every UI number comes from it.

**Monthly surplus**
```
surplus = netIncome − fixedCosts − Σ(non-redirected recurring discretionary monthly cost) − impulseMonthlyAverage
```
- `netIncome`, `fixedCosts` and `impulseMonthlyAverage` are seed constants.
- Redirecting a **recurring** ledger item raises `surplus` by its monthly cost.

**Allocations and Primary Focus**
- Each active goal has a fixed `allocationCents` per month, set by the drawer sliders.
- `Σ allocations ≤ surplus` always holds.
- `leftover = surplus − Σ allocations`.
- **The leftover flows entirely to the Primary Focus goal.** At most one goal is primary.
- With no primary, the leftover is shown as "Unassigned", with a nudge to choose a Primary Focus.

**Monthly rate per goal**
```
rate(goal) = allocation(goal) + (goal is primary ? leftover : 0)
```

**Savings velocity**
```
velocity = Σ rate(goal) over unfunded goals
```
This equals `surplus` when a primary exists.

**ETA**
- Linear and continuous, with no monthly stepping, so day deltas are meaningful:
  ```
  remaining = target − saved − (goal is primary ? impulseRedirectLump : 0)
  days      = remaining / rate × 30.436875
  ETA       = today + days
  ```
- **Funded** status uses real money only (`saved ≥ target`). The impulse lump is a projection boost, never a deposit. If the lump alone covers the primary's remainder, its ETA reads "Today" (`days = max(0, …)`), but the goal is not Funded until real deposits reach the target.
- `rate = 0` with `remaining > 0` means "No ETA, unfunded" (∞).
- "Months to purchase" is `days / 30.436875`, shown to one decimal.

**Redirects (leak analyzer)**
- **Recurring item:** redirecting it adds its monthly cost to `surplus`. That raises `leftover`, so it speeds up the primary goal.
- **Impulse item** (a one-off purchase): redirecting it adds its amount to `impulseRedirectLump`, a simulated one-time boost applied to whichever goal is primary.
- Redirects are toggles. They persist, and toggling one off undoes it.
- **Days faster** for an item = primary ETA days without that item's redirect − with it, rounded to whole days.

**Over-allocation guard**
- Un-redirecting a recurring item can shrink `surplus` below `Σ allocations`. When that happens, scale allocations down proportionally, rounding down to Rs 1,000, until they fit.
- Show a toast: "Allocations trimmed to fit your surplus".
- Allocations live on a **Rs 1,000** grid (slider step).

**Funded goals**
- When `saved ≥ target`, the goal's allocation auto-releases to 0, which raises the leftover. Quick-fund buttons disable, and the card shows **Funded** with a "Mark purchased" action.
- A funded goal cannot be primary. If the primary becomes funded, primary clears and the nudge appears (no auto-advance; my call).

**Mark purchased and delete**
- Both use a two-step inline confirm and remove the goal with a layout animation.
- *Purchased:* the saved money leaves the system (spent), with a toast like "Leica Q3 acquired".
- *Deleted:* the saved money returns to its vault's free cash.
- If the removed goal was primary, primary clears.

**Vaults and Safe-to-Spend**
- A vault holds a list of goals (`goal.vaultId`) plus its own unassigned `freeCashCents`.
- `vaultTotal = freeCash + Σ saved of its goals`.
- `safeToSpend = Σ freeCash of unsealed vaults`. Shown live in the header.

**Quick-fund (+Rs 10,000 / +Rs 50,000)**
- Moves money from Safe-to-Spend into `goal.saved`.
- Draw order:
  1. The goal's own vault's free cash, if that vault is unsealed.
  2. The Everyday Buffer.
  3. Other unsealed vaults, largest free cash first.
- One deposit may split across these sources.
- Capped at the goal's remaining amount (+Rs 50,000 on a goal Rs 8,000 short deposits Rs 8,000).
- Disabled, with the reason in a tooltip, when Safe-to-Spend is too low or the goal is funded.

**Interest (display only)**
```
interestThisMonth(vault) = vaultTotal × APY × secondsSinceStartOfMonth / (365 × 86400)
```
- Computed from the clock, so it needs no persistence and survives reloads. It is never credited to balances.

**Hero projection series**
```
P(t) = Σ over goals of min(target, saved + boost + rate × t)
```
- `t` is in days from today, and `boost` applies to the primary's lump only.
- Horizon: the latest finite ETA × 1.1, clamped to 6–60 months.
- The projection uses **today's rates for its whole length**. When a goal completes on the curve, its rate simply stops contributing and is not passed on to other goals. That keeps every ETA on screen identical to the card formula above.
- Use a fixed sample count (≈120 points) so the path can morph when state changes.
- Each goal's completion date is an exact marker on the curve.

## 5. Modules and layout

There is one long scrolling page, a 12-column grid (`max-w` ≈ 1440 px), `gap-6`/`gap-8` and generous padding. Each section opens with an editorial header: a large serif title, a short intro and a hairline rule. Everything is left-aligned; figures in ledgers are right-aligned.

```
 Fluff Fund   [Overview · Targets · Cashflow · Vaults]   Safe to spend Rs 480,000  [+ New goal]

 Overview    ┌──────────────────────────── 12 col ────────────────────────────┐
             │ Total allocated capital               Monthly savings velocity │
             │ Rs 7,947,000                                       Rs 238,821  │
             │ ~~~~~~~~~~~~~~ full-width projection curve, markers ~~~~~~~~~~~ │
             │ Next to fund   │   Goals funded   │   Interest this month      │
             └────────────────────────────────────────────────────────────────┘
 Purchase targets  [ PRIMARY: Leica Q3 — 6 ][ Tokyo — 3 ][ Reserve — 3 ]
                   [ Embody — 4 ][ OP-1 Field — 4 ][ new-goal slot — 4 ]
 Cashflow          [ Leak analyzer — 7 ]            [ Surplus split — 5 ]
 Vaults            [ Savings ][ Fixed deposit ][ T-bills (sealed) ][ Money market ]
 footer            tagline, "Data stays in this browser", Reset demo data
```

### 5.1 Header and nav
- Floating glass header: `bg-white/5 backdrop-blur-md`, hairline border, rounded-full.
- `useScroll` + `useTransform` shrink its padding and raise its background opacity after the first ~80 px of scroll.
- **Left:** the brand mark.
- **Center:** a pill-shaped segmented control (`Overview · Purchase Targets · Cashflow · Vaults`).
  - The active pill is a shared `layoutId` element that springs between tabs.
  - The tabs are magnetic: each label drifts a few px toward the cursor on a spring.
  - The active tab follows the section in view (IntersectionObserver or `useScroll` per section). Clicking a tab smooth-scrolls to its section.
- **Right:**
  - The live **Safe-to-Spend** figure: rolling mono digits and a small pulsing "live" dot.
  - A tactile **+ New Goal** CTA: gold, with a press-down spring.
- **Mobile (< md):** the segmented control moves to a floating pill at the bottom of the viewport. The header keeps the brand, Safe-to-Spend and a compact "+" button.

### 5.2 Hero metric and velocity canvas (Overview)
One full-span card (radius 32 px). The figures sit in a row **above** a full-width curve, so the big number reads as the curve's starting point: Total Allocated Capital on the left, Monthly Savings Velocity right-aligned, the chart across all 12 columns, and the stat row at the bottom. On mobile everything stacks.

**Metrics**
- **Total Allocated Capital** (Σ saved), in oversized Instrument Serif (`clamp(56px, 8vw, 112px)`, sized so `Rs 7,947,000` fits on one line).
- **Monthly Savings Velocity**, slightly smaller.
- A small stat row in mono: next goal to complete, goals funded, interest earned this month (emerald ticker).
- **Rolling counter:** an odometer in which each digit is a fixed-width column of 0–9, translated on a spring. It rolls up from 0 on first load and re-rolls on every change.
- `useScroll`/`useTransform` give the hero a subtle parallax (numbers drift up and fade slightly as the section scrolls away).

**Chart**
- The projection series from §4, drawn as a monotone cubic spline (no overshoot).
- A gold stroke over a flat 6% gold area fill.
- The path draws in on mount (`pathLength` 0 → 1) and morphs when state changes.
- Minimal axes: 3 hairline gridlines with mono value labels and month labels along the bottom.
- Goal-completion markers: small rings with short goal names.

**Chart hover**
- A vertical crosshair follows the pointer.
- It is **magnetic**: it snaps to a completion marker within ~24 px, otherwise to the nearest sample point.
- A floating glass tooltip shows the exact date, the projected balance and, at a marker, "Leica Q3 funded".
- Touch: drag to scrub.

### 5.3 Purchase target cards (Targets, the core feature)
An asymmetric bento grid. The **Primary Focus card moves to the first slot and spans wider** (6 of 12 columns on desktop), animated with `layout`. The others are 3–4 columns, and on mobile they are 1 column.

Each card shows:
- Category tag (small mono caps pill), goal name (serif), target price, saved amount.
- ETA: date (`19 Feb 2027`) plus "in 2.3 mo", and the monthly rate. On the primary card the rate is split as "Rs 40,000 + Rs 30,821 focus".
- **Segmented liquid progress bar:**
  - About 20 pill segments. Filled ones are gold, and the leading partial segment holds a liquid fill with a slow shimmer.
  - On mount, segments fill in sequence on a stagger.
  - On deposit, the fill springs to its new level.

**Quick-fund**
- Buttons `+ Rs 10,000` and `+ Rs 50,000`. On press:
  - A spring "bounce" (scale ≈ 0.94 → 1).
  - A ghost "+Rs 50,000" floats up and fades.
  - Saved, ETA, hero numbers, chart and header Safe-to-Spend all roll to their new values.
- Rules are in §4.
- An `aria-live` region announces "Added Rs 50,000 to Leica Q3. New ETA 19 February 2027."

**Primary Focus toggle**
- A star button with the label "Primary Focus". Setting it clears any other primary, triggers the layout reorder and gives the card a gold ring and label.

**Card actions menu**
- "Adjust allocation" (opens the drawer focused on this goal) and "Delete" (inline confirm).
- Funded cards show **Mark purchased** instead of the quick-fund buttons.

**Grid for 1–8 goals:** the exact bento pattern for each count is the builder's call. The primary is always first and widest, and rows should fill without orphaned gaps (an empty-slot "New goal" card may fill one).

**Limits:** at most **8 active goals** (my call, to keep the grid and drawer sane). Past that, "+ New Goal" disables with an explanation.

### 5.4 Allocator drawer (slide-over)
- A spring slide-over from the right (desktop width ≈ 480 px). On mobile it is a bottom sheet.
- Dimmed, blurred backdrop. It is a focus-trapped dialog: Esc closes it and focus returns to the trigger.
- Two tabs: **Allocate** and **New goal**.
  - "+ New Goal" opens it on New goal.
  - "Adjust allocation" (on the surplus card or a goal card) opens it on Allocate, scrolled to that goal.

**Allocate tab**
- **Top meter:** a segmented bar of allocated vs surplus. It shows "Rs 208,000 of Rs 238,821 allocated" and "Leftover Rs 30,821 goes to Leica Q3, your Primary Focus", or "Unassigned".
- **One custom slider per unfunded goal:**
  - Range is Rs 0 to surplus, in Rs 1,000 steps.
  - **Haptic-style tick marks** at every 10% of surplus. When the thumb crosses a tick, the tick flashes, and `navigator.vibrate(4)` fires where supported.
  - Keyboard: ←/→ ±Rs 1,000, Shift ±Rs 10,000. Exposed as `role="slider"` with `aria-value*`.
  - **Over-allocation is impossible.** The thumb's travel stops at `allocation + leftover`, and the track beyond that is shown hatched/locked. Dragging into it rubber-bands the thumb back with a spring.
- **Per goal:** a live "Months to purchase" countdown (rolling digits) and the ETA date.
- **Changes apply live** and persist (cards behind update in real time). A "Revert" button restores the allocations from when the drawer opened. *(My call; no separate Save step.)*

**New goal tab** (a real form with validation)
- **Name:** required, ≤ 40 chars.
- **Category:** preset tags `Equipment`, `Travel`, `Reserve`, `Workspace`, `Studio`, `Home`, or a custom tag.
- **Target price:** required, > Rs 0, ≤ Rs 100,000,000.
- **Starting amount:** optional, ≤ target and ≤ Safe-to-Spend. It is drawn exactly like a quick-fund.
- **Vault:** select, defaulting to High-Yield Reserve.
- **Monthly allocation:** slider capped at the current leftover.
- **"Make this my Primary Focus":** checkbox.
- **On submit:** the drawer closes, the page scrolls to Targets, and the new card enters with a highlight pulse.

### 5.5 Expense and leak analyzer (Cashflow, bottom left)
- A minimalist ledger of recent discretionary spending: date (mono), merchant, a small type tag, and the amount (mono, right-aligned).
- Filter pills `All · Recurring · Impulse`, with a sliding `layoutId` indicator. Rows animate in and out with `AnimatePresence` and `layout`.
- **Redirect to goal** action on each row:
  - Hovering or focusing it previews "15 days sooner for Leica Q3".
  - Clicking it strikes the row through, swaps the action for an emerald "15 days sooner" chip with an undo, and the primary goal's ETA, hero and chart update.
- With no primary goal, the action reads "Set a Primary Focus first" and is disabled.
- A footer line totals the redirect gains: "Redirecting Rs 18,500 a month and Rs 42,000 once brings Leica Q3 29 days sooner".

### 5.6 Surplus split (Cashflow, bottom right)
- A custom SVG flow: Net income → Fixed costs / Discretionary / **Surplus**, then the surplus fanning out to each goal's allocation and the leftover to the primary.
- Mono figures and hairline connectors. Widths animate on change.
- **Adjust allocation** button opens the drawer.

### 5.7 Vaults
- A wall of four "safe-deposit boxes", each a card with a brushed, engraved face.
- **Each box face shows:**
  - Vault name and institution type.
  - APY (mono).
  - Total.
  - A **live interest ticker**: an emerald mono figure to 6 decimals, updating every second.
  - The seal state.
- Tickers update through motion values or refs, **not** React state, so only the text node changes.
- **Drawer:** clicking a box slides its drawer out (spring, one open at a time). It reveals the goals stored inside, with amounts and a small stacked bar, plus free cash.
- **Seal:** a "Seal vault" button stamps a gold wax seal onto the face (scale 1.4 → 1, slight rotation, a ring burst). Money in a sealed vault drops out of Safe-to-Spend, and the header visibly ticks down.
- **Break seal:** a 2-second **press-and-hold** while an SVG ring fills. Releasing early springs the ring back. Hold Space or Enter for keyboard users. This is deliberate friction against impulse spending.
- Deposits into a sealed vault's goals are allowed; drawing free cash from it is not.

### 5.8 Footer
- An editorial tagline: "A private reserve for things worth waiting for."
- "Data stays in this browser."
- **Reset demo data** (inline confirm).

## 6. Seed data (exact; LKR, set in Colombo)
The story: the primary (Leica Q3) is about 71 days out, one goal is a long haul (OP-1 Field, about 19 months), there is one sealed vault, and there are enough subscriptions to tempt redirects. The exact values, and the test numbers they produce, are pinned in the implementation plan (Task 2).

**Monthly cashflow**
- Net income Rs 850,000.
- Fixed costs Rs 452,000: Rent 180,000, Groceries 72,000, Domestic help 35,000, Transport & fuel 42,000, Insurance 28,000, Utilities 24,000, Phone & internet 11,000, Loan 60,000.
- Impulse monthly average Rs 95,000.
- Recurring discretionary Rs 64,179.
- That gives a **surplus of Rs 238,821**.

**Goals**
| Goal | Category | Target | Saved | Allocation | Vault |
|---|---|---|---|---|---|
| Leica Q3 Camera | Equipment | Rs 2,150,000 | Rs 1,985,000 | Rs 40,000 (**Primary**) | Fixed Deposit Reserve |
| Tokyo Sabbatical Fund | Travel | Rs 3,200,000 | Rs 2,150,000 | Rs 65,000 | Treasury Bill Ladder |
| Emergency Liquidity Reserve | Reserve | Rs 3,600,000 | Rs 2,880,000 | Rs 60,000 | Fixed Deposit Reserve |
| Herman Miller Embody | Workspace | Rs 780,000 | Rs 552,000 | Rs 25,000 | Fixed Deposit Reserve |
| Teenage Engineering OP-1 Field | Studio | Rs 720,000 | Rs 380,000 | Rs 18,000 | Money Market Fund |

**Vaults**
| Vault | Kind | Rate | Free cash | Sealed |
|---|---|---|---|---|
| Everyday Buffer | Savings account | 3.00% | Rs 285,000 | no |
| Fixed Deposit Reserve | Fixed deposit | 8.50% | Rs 120,000 | no |
| Treasury Bill Ladder | Treasury bills | 7.90% | Rs 400,000 | **yes** |
| Money Market Fund | Unit trust | 8.75% | Rs 75,000 | no |

That gives **Safe-to-Spend Rs 480,000**.

**Ledger:** 14 items over the last ~3 weeks, with dates generated relative to the first load and then persisted.
- Recurring: Netflix, Spotify, a gym membership, Adobe Creative Cloud, YouTube Premium, iCloud+, a coffee subscription, a wine club.
- Impulse: Daraz earbuds, PickMe Food, an ODEL linen shirt, a bar tab, an airport lounge pass, a MagSafe charger.

## 7. Cross-cutting behaviour
- **Entrance:** one orchestrated page-load sequence with `staggerChildren: 0.06` and easing `[0.16, 1, 0.3, 1]`: header, hero figures rolling up, then the curve drawing in, then the first row of goal cards. Sections further down do **not** each fade and slide in. Below the fold, motion only answers the person's actions, plus the progress bars filling the first time a card is seen.
- **Springs:** use a small set of named spring presets (e.g. `snappy`, `soft`, `bouncy`) so motion feels like one system.
- **Noise:** a fixed full-viewport SVG `feTurbulence` overlay at `opacity: 0.03` with `pointer-events: none`.
- **Spotlight:** cards track the pointer with CSS vars (`--x`, `--y`). A radial-gradient border glow is masked to the 1 px border, plus a faint inner wash. It is disabled on touch.
- **Reduced motion:** `MotionConfig reducedMotion="user"`. Counters set directly with no rolling, the drawer fades, and tickers still update.
- **Accessibility:**
  - Everything works by keyboard, with visible gold focus rings.
  - The drawer is a proper dialog.
  - Sliders and press-and-hold are keyboard-operable.
  - Live regions announce money changes.
  - Graphite on obsidian meets AA for body text.
- **Persistence:**
  - Key `fluff-fund/state@1`, saved debounced (~250 ms).
  - A schema version is stored with the state. On a version mismatch or corrupt JSON, reseed.
  - If `localStorage` is unavailable, run in memory without errors.
- **Time:** "today" is the real clock. Interest uses the real time within the current month.

## 8. Approaches considered
- **A. React + Vite (chosen by the owner).** Everything is client-side (sample data, `localStorage`, motion), so it builds to static files with no server, and can be hosted on GitHub Pages later.
- **B. Next.js App Router.** Every component would be `"use client"` anyway. Server rendering can't see `localStorage`, so the rolling counters would flash from seed values to saved values on load unless extra guard code is added. Its main upside, one-click Vercel deploys, doesn't matter here.

## 9. Testing and verification
- **Vitest unit tests** for the finance module. They cover:
  - surplus
  - leftover and the Primary Focus sweep
  - rate, ETA, Funded and ∞ cases
  - the quick-fund draw order and caps
  - Safe-to-Spend with seals
  - days-faster for recurring and impulse redirects
  - the over-allocation trim
  - the projection series and markers
  - interest
- **Visual check:** before each feature commit, screenshot at 1440 px and 390 px with Playwright (Chromium is preinstalled) and look for layout breaks and console errors. Screenshots are not committed.
- `tsc --noEmit`, `vite build` and `vitest run` are green before every commit.

## 10. Left to the builder
- State container: a small store with selectors (e.g. Zustand) or context + reducer. The requirement is that tickers, hover and the chart don't re-render unrelated components.
- Component and file structure, naming, and the exact spring constants.
- Exact copy for toasts, tooltips and empty states, in the established tone (editorial, dry, a little wry).
- Exact seed numbers within the story above.
- Visual details of the engraved vault faces and the wax seal, within the palette.
