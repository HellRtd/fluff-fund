# Fluff Fund — Design

**Date:** 2026-12-10
**Repo:** `HellRtd/fluff-fund` (cloned at `/home/user/fluff-fund`, branch `main`)
**Status:** Approved 2026-12-10. Revised the same day at the owner's request for Sri Lankan rupees, a light theme, an orange and teal palette, GSAP and Locomotive Scroll motion, and WCAG 2.2 AA conformance; also revised after a design-critique pass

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
- **Motion, in three parts** *(owner's request: Awwwards-grade GSAP and Locomotive Scroll motion; details in §7)*:
  - `gsap` 3.15 with `@gsap/react` (`useGSAP`), plus the plugins bundled in the public package: ScrollTrigger, SplitText, DrawSVGPlugin and CustomEase. GSAP runs the intro, the opening sequence and everything tied to scroll position.
  - `locomotive-scroll` 5 (built on Lenis): smooth, inertial page scrolling, anchor scrolling and `data-scroll-speed` parallax. It runs on GSAP's ticker so the two never drift apart.
  - `framer-motion`: everything that answers the person's actions (springs, `layout`/`layoutId`, `AnimatePresence`, drag, motion values).
  - The rule: GSAP and Locomotive own scroll and timelines; Framer Motion owns interaction. The two never animate the same property of the same element: GSAP moves a wrapper, Framer Motion the element inside it.
- `lucide-react`, always `strokeWidth={1.5}` and used sparingly.
- Self-hosted fonts via Fontsource: `@fontsource/instrument-serif` (regular and italic), `@fontsource-variable/inter`, `@fontsource-variable/jetbrains-mono`.
- Vitest for the finance engine.

**Palette** *(owner's request: orange primary, teal secondary, dark and light themes; exact shades and the light values are my calls)*

The brief's dark structure stays: an obsidian canvas, near-black cards with a hairline border and a top-edge glow, and glass for the header and tooltips. Orange replaces gold as the primary accent and teal replaces emerald as the secondary, growth-only colour. Every value is a CSS variable with a dark and a light setting.

| Token | Dark | Light | Use |
|---|---|---|---|
| canvas | `#0A0A0C` | `#EFEFF2` | page background (cool porcelain in light, not warm cream) |
| surface | `#121215` | `#FFFFFF` | cards and drawer; hairline border, plus a radial top-edge glow in dark only |
| ink | `#F4F4F6` | `#0A0A0C` | primary text |
| muted | `#8A8F98` | `#5D626C` | secondary text, axis labels |
| fg | `#FFFFFF` | `#0A0A0C` | hairlines and tints, always at an alpha (borders 8%, wells 4–10%) |
| control | `#6E737C` | `#767B85` | borders that must be seen: form fields, the selected nav and filter pill, outline buttons that carry state (3:1 or better) |
| accent (orange) | `#FF7A1A` | `#B93D0A` | **primary**: progress fills, Primary Focus, stars, chart line, focus rings, orange text |
| accent fill | `#FF7A1A` | `#FF7A1A` | large orange fills, always with `#0A0A0C` text: "New goal", "Mark purchased", the surplus segment, wax seals |
| growth (teal) | `#14B8A6` | `#0F766E` | **secondary, growth only**: interest tickers, "days sooner", positive deltas |
| glass | white at 5% | white at 72% | header and tooltips, with `backdrop-blur-md` |
| plate | `#0D0D10` | `#F4F4F6` | vault balance plates, with inner shadows |

**Themes** *(owner's request)*
- The first visit follows the device (`prefers-color-scheme`). A 44 px sun/moon button in the header switches theme, and the choice is remembered under its own key, `fluff-fund/theme`, so "Reset demo data" leaves it alone.
- A tiny inline script in `index.html` sets `data-theme` on `<html>` before first paint, so there is no flash of the wrong theme.
- Switching cross-fades colours over 400 ms (instant under reduced motion). Charts, odometers and sliders read CSS variables, so nothing re-renders.
- The canvas comp shows both: "Desktop — dark" and "Desktop — light".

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
- The area under the projection curve is a flat 6% orange fill, not a gradient wash.

**Git workflow** (from the owner's spec, extended)
1. `docs: add fluff-fund design spec`, then `docs: add implementation plan and LKR design revisions` and a docs commit for these revisions
2. `chore: initialize project structure, design tokens, and typography`
3. `feat: add finance engine, seed data, and app store` (*added by me: the money model deserves its own tested commit*)
4. `feat: build bento layout, hero liquidity metric, and SVG velocity curve`
5. `feat: implement interactive purchase target cards with quick-fund physics`
6. `feat: add cashflow allocator drawer with tactile sliders and new-goal form` (*the owner's fourth message, split in two*)
7. `feat: add expense leak analyzer, surplus split, and localStorage persistence` (*the second half of it*)
8. `feat: add vaults wall with live interest tickers and press-to-break seals` (*added by me: Vaults wasn't in the owner's list*)
9. `feat: add GSAP intro, opening timeline, and scroll choreography` (*added for the owner's motion request*)
10. `style: apply fractal noise texture, spotlight hover borders, and staggered animations`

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
 Fluff Fund   [Overview · Targets · Cashflow · Vaults]   Safe to spend Rs 480,000  (☀) [+ New goal]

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
- Floating glass header: the glass token with `backdrop-blur-md`, hairline border, rounded-full.
- After the first ~80 px of scroll a ScrollTrigger compacts it: padding shrinks and the glass grows more opaque. It stays visible, because Safe-to-Spend matters while quick-funding.
- **Left:** the brand mark.
- **Center:** a pill-shaped segmented control (`Overview · Purchase Targets · Cashflow · Vaults`).
  - The active pill is a shared `layoutId` element that springs between tabs.
  - The tabs are magnetic: each label drifts a few px toward the cursor on a spring.
  - The active tab follows the section in view (one ScrollTrigger per section). Clicking a tab glides there with Locomotive's `scrollTo` (1.2 s, the house ease) and moves focus to the section heading.
  - The selected tab carries a 1 px inset ring in the control colour, not just a tint.
- **Right:**
  - The live **Safe-to-Spend** figure: rolling mono digits and a small pulsing "live" dot.
  - A 44 px sun/moon button that switches theme.
  - A tactile **+ New Goal** CTA: orange fill with dark text, and a press-down spring.
- **Mobile (< md):** the segmented control moves to a floating pill at the bottom of the viewport. The header keeps the brand, Safe-to-Spend and a compact "+" button.

### 5.2 Hero metric and velocity canvas (Overview)
One full-span card (radius 32 px). The figures sit in a row **above** a full-width curve, so the big number reads as the curve's starting point: Total Allocated Capital on the left, Monthly Savings Velocity right-aligned, the chart across all 12 columns, and the stat row at the bottom. On mobile everything stacks.

**Metrics**
- **Total Allocated Capital** (Σ saved), in oversized Instrument Serif (`clamp(40px, 8vw, 112px)`, sized so `Rs 7,947,000` fits on one line down to a 320 px viewport).
- **Monthly Savings Velocity**, slightly smaller.
- A small stat row in mono: next goal to complete, goals funded, interest earned this month (teal ticker) with a **Pause live figures** button beside it (see §7, Accessibility).
- **Rolling counter:** an odometer in which each digit is a fixed-width column of 0–9, translated on a spring. It rolls up from 0 on first load and re-rolls on every change.
- As the hero scrolls away, its figures trail the page slightly (Locomotive `data-scroll-speed`) and fade a little (a GSAP scrub).

**Chart**
- The projection series from §4, drawn as a monotone cubic spline (no overshoot).
- An orange stroke over a flat 6% orange area fill.
- The path draws in during the opening sequence (DrawSVG), and each goal marker lights up as the line reaches it. After that, the path morphs when state changes.
- Minimal axes: 3 hairline gridlines with mono value labels and month labels along the bottom.
- Goal-completion markers: small rings with short goal names.

**Chart hover**
- A vertical crosshair follows the pointer.
- It is **magnetic**: it snaps to a completion marker within ~24 px, otherwise to the nearest sample point.
- A floating glass tooltip shows the exact date, the projected balance and, at a marker, "Leica Q3 funded".
- Touch: tap or drag to scrub (dragging is never required).
- Keyboard: the chart is one tab stop; ←/→ step between goal markers and Home/End jump to the ends, with the readout announced politely.
- Screen readers get a summary label plus a list of milestones ("Leica Q3 fully funded by 19 Feb 2027").

### 5.3 Purchase target cards (Targets, the core feature)
An asymmetric bento grid. The **Primary Focus card moves to the first slot and spans wider** (6 of 12 columns on desktop), animated with `layout`. The others are 3–4 columns, and on mobile they are 1 column.

Each card shows:
- Category tag (small sentence-case pill), goal name (serif), target price, saved amount.
- ETA: date (`19 Feb 2027`) plus "in 2.3 mo", and the monthly rate. On the primary card the rate is split as "Rs 40,000 plus Rs 30,821 leftover".
- **Segmented liquid progress bar:**
  - About 20 pill segments. Filled ones are orange, and the leading partial segment holds a liquid fill with a slow shimmer (three sweeps after each change, then still).
  - On mount, segments fill in sequence on a stagger.
  - On deposit, the fill springs to its new level.

**Quick-fund**
- Buttons `+ Rs 10,000` and `+ Rs 50,000`. On press:
  - A spring "bounce" (scale ≈ 0.94 → 1).
  - A ghost "+Rs 50,000" floats up and fades.
  - Saved, ETA, hero numbers, chart and header Safe-to-Spend all roll to their new values.
- Rules are in §4.
- An `aria-live` region announces "Added Rs 50,000 to Leica Q3. New ETA 19 February 2027."
- The button's accessible name starts with its visible text ("+ Rs 50,000 to Leica Q3").
- When a button is disabled, the reason is shown as visible text under the row ("Not enough safe to spend."), not only in a tooltip.
- Every deposit can be undone: its toast carries **Undo**, and that toast stays until dismissed or replaced.

**Primary Focus toggle**
- A star button with the label "Primary Focus". Setting it clears any other primary, triggers the layout reorder and gives the card an orange ring and label.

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
  - Keyboard: ←/→ ±Rs 1,000, Shift ±Rs 10,000, Home/End. Exposed as `role="slider"` with `aria-valuenow`/`min`/`max` and `aria-valuetext` ("Rs 40,000 a month").
  - Dragging is never required: clicking or tapping anywhere on the track moves the thumb there (WCAG 2.5.7).
  - **Over-allocation is impossible.** The thumb's travel stops at `allocation + leftover`, and the track beyond that is shown hatched/locked. Dragging into it rubber-bands the thumb back with a spring.
- **Per goal:** a live "Months to purchase" countdown (rolling digits) and the ETA date.
- **Changes apply live** and persist (cards behind update in real time). A "Revert" button restores the allocations from when the drawer opened. *(My call; no separate Save step.)*

**New goal tab** (a real form with validation)
- **Name:** required, ≤ 40 chars.
- **Category:** preset tags `Equipment`, `Travel`, `Reserve`, `Workspace`, `Studio`, `Home`, or a custom tag.
- **Target price:** required, > Rs 0, ≤ Rs 100,000,000.
- **Starting amount:** optional, ≤ target and ≤ Safe-to-Spend. It is drawn exactly like a quick-fund.
- **Vault:** select, defaulting to Fixed Deposit Reserve.
- **Monthly allocation:** slider capped at the current leftover.
- **"Make this my Primary Focus":** checkbox.
- Every field has a visible label. Errors appear as text under the field, are tied to it with `aria-describedby`, and focus moves to the first invalid field on submit.
- **On submit:** the drawer closes, the page scrolls to Targets, focus moves to the new card's heading, and the card enters with a highlight pulse.

### 5.5 Expense and leak analyzer (Cashflow, bottom left)
- A minimalist ledger of recent discretionary spending: date (mono), merchant, a small type tag, and the amount (mono, right-aligned).
- Filter pills All, Recurring and Impulse, with a sliding `layoutId` indicator; the selected pill also carries a control-colour ring. Rows animate in and out with `AnimatePresence` and `layout`.
- The ledger is a list (`<ul>`), one `<li>` per transaction.
- **Redirect to goal** action on each row:
  - Hovering or focusing it previews "15 days sooner for Leica Q3".
  - Clicking it strikes the row through, swaps the action for a teal "15 days sooner" chip with an undo, and the primary goal's ETA, hero and chart update.
  - Button names start with the visible text ("Redirect 15 days sooner: Fitness club, Rs 18,500.00").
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
  - A **live interest ticker**: a teal mono figure to 6 decimals, updating every second until paused.
  - The seal state.
- Tickers update through motion values or refs, **not** React state, so only the text node changes.
- **Drawer:** clicking a box slides its drawer out (spring, one open at a time). It reveals the goals stored inside, with amounts and a small stacked bar, plus free cash.
- **Seal:** a "Seal vault" button stamps an orange wax seal onto the face (scale 1.4 → 1, slight rotation, a ring burst). Money in a sealed vault drops out of Safe-to-Spend, and the header visibly ticks down.
- **Break seal:** a 2-second **press-and-hold** while an SVG ring fills. Releasing early springs the ring back. This is deliberate friction against impulse spending.
  - A click or tap that ends before 2 s, and Enter or Space on the keyboard, open an inline confirm instead: "Break the seal on Treasury Bill Ladder?" with **Break seal** and **Keep sealed**. Focus moves to Break seal and returns to the vault's control afterwards. Holding a key for 2 s would fail WCAG 2.1.1 (no timed keystrokes), so the keyboard never has to hold.
- Deposits into a sealed vault's goals are allowed; drawing free cash from it is not.

### 5.8 Footer
- An editorial tagline: "A private reserve for things worth waiting for."
- "Data stays in this browser."
- **Reset demo data** (inline confirm that stays armed until focus leaves the button or Esc; no timer).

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
- **Motion** *(owner's request: Awwwards-grade GSAP and Locomotive Scroll; this replaces the earlier "no per-section reveals" rule)*. One system with one ease, `[0.16, 1, 0.3, 1]` (a GSAP `CustomEase` named `fluff`), and one stagger, 0.06 s.
  - **Smooth scroll:** Locomotive Scroll (Lenis) with `lerp` 0.1 on wheel and trackpad. Touch keeps native scrolling, and Locomotive turns parallax off on touch. Keyboard scrolling, find-in-page and focus scrolling stay native. While the drawer is open, the page stops scrolling (`stop()`/`start()`) and the drawer panel carries `data-lenis-prevent`, so the wheel scrolls the drawer.
  - **Intro (first visit per session, at most 1.4 s):** a curtain in the canvas colour shows the serif wordmark "Fluff Fund", its letters rising from a mask (SplitText chars). An orange hairline draws beneath it, then the curtain lifts (clip-path) straight into the opening. Any key press or click skips it, the page underneath is `inert` until it ends, and later visits in the same session skip it (`sessionStorage`).
  - **Opening (one GSAP timeline):** the header drops in; the hero labels rise line by line from masks (SplitText); the odometers roll up; the curve draws (DrawSVG) and each goal marker lights up as the line passes it; the first row of goal cards rises with the stagger.
  - **Scroll moments (ScrollTrigger; each plays once unless marked scrubbed):**
    - Section titles rise line by line from masks as they enter, with their intros following 0.1 s later. Titles also trail the page slightly (`data-scroll-speed`).
    - Goal cards below the first row and the vault boxes rise in, a row at a time, with the stagger; their progress segments fill in sequence as they appear.
    - **The pour (scrubbed):** as the Surplus split card crosses the viewport, the income bar grows, the funnel fills downward and the split bar fills goal by goal, tied to scroll position.
    - Vaults sealed when the page loads stamp their wax seal (scale 1.5 → 1, a small rotation) the first time they appear.
    - **Footer (scrubbed):** "A private reserve for things worth waiting for." brightens word by word from 15% to full as it scrolls up.
  - **Interaction (Framer Motion, as in §5):** magnetic nav pill, quick-fund bounce and ghost amount, progress springs on deposit, bento reflow when the primary changes, the drawer, slider rubber-band, hold-to-break ring, filter indicator, rows in and out, toasts.
  - **Never:** pinned sections that trap the reader, scroll-jacking beyond Lenis smoothing, motion on a figure while it updates, or anything that flashes more than three times a second.
- **Springs:** use a small set of named spring presets (e.g. `snappy`, `soft`, `bouncy`) so motion feels like one system.
- **Noise:** a fixed full-viewport SVG `feTurbulence` overlay at `opacity: 0.03` with `pointer-events: none`.
- **Spotlight:** cards track the pointer with CSS vars (`--x`, `--y`). A radial-gradient border glow is masked to the 1 px border, plus a faint inner wash. It is disabled on touch.
- **Reduced motion:** every GSAP effect is created inside `gsap.matchMedia()` under `(prefers-reduced-motion: no-preference)`. Under `reduce`: Locomotive is not created (native scrolling), there is no intro, all text, bars and seals render in their final state, scrubbed moments show their end state, and `MotionConfig reducedMotion="user"` makes Framer Motion instant. Counters set directly, the drawer fades, and tickers still update.
- **Accessibility: WCAG 2.2 Level AA** *(owner's request; a hard requirement, checked in both themes)*. The audit behind these rules is `docs/design/accessibility-audit.md`.
  - **Structure (1.3.1, 2.4.1, 2.4.6):** landmarks `header`, `nav`, `main`, `footer`; a "Skip to content" link first in the tab order; one `h1` ("Fluff Fund", visually hidden), an `h2` per section (Overview is visually hidden) and `h3` per card. The ledger and legends are lists; the chart has a text summary and a milestone list.
  - **Contrast (1.4.3, 1.4.11):** text is at least 4.5:1 in both themes, and the palette table is built to it. Controls, focus rings, progress fills, the chart line and selected states are at least 3:1 against what is next to them. Selected pills carry a control-colour ring, because a 10% tint alone is only about 1.3:1. Disabled controls are exempt but still explain themselves in text.
  - **Colour alone (1.4.1):** every state colour has a second cue: strikethrough plus a "sooner" label on redirects, the hatched pattern plus the word "Leftover", the percentage beside every progress bar, labels on chart markers, the wax seal plus "Sealed".
  - **Reflow, zoom and spacing (1.4.4, 1.4.10, 1.4.12):** works at 320 px wide and at 400% zoom with no horizontal scrolling; the hero figure shrinks to fit. Odometer slots clip vertically only, so user letter-spacing cannot cut digits off.
  - **Hover and focus content (1.4.13):** the chart tooltip stays while the pointer is over the chart and closes with Esc; popovers open on click, never on hover.
  - **Keyboard (2.1.1, 2.1.2, 2.4.3, 2.4.7):** everything works by keyboard with no timed keystrokes, including breaking a seal (§5.7). The drawer traps focus while open, closes with Esc and returns focus to its trigger. Focus rings are 2 px orange with a 3 px offset.
  - **Focus not obscured (2.4.11):** `scroll-padding-top` clears the sticky header and `scroll-padding-bottom` clears the mobile nav pill and the toast, so a focused control is never hidden behind them.
  - **Moving and updating content (2.2.2):** the live interest tickers and the pulsing "live" dot run until the person presses **Pause live figures** (in the hero stat row), which stops every ticker, the pulse and the shimmer at once. The shimmer runs three sweeps after a change, then stops; the intro is shorter than 5 s.
  - **Time limits (2.2.1):** nothing the person must act on disappears on a timer. Toasts with **Undo** stay until dismissed or replaced; inline confirms stay armed until focus leaves.
  - **Pointer (2.5.2, 2.5.3, 2.5.7, 2.5.8):** actions complete on release; releasing early cancels a seal break. Accessible names start with the visible text. Sliders and the chart work with single taps, without dragging. Targets are 44 px, and nothing interactive is smaller than 24 px.
  - **Forms and errors (3.3.1, 3.3.2, 3.3.3, 3.3.4):** visible labels, text errors with a suggested fix, and focus moved to the first error. Changes to saved data are reversible: deposits, deletes and purchases have **Undo**, redirects and seals toggle back, and Reset asks first.
  - **Names, roles and status (4.1.2, 4.1.3):** custom controls expose their role and state (`role="slider"` with `aria-valuetext`, `aria-pressed` on the star and filters, `aria-expanded` on vault drawers, `aria-current` on the nav). A polite live region announces deposits, redirects, seals and theme changes. SplitText keeps the original text readable to screen readers (`aria: "auto"`).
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
- **Visual check:** before each feature commit, screenshot at 1440 px and 390 px in both themes with Playwright (Chromium is preinstalled) and look for layout breaks and console errors. Screenshots are not committed.
- **Accessibility check:** an axe-core scan (`@axe-core/playwright`, tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`) in both themes with zero violations; a 320 px reflow check; a reduced-motion pass that finds nothing left at `opacity: 0`; a keyboard pass through the whole page; and a drawer-open wheel test. Automated scans find only part of the problems, so the final review also walks the page with VoiceOver.
- `tsc --noEmit`, `vite build` and `vitest run` are green before every commit.

## 10. Left to the builder
- State container: a small store with selectors (e.g. Zustand) or context + reducer. The requirement is that tickers, hover and the chart don't re-render unrelated components.
- Component and file structure, naming, and the exact spring constants.
- Exact copy for toasts, tooltips and empty states, in the established tone (editorial, dry, a little wry).
- Exact seed numbers within the story above.
- Visual details of the engraved vault faces and the wax seal, within the palette.
