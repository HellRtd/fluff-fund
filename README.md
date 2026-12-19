# Fluff Fund

Fluff Fund is a single-page personal-finance app that tracks a private reserve in Sri Lankan rupees (LKR). It shows purchase goals, vault interest, a savings projection and the monthly cash flow, in dark and light themes. Amounts read `Rs 238,821`, negatives `−Rs 5,000`, dates day-first (`19 Feb 2027`). Money is stored as integer cents (Rs 1 = 100).

For setup, architecture, the money model, decisions and open items, read the handover in [`docs/handover/`](docs/handover/README.md). The rules every change follows are in [`docs/architecture.md`](docs/architecture.md).

The design system is [`docs/design-system/`](docs/design-system/README.md): tokens, type, colour and component rules. `npm run check:design` fails on any colour, size, radius or icon stroke outside it.

## Features

- Hero total with odometer figures, a keyboard-steppable projection chart and a "Pause live figures" button.
- Purchase targets: up to 8 goals, one Primary Focus that receives the unassigned surplus, quick deposits of Rs 10,000 and Rs 50,000 with Undo.
- Allocator drawer: new goal form and allocation sliders in steps of Rs 1,000.
- Leak analyzer: redirect a recurring or one-off expense to the Primary Focus and see the days it saves.
- Surplus split: how each month's surplus is divided across goals.
- Vaults: live interest tickers, sealing, and a slide (or a tap, Enter or Space, then a confirm) to break a seal and release its free cash.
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
npm run check:contrast            # contrast table against src/index.css
npm run check:design              # tokens, type scale, radii and icon strokes
npm run check:budget              # first-load JavaScript under 250 kB gzip, no file over 500 kB; run after build
npm run check:browser -- <outDir> # full browser checks; needs the preview server
SHOOT_QUICK=1 npm run check:browser -- <outDir>   # the quick group CI runs
```

`scripts/shoot.mjs` takes screenshots in both themes at 320, 390, 768, 1024 and 1440 px, checks for horizontal overflow and clipped text (also at 400% zoom), runs axe-core for WCAG 2.2 AA in both themes, walks the keyboard table below and exits 1 on any failure. The full run takes about 15 minutes. `SHOOT_QUICK=1` runs a 3 minute group: axe at 1440 and 390 px, reflow at 320 px, the first Tab, the keyboard table, a check that using the app sends no network request after load, a backup download, rejected file and restore, and a count of interval fires and frame callbacks on an idle page (0 of each while live figures are paused).

CI (`.github/workflows/ci.yml`) runs on every push and pull request to `main`: the unit tests in UTC and in Asia/Colombo, the build, `check:budget`, `check:contrast`, `check:design` and the quick browser group. Screenshots are uploaded when a step fails.

## Your data

Data stays in this browser (localStorage key `fluff-fund/state@1`). Saved data from before these upgrades (version 1) upgrades to version 2 under the same key on load, and gains the two seed savings rules. Nothing is sent anywhere. "Reset demo data" in the footer restores the seed data after a confirm. The theme follows your device until you pick one with the header toggle. That choice is stored separately (`fluff-fund/theme`), so Reset leaves it alone.

Back up your data. Clearing site data, or a browser that evicts storage, deletes everything. "Download backup" in the footer saves `fluff-fund-backup-YYYY-MM-DD.json`, the full state as JSON, and asks the browser to keep this site's storage. "Restore backup" reads such a file through the same checks as a load, so a version 1 backup upgrades too. A restore shows a toast with Undo. A file over 1 MB, or one that is not a Fluff Fund backup, changes nothing and says so.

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
| Unassigned pill | 7 from md; below md in the hero, after the total | Open "Give it a job", focus its first option | Close, refocus the pill | none |
| "Give it a job" options | in its dialog, one per unfunded goal | Assign the whole amount, announce it, close, refocus the pill | Close, refocus the pill | none |
| Theme toggle | 8 | Switch theme, announce it | none | none |
| New goal | 9 | Open drawer on New goal | none | none |
| Pause live figures | in hero | Pause or resume tickers, pulse, shimmer | none | none |
| Projection chart | in hero | none | Hide tooltip | Left and right markers, Home/End ends |
| Star toggle | per card | Set or clear Primary Focus | none | none |
| Quick-fund | per card | Deposit; toast with Undo | none | none |
| Card menu | per card | Open popover, focus first item; after Delete, focus moves to the next card heading (else the previous, else the section title) | Close, refocus trigger | Up and down items |
| Allocation slider | in drawer | none | Close drawer | Left and right Rs 1,000, Shift Rs 10,000, Home/End; at the limit right, up/PageUp/End open the rebalance tradeoff |
| Pull from another goal | in drawer, under a slider at its limit | Open the rebalance tradeoff, focus "Pull" | none | none |
| Rebalance tradeoff: Pull from, Pull, Not now | in drawer, under its slider | Pull moves the allocation and announces it; Not now closes | Close, refocus the slider | Pull from: Up and down donors |
| Auto-sweep switch | Monthly pacing card, Overview | Switch the sweep on or off | none | none |
| Routing canvas Restore, −, + | Cashflow canvas, before the ledger | Restore the opening buffer, or step Rs 1,000 | none | none |
| Discretionary buffer and Goal pool pills | Cashflow canvas, each between its − and + | Announce on key release | none | Left and right Rs 1,000, Shift or PageUp/PageDown Rs 10,000, Home/End |
| Filters | ledger | Select filter | none | none |
| Redirect / Undo | per row | Toggle redirect | none | none |
| Skip button ("+ Rs 1,500") | per impulse row with a matching rule, before Redirect | Move the rule's amount to the Primary Focus, toast with Undo, announce it | none | none |
| Rule switch, Trigger rule now, Delete | Savings rules, per rule | Switch the rule; sweep the round-ups with Undo (focus moves to the rule's switch); Delete opens an inline confirm, focus "Keep" | none | none |
| Add a rule form | Savings rules, after the last rule | Opens the form, focus the rule type; an invalid submit focuses the first named error; Add rule closes it and refocuses "Add a rule" | none | Rule type: Left and right |
| Slide to release | per sealed vault, before the chevron | Open confirm, focus "Break seal" | Cancel confirm | none |
| Vault chevron | per vault, after the seal control | Open or close its drawer | none | none |
| Download backup | footer, first | Save the backup file, announce "Backup downloaded." | none | none |
| Restore backup | footer, after Download backup | Open the file picker. A backup replaces the data, with a toast and Undo; any other file shows an alert and changes nothing | none | none |
| Reset demo data | footer, after the theme toggle | The first press arms it ("Click again to reset for both of you"); the second restores the seed and announces it | Disarm | none |
| Toast: Undo, Dismiss | after the footer, before the drawer; reachable only while a toast shows | Undo restores the change; Dismiss closes. A later change removes a toast's Undo | none | none |
| Drawer | modal | none | Close, return focus | Tabs: Left and right |
