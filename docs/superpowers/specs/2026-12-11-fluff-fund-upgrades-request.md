# Fluff Fund upgrades: owner request (queued for 11 Dec 2026, 18:00 Asia/Colombo)

Status: request recorded 10 Dec 2026. Build starts after plan Tasks 3 to 9. A spec section and plan Tasks 10 to 12 get written from this file at that point.

## Owner decisions (10 Dec 2026)

- Start: 18:00 Asia/Colombo on 11 Dec 2026.
- Order: finish plan Tasks 3 to 9 first. These upgrades follow as new tasks, because they modify the header, Overview, Cashflow and Leak Analyzer those tasks build.
- Unassigned Cash pulse: orange accent (`--accent`, #FF7A1A dark, #B93D0A light). The request's `#D4AF37` gold is replaced, since the owner switched the palette to orange and teal.
- Currency: Sri Lankan rupees. The request's `$` examples become LKR (for example `$250` becomes `Rs 25,000`, `+ $15` becomes `+ Rs 1,500`, rounding to the nearest `$50` becomes the nearest `Rs 500`). Exact amounts get set in the spec section.
- Existing rules still bind: two themes, WCAG 2.2 AA, motion split (GSAP scroll, Framer interaction), reduced motion, `tabular-nums` on figures, integer cents, localStorage persistence under the existing key with a version bump and migration.

## The request (verbatim)

Now that the core layout and design system are in place, let's elevate the product mechanics by synthesizing the strongest behavioral features from **Copilot Money**, **Sequence**, **YNAB**, and **Qapital**—while strictly preserving our "Editorial Private Wealth" aesthetic (`#0A0A0C` canvas, `Instrument Serif` + `JetBrains Mono`, tactile minimalism).

Implement the following four upgrades across our existing components and state architecture:

### 1. Visual Cashflow Router (Inspired by Sequence)
- **What to build:** Add a dedicated interactive **"Routing Canvas"** view inside the `Cashflow` tab (using clean, custom animated SVG cubic-bezier connectors—no clunky third-party node libraries).
- **How it works:**
  - Left column: **Income Source Node** (e.g., Monthly Net Income).
  - Middle column: **Distribution Splitters** (Fixed Essentials, Discretionary Buffer, Goal Pool) with draggable percentage pills.
  - Right column: **Purchase Target Nodes** (connected to our active goals).
- **Visual Polish:** Animate subtle glowing light pulses traveling along the SVG paths from income to goals, proportional to the percentage allocated. Dragging a split percentage immediately recalculates downstream goal ETAs.

### 2. Zero-Based "Every Unit Has a Job" & Tradeoff Rebalancer (Inspired by YNAB)
- **What to build:** Upgrade the top-bar liquidity metric into an interactive **"Unassigned Cash"** pill.
- **Behavioral Mechanic:**
  - If `Unassigned Cash > 0`, give the pill a subtle champagne gold pulse (`#D4AF37`) prompting the user to assign it to a Purchase Target.
  - **Overspend / Goal Acceleration Rebalancer:** If a user boosts one Purchase Target beyond their available monthly surplus, don't just show a generic error—open a sleek inline **"Rebalance Tradeoff"** micro-popover showing which lower-priority goal's timeline will extend (e.g., *"Pull $250 from Tokyo Sabbatical (+14 days) to hit Leica Q3 18 days sooner"*), letting them confirm with one click.

### 3. Adaptive Pacing & Auto-Rollover Surplus (Inspired by Copilot Money)
- **What to build:** Add a **"Monthly Pacing & Rollover"** widget inside the Overview bento grid.
- **How it works:**
  - Show a crisp, custom SVG cumulative spend line comparing actual spending pace against the ideal linear budget pace for the current day of the month.
  - Include an **"Auto-Sweep Unspent Buffer"** toggle: any projected leftover discretionary budget at month-end automatically cascades into the user's #1 Priority Purchase Target, visually adding a dashed "Projected Rollover Boost" segment to that goal's progress bar.

### 4. "Guilty Pleasure" Micro-Rule Triggers (Inspired by Qapital)
- **What to build:** Enhance the **Expense & Leak Analyzer** with one-tap **Automated Savings Rules**.
- **How it works:**
  - Allow users to attach a rule to discretionary categories or merchants (e.g., *"Every time I skip takeaway coffee / dining out, route $15 to my Primary Goal"* or *"Round up impulse purchases to the nearest $50 into Vaults"*).
  - Add a tactile **"Trigger Rule Now" (`+ $15`)** micro-button right next to discretionary items so the user can manually log a skipped impulse purchase and watch the money animate straight into their active goal counter.

### 5. Execution & Git Hygiene
- Keep all new components strictly typed in TypeScript, persist all routing rules and rollover toggles in `localStorage`, and ensure every dynamic number uses `tabular-nums`.
- After implementing and verifying there are no TypeScript or build errors, create clean, atomic commits on `main` following our Conventional Commits pattern (e.g., `feat: add Sequence-inspired SVG cashflow router`, `feat: implement YNAB tradeoff rebalancer and Copilot rollover pacing`, `feat: add Qapital impulse-skip micro-rules`).
