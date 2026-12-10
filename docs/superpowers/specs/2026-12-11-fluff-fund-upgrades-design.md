# Fluff Fund upgrades: design (spec section 11)

Source: `2026-12-11-fluff-fund-upgrades-request.md` (owner request, verbatim, with owner decisions).
Base spec: `2026-12-10-fluff-fund-design.md`. Every rule there still binds: two themes, WCAG 2.2 AA, integer cents, Rs 1,000 allocation grid, the motion split, reduced motion, `tabular-nums` on figures.
Plan: Tasks 10 to 12 in `docs/superpowers/plans/2026-12-10-fluff-fund.md`.

Calls marked *(controller)* were made while writing this section. The owner can overturn any of them.

## 11.1 Data model v2

`AppState.version` becomes `2`. The storage key stays `fluff-fund/state@1`.

New fields:

| Field | Type | Seed | v1 migration |
|---|---|---|---|
| `profile.discretionaryBudgetCents` | `Cents` | 9,500,000 (Rs 95,000) | copies `impulseMonthlyAverageCents` |
| `autoSweep` | `boolean` | `false` | `false` |
| `rules` | `SavingsRule[]` | the 2 seed rules below | the 2 seed rules |

```ts
interface SavingsRule {
  id: string;
  kind: 'skip' | 'roundup';
  merchant: string | null;      // ledger merchant it attaches to; null = every impulse purchase
  label: string;                // sentence case, ≤ 40 chars
  amountCents: Cents;           // skip: the amount moved per trigger; roundup: the rounding unit
  targetVaultId: string | null; // null = the primary goal; else a vault id
  enabled: boolean;
  sweptIds: string[];           // roundup: ledger ids already swept
  movedCents: Cents;            // lifetime total this rule moved
}
```

Seed rules:
- `skip-dining`: kind `skip`, merchant `PickMe Food`, label "Skip a food delivery", Rs 1,500, primary goal, enabled.
- `roundup-impulse`: kind `roundup`, merchant `null`, label "Round up impulse buys to Rs 500", unit Rs 500, vault `money-market`, enabled.

The surplus formula changes one term. The planned discretionary budget replaces the historical average:
```
surplus = netIncome − fixedCosts − Σ(non-redirected recurring) − discretionaryBudget
```
The seed values are equal, so every existing figure holds (surplus Rs 238,821, leftover Rs 30,821, Leica Q3 ETA 19 Feb 2027 from 10 Dec 2026).

`loadState` validates every field of v2: profile numbers, every goal, vault, ledger and rule field, `primaryGoalId` as string or null, and `redirectedIds` as string[]. A valid v1 state is migrated. Anything else falls back to the seed. This closes the Task 6 deferred minor.

## 11.2 Routing canvas (Cashflow, inspired by Sequence)

A full-width card at the top of `#cashflow` (`col-span-12`, inside its own `<div data-rise>`). Heading (h3, serif): "Where each rupee goes".

**Columns at md and up:**
- **Left:** the income node, "Net income" with Rs 850,000.
- **Middle:** three splitter nodes, each with a percentage pill and the amount:
  - Fixed essentials: fixed costs plus non-redirected recurring, Rs 516,179, 60.7%.
  - Discretionary buffer: `discretionaryBudgetCents`, Rs 95,000, 11.2%.
  - Goal pool: the surplus, Rs 238,821, 28.1%.
- **Right:** one node per unfunded goal in grid order. Each shows its short name, its monthly rate and its ETA date. The primary node carries a star.

Below md the same nodes stack top to bottom (income, then splitters, then goals), and the connectors run vertically. No horizontal scroll at 320 px.

**Connectors:**
- Paths: SVG cubic Béziers (`M x1 y1 C mx y1, mx y2, x2 y2`, `mx` the horizontal midpoint; the vertical layout swaps axes). They are computed from node rects measured by a ResizeObserver, inside an `aria-hidden` overlay.
- Edges run income → each splitter and goal pool → each goal.
- Stroke width is proportional to the edge's share of income: 1.5 px minimum, 14 px maximum.
- Stroke colour is `color-mix(in srgb, var(--fg) 14%, transparent)`.

**Pulses:**
- Pulses run only on the money path to goals: income → goal pool, and goal pool → each goal.
- Each pulse is an overlay copy of the path: `pathLength="100"`, a 4-unit dash, round caps, and a CSS keyframe on `stroke-dashoffset` from 100 to 0 over 3.2 s, linear, infinite.
- Pulse count per path is `1 + round(share × 4)`, where share is the edge amount over the goal pool, or over income for the income edge. More money means more light on the path.
- Colours: income → pool in `--accent`, pool → goals in `--growth`. Each carries a 4 px drop-shadow glow of its own colour.
- CSS drives the pulses, so neither GSAP nor Framer touches these paths.
- `ui.livePaused` sets `animation-play-state: paused` (WCAG 2.2.2; the existing "Pause live figures" control). Under reduced motion there are no pulse overlays.

**Split pills:**
- Fixed essentials is locked. Its pill shows a 14 px Lucide `Lock` and "60.7%". Fixed costs come from the profile and are not set here.
- Discretionary buffer and goal pool are both `role="slider"`. They share one value, `discretionaryBudgetCents`.
  - Dragging the discretionary pill right raises the budget.
  - Dragging the goal pool pill right raises the pool, which lowers the budget.
- Range: Rs 0 to `maxDiscretionaryCents = income − essentials − Σ unfunded allocations`. With the seed that is Rs 125,821. The goal pool can never drop below the allocations already promised.
- Step Rs 1,000. Pointer drag maps 1 px to Rs 500, snapped to the step.
- Keys: Arrow ±Rs 1,000, PageUp/PageDown ±Rs 10,000, Home/End to the ends.
- `aria-valuetext`: "Discretionary buffer Rs 95,000, 11.2% of income".
- A 32 px "−" and "+" button flanks each draggable pill (WCAG 2.5.7: a single-pointer alternative to dragging).
- Percentages show one decimal.

**Live ETA:**
- Goal nodes recompute on every value change during a drag, so ETA dates update live.
- During a drag, the primary node shows a delta chip against the value at drag start, for example "+12 days" or "8 days sooner".
- On release (pointerup, or keyup after a key step), `announce("Goal pool Rs 238,821 a month. Leica Q3 now 19 Feb 2027.")` names the primary. With no primary it names the goal pool alone.
- The value persists through the existing save subscription.

## 11.3 Unassigned cash pill and rebalance tradeoff (inspired by YNAB)

**Unassigned cash** is `max(0, leftover)`. The base spec already sends the leftover to the primary goal; this pill asks the person to give it an explicit job.

**Pill** (`UnassignedPill`): a button "Unassigned" (Inter 11 px, muted) over the mono figure.
- Placement: in the header before Safe to spend at md and up. Below md it sits in the hero card under the headline metric. Exactly one copy is rendered at any width (`hidden`/`display:none` on the other), and no overflow at 320, 375, 768, 1024 or 1440 px.
- When the value is above Rs 0, a 1 px `--accent` ring shows. While motion is allowed and `ui.livePaused` is false, the ring also pulses: a CSS keyframe on a pseudo-element, opacity 0.6 → 0 and scale 1 → 1.35, 2.4 s, infinite. Under reduced motion or pause, the static ring alone carries the state.
- At Rs 0: no ring. The figure reads Rs 0 and the hidden suffix reads "all assigned".

**Popover** on click (`role="dialog"`, non-modal, labelled by its heading "Give it a job"; Framer opacity and y 6 → 0 with `springs.soft`):
- Line: "Rs 30,821 a month has no job. It goes to Leica Q3 until you assign it." With no primary: "It sits idle until you assign it."
- One button per unfunded goal showing the effect of assigning the whole amount to it, for example "Tokyo, 158 days sooner. Leica Q3 55 days later."
- For the primary itself: "Leica Q3, same date. Locks it in."
- A button `assignUnassigned(goalId)` adds the exact unassigned cents to that goal's allocation. The pill reaches Rs 0. *(controller)* This allocation may sit off the Rs 1,000 grid; the drawer slider snaps it on the next move.
- After assigning, announce "Rs 30,821 a month assigned to Tokyo.", close, and return focus to the pill. No undo toast (base ruling: allocations change back in the drawer).
- Esc or an outside click closes it, and focus returns to the pill.

**Rebalance tradeoff** (in the allocator drawer):
- Trigger: a slider sits at its limit and the person tries to go higher (drag past the end, ArrowRight/ArrowUp/PageUp/End at the limit). A visible link button "Pull from another goal" also shows under any slider at its limit while a donor exists (keyboard and screen reader discoverable).
- Donor *(controller)*:
  - Priority runs from the primary first, then grid order.
  - The donor is the lowest-priority unfunded goal, other than the boosted one and the primary, whose allocation exceeds the pull, so the donor keeps a rate.
  - If no goal exceeds the pull, the lowest-priority goal with any allocation becomes the donor, and the pull is capped at its allocation.
  - A `<select>` "Pull from" lists the other candidates.
- Pull amount: Rs 25,000, capped as above, floored to Rs 1,000.
- The inline group (`role="group"`, labelled "Rebalance tradeoff") reads: "Pull Rs 25,000 from Reserve (+261 days) to hit Leica Q3 19 days sooner." If the donor's rate falls to 0: "(pauses Reserve)".
  - Buttons: "Pull Rs 25,000" (`bg-accent-fill`, receives focus) and "Not now".
  - Confirming calls `rebalance(goalId, donorId, pullCents)`, which moves the allocation, and announces "Moved Rs 25,000 a month from Reserve to Leica Q3. Leica Q3 now 1 Feb 2027."
  - "Not now" or Esc closes the group, and focus returns to the slider.

## 11.4 Monthly pacing and rollover (Overview, inspired by Copilot Money)

A card in a new Overview row directly under the hero card (`grid grid-cols-12 gap-6`, card `col-span-12`, `<div data-rise>`). Heading "Monthly pacing". The chart sits on the left at lg; figures and the toggle on the right.

**Pacing math** (`monthPacing(state, now)`):
- `dayOfMonth = now.getDate()` and `daysInMonth` use local time (Colombo in the seed).
- `budget` is `discretionaryBudgetCents`.
- `spent` sums impulse ledger items dated from the 1st of this month through `now`. Redirected items count, because the purchase happened.
- `pace = round(budget × dayOfMonth / daysInMonth)`.
- `projectedSpend = spent + round(budget × (daysInMonth − dayOfMonth) / daysInMonth)`. The rest of the month is assumed to run on pace.
- `rollover = max(0, budget − projectedSpend)`, which equals `max(0, pace − spent)`.
- `overPace = max(0, spent − pace)`.

Seed on 10 Dec 2026: spent Rs 61,450 against a pace of Rs 30,645, so Rs 30,805 over pace and a rollover of Rs 0. The seed persona overspends, which is the leak analyzer's point. A fresh seed on 1 Dec shows a positive rollover.

**Chart:**
- SVG, full width, 160 px high.
- x runs over days 0 to `daysInMonth`; y runs from 0 to `max(budget, projectedSpend) × 1.1`.
- Ideal pace: a 1 px dashed muted line from (0, 0) to (end, budget).
- Actual: a cumulative step line through today, drawn in `--accent` when over pace and in `--growth` when on or under.
- Projection: a dotted continuation at pace slope from today to the month's end.
- Today: a hairline marker.
- The SVG is `role="img"` with an aria-label summary: "Rs 61,450 spent of Rs 95,000 by day 10 of 31. Rs 30,805 over pace."

**Figures:** spent, budget, and either "Rs 30,805 over pace" or "Rs 4,120 under pace", all mono.

**Toggle:** `role="switch"` labelled "Auto-sweep unspent buffer". Its description reads "Projected leftover goes to Leica Q3 at month end." It persists as `autoSweep`.
- On with rollover above 0: "Projected rollover boost Rs 4,120 to Leica Q3".
- On with rollover 0: "Nothing to sweep while spending runs over pace."
- With no primary: the toggle is disabled with "Star a goal to receive the sweep."

**Rollover on the model:**
- When `autoSweep` is on and a primary exists, the primary's `GoalModel.rolloverCents = rollover`. Every other goal gets 0.
- The ETA treats it like the impulse lump, as a projection and never a deposit: `toGo = remaining − boost − rollover`.
- The primary's goal card progress bar draws a dashed segment after the saved fill:
  - Width `rollover / target`, 6 px minimum when above 0.
  - `1px dashed var(--growth)`, transparent fill.
  - sr-only "Projected rollover boost Rs 4,120".

## 11.5 Savings micro-rules (Leak analyzer, inspired by Qapital)

**Math** (`src/lib/rules.ts`):
- `ruleMatches(rule, item)`: a `null` merchant matches impulse items; otherwise the merchant must match.
- `roundUpCents(amount, unit) = (unit − amount % unit) % unit`. Rs 4,650 to Rs 500 gives Rs 350.
- `pendingRoundUpCents(state, rule, now)`: the round-ups of matching impulse items dated this month, minus `sweptIds`. The seed on 10 Dec gives Rs 550: PickMe Rs 350 plus ODEL Rs 200, with Daraz at Rs 0.

**Triggering:**
- Skip rule: moves `amountCents` from vault free cash into the primary goal through `planDeposit`. It returns null with no primary, a funded primary, or too little free cash.
- Round-up rule: moves the pending amount from the Everyday Buffer's free cash into the target vault's free cash, and adds the items to `sweptIds`. It returns null when the buffer is sealed, short of cash, or the pending amount is 0.
- Both add to `movedCents`. Both are deposits, so each gets a toast with Undo (base spec §7, 3.3.4): "Rs 1,500 moved to Leica Q3".

**UI inside the leak analyzer card:**
- **Row button:** each impulse row with an enabled matching skip rule gets a micro-button "+ Rs 1,500" (32 px high, `--control` border, mono figure). Its accessible name is "Log a skipped PickMe Food purchase: move Rs 1,500 to Leica Q3". It is disabled with a reason in its description when the plan is null.
- **Savings rules panel** below the list, headed "Savings rules":
  - A primary goal counter at the top: short name and saved amount through `Odometer`.
  - One row per rule: a switch (enabled), the label, the destination, "Rs 6,000 moved so far", and a delete button with a two-step inline confirm.
  - The round-up row adds "Rs 550 waiting" and a button "Trigger rule now (+ Rs 550)".
- **Flight:** on a trigger, a chip "+ Rs 1,500" flies from the pressed button to the counter (Framer, 600 ms, `springs.soft`, a fixed-position overlay that is `aria-hidden`). The counter rolls on landing. Under reduced motion the chip does not fly, and the counter just updates.
- **Announce:** "Rs 1,500 moved to Leica Q3. Skipped PickMe Food."
- **"Add a rule"** opens an inline form:
  - Kind: Skip or Round up, a radio group.
  - Applies to: a select of impulse merchants, plus "Every impulse purchase" for round-ups.
  - Amount: Rs, default 1,500, from Rs 100 to Rs 50,000. Round-up units are a select: Rs 100, Rs 500 or Rs 1,000, default 500.
  - Destination: the primary goal for a skip; a vault select defaulting to Money Market Fund for a round-up.
  - Errors are named inline (WCAG 3.3.1). The label is generated from the fields and is editable.
  - At most 8 rules.

## 11.6 Motion split for these features

| Motion | Library |
|---|---|
| Scroll reveals of the new cards | GSAP through `[data-rise]` (Task 8's batch picks them up) |
| Route pulses and the pill pulse | CSS keyframes |
| Popovers, the inline tradeoff, chip flight, odometers | Framer Motion |

No element gets two libraries on one property.

## 11.7 Calls left to the builder

- Node and pill styling inside the existing tokens.
- The exact y-axis tick marks on the pacing chart (at most 3).
- The vertical connector geometry below md.
