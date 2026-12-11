# Fluff Fund

Fluff Fund is a single-page personal-finance app that tracks a private reserve in Sri Lankan rupees (LKR). It shows purchase goals, vault interest, a savings projection and the monthly cash flow, in dark and light themes. Amounts read `Rs 238,821`, negatives `−Rs 5,000`, dates day-first (`19 Feb 2027`). Money is stored as integer cents (Rs 1 = 100).

## Features

- Hero total with odometer figures, a keyboard-steppable projection chart and a "Pause live figures" button.
- Purchase targets: up to 8 goals, one Primary Focus that receives the unassigned surplus, quick deposits of Rs 10,000 and Rs 50,000 with Undo.
- Allocator drawer: new goal form and allocation sliders in steps of Rs 1,000.
- Leak analyzer: redirect a recurring or one-off expense to the Primary Focus and see the days it saves.
- Surplus split: how each month's surplus is divided across goals.
- Vaults: live interest tickers, sealing, and a two-second hold (or Enter and Space, then a confirm) to break a seal.
- Routing canvas (Cashflow): income flows through draggable split pills to your goals, and each goal's date updates as you drag.
- Unassigned Cash pill and tradeoff rebalancer: assign leftover surplus to a goal, or pull a monthly amount from a lower-priority goal and see both dates move.
- Monthly pacing and auto-rollover (Overview): spending against the month's pace, with an optional sweep of the unspent buffer to the Primary Focus.
- Savings micro-rules (Leak analyzer): "+ Rs 1,500" on a skipped impulse purchase moves money to the Primary Focus, and a round-up rule sweeps spare change into a vault. Each move has Undo.
- Intro, opening timeline and scroll motion (GSAP and Locomotive Scroll), plus Framer Motion responses to your actions.
- Film grain and a pointer spotlight on card borders. The spotlight is off on touch devices.

## Commands

```sh
npm install
npm run dev        # development server
npm test           # unit tests (vitest)
npm run build      # type check and production build
npm run preview    # serve the build on http://localhost:4173
node scripts/shoot.mjs <outDir>   # needs the preview server and Playwright
node scripts/contrast.mjs         # contrast table against src/index.css
```

`scripts/shoot.mjs` takes screenshots in both themes at 320, 390, 768 and 1440 px, checks for horizontal overflow and clipped text (also at 400% zoom), runs axe-core for WCAG 2.2 AA in both themes, walks the keyboard table below and exits 1 on any failure.

## Your data

Data stays in this browser (localStorage key `fluff-fund/state@1`). Saved data from before these upgrades (version 1) upgrades to version 2 under the same key on load, and gains the two seed savings rules. Nothing is sent anywhere. "Reset demo data" in the footer restores the seed data after a confirm. The theme follows your device until you pick one with the header toggle. That choice is stored separately (`fluff-fund/theme`), so Reset leaves it alone.

## Accessibility

The target is WCAG 2.2 AA in both themes. Axe-core reports no violations for the `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` and `wcag22aa` rule sets, with the drawer closed and open. The full audit is in `docs/design/accessibility-audit.md`.

- "Pause live figures" stops the interest tickers, the pulse and the shimmer. Press it again to resume.
- With reduced motion on, there is no intro, no scroll or smooth-scroll effect, no spotlight, and every element shows in its final state.
- Money changes have an Undo. Toasts with Undo stay until dismissed. Confirms stay armed until focus leaves or you press Esc.
- The layout works from 320 px to 1440 px and at 400% zoom without horizontal scrolling.

### Keyboard map

| Element | Tab order | Enter / Space | Escape | Arrow keys |
|---|---|---|---|---|
| Skip to content | 1 | Jumps to `main` | none | none |
| Brand link | 2 | Scroll to top | none | none |
| Nav tabs | 3 to 6 | Glide to section, focus its heading | none | none |
| Theme toggle | 7 | Switch theme, announce it | none | none |
| New goal | 8 | Open drawer on New goal | none | none |
| Pause live figures | in hero | Pause or resume tickers, pulse, shimmer | none | none |
| Projection chart | in hero | none | Hide tooltip | Left and right step markers, Home and End jump to the ends |
| Star toggle | per card | Set or clear Primary Focus | none | none |
| Quick-fund | per card | Deposit; toast with Undo | none | none |
| Card menu | per card | Open popover, focus first item | Close, refocus trigger | Up and down move between items |
| Allocation slider | in drawer | none | Close drawer | Left and right Rs 1,000, Shift Rs 10,000, Home and End |
| Filters | ledger | Select filter | none | none |
| Redirect / Undo | per row | Toggle redirect | none | none |
| Vault chevron | per vault, before the hold button | Open or close its drawer | none | none |
| Hold to break seal | per sealed vault, after the chevron | Open confirm, focus "Break seal" | Cancel confirm | none |
| Drawer | modal | none | Close, return focus | Tabs: left and right |
