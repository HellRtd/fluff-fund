# Fluff Fund

Fluff Fund is a single-page personal-finance app that tracks a shared reserve in Sri Lankan rupees (LKR). It shows purchase goals, vault interest, a savings projection and the monthly cash flow, in dark and light themes. Amounts read `Rs 238,821`, negatives `−Rs 5,000`, dates day-first (`19 Feb 2027`). Money is stored as integer cents (Rs 1 = 100).

The owner sets up the Firebase project once, with the 9 steps in [`docs/setup-firebase.md`](docs/setup-firebase.md). For setup, architecture, the money model, decisions and open items, read the handover in [`docs/handover/`](docs/handover/README.md). The rules every change follows are in [`docs/architecture.md`](docs/architecture.md).

The design system is [`docs/design-system/`](docs/design-system/README.md): tokens, type, colour and component rules. `npm run check:design` fails on any colour, size, radius or icon stroke outside it.

## Features

- Sign-in and sharing: one fund in the owner's Firebase project, live on every signed-in device. The owner invites one person and limits their changes with five switches: Deposits, Goals, Vaults, Savings rules and Backups. An Activity list shows each change and who made it.
- Hero total with odometer figures, a keyboard-steppable projection chart and a "Pause live figures" button.
- Purchase targets: up to 8 goals, one Primary Focus that receives the unassigned surplus, quick deposits of Rs 10,000 and Rs 50,000 with Undo. Each card's menu edits the goal's name, category, target and vault, or deletes it after a confirm.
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
npm run test:emulator             # rules and writer tests against the Auth and Firestore emulators
npm run build:emulator            # build into dist-emulator/ for the emulators
npm run check:browser             # full browser checks against dist-emulator/ and the emulators
SHOOT_QUICK=1 npm run check:browser   # the quick group CI runs
npm run check:deploy              # fails while firestore.rules still holds OWNER_UID_NOT_SET
```

The emulator commands need Java 25 or later on your path (Temurin 25 in CI), because firebase-tools 16.0.1 requires it. They use project `demo-fluff-fund`, Firestore on port 8080 and Auth on port 9099. Run `npm run build:emulator` before `npm run check:browser`. In an emulator build, `?as=owner`, `?as=member`, `?as=outsider` or `?as=none` in the URL signs in as that test identity.

`scripts/shoot.mjs` runs against the emulators. It takes screenshots in both themes at 320, 390, 768, 1024 and 1440 px, checks for horizontal overflow and clipped text (also at 400% zoom), runs axe-core for WCAG 2.2 AA in both themes, walks the keyboard table below and exits 1 on any failure. The full run takes about 15 minutes. `SHOOT_QUICK=1` runs a 3 minute group: axe at 1440 and 390 px, reflow at 320 px, the first Tab, the keyboard table, a check that using the app sends no network request after load, a backup download, rejected file and restore, and a count of interval fires and frame callbacks on an idle page (0 of each while live figures are paused).

CI (`.github/workflows/ci.yml`) runs on every push and pull request to `main`: the unit tests in UTC and in Asia/Colombo, the emulator tests on Java 25, the build, `check:budget`, `check:contrast`, `check:design` and the quick browser group. Screenshots are uploaded when a step fails.

## Your data

The fund is stored in the owner's Firebase project, in Firestore at `funds/main`. Only the owner and one invited person can read it, and the security rules in `firestore.rules` enforce that. Every signed-in device shows the same fund, and a change by either person reaches the other's open screen within 2 seconds. The app works online only. While offline every data action is blocked and the offline bar says so.

After load, the app sends requests only to that project's Firebase hosts and to Google's sign-in hosts (architecture P10). It has no analytics. The Firebase web config in `src/firebase/config.ts` is public by design, and the rules protect the data.

This browser keeps three local items. The theme choice is `fluff-fund/theme`, so Reset leaves it alone. The intro's session flag is the second. The third is `fluff-fund/linked@1`, which records that this browser has joined the fund. The older copy under `fluff-fund/state@1` is read once, at the owner's first sign-in, to seed the fund, and it is never changed. If the server already has a fund, the owner picks which copy to keep. "Reset demo data" in the footer restores the seed data for both of you after a confirm.

Back up your data. "Download backup" in the footer saves `fluff-fund-backup-YYYY-MM-DD.json`, the full state as JSON, and asks the browser to keep this site's storage. "Restore backup" reads such a file through the same checks as a load, so a version 1 backup upgrades too. A restore shows a toast with Undo. A file over 1 MB, or one that is not a Fluff Fund backup, changes nothing and says so. When the fund's data cannot be read, the owner sees a screen that offers Restore backup. The member sees it only while the Backups switch is on.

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
| Account button | 9, after the theme toggle | Open the panel (Sharing for the owner, Activity for the member), focus Close | none | none |
| New goal | 10 | Open drawer on New goal | none | none |
| Pause live figures | in hero | Pause or resume tickers, pulse, shimmer | none | none |
| Projection chart | in hero | none | Hide tooltip | Left and right markers, Home/End ends |
| Star toggle | per card | Set or clear Primary Focus | none | none |
| Quick-fund | per card | Deposit; toast with Undo | none | none |
| Card menu | per card | Open popover, focus first item. Edit goal and Delete goal each open a dialog | Close, refocus trigger | Up and down items |
| Edit goal: Name, Category, Target price, Vault, Save changes | modal, from the card menu; focus starts on Name, and Close comes first in the order | Save closes it, with a toast and Undo. An invalid field shows its error and takes focus | Close without saving, refocus the card's menu button | Category: Left and right |
| Delete goal: Keep goal, Delete goal | modal, from the card menu; focus starts on Keep goal | Keep goal closes. Delete goal deletes, with a toast and Undo, and focus moves to the next card heading (else the previous, else the section title) | Keep the goal, refocus the card's menu button | none |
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
| Sharing panel: Close | modal, first in the panel | Close the panel | Close, refocus the account button | none |
| Invite field and Invite button | panel, owner, while nobody is invited | Enter or Invite sends it. An invalid address shows its error and focuses the field. A sent invite moves focus to the first switch | Close the panel | none |
| Access switches: Deposits, Goals, Vaults, Savings rules, Backups | panel, owner, once someone is invited or has joined | Flip the switch and announce what the person can and cannot do | Close the panel | none |
| Remove or Cancel invite | panel, owner, after the switches | The first press arms it ("Click again to remove"). The second removes the person, with a toast, and focuses the invite field | Disarm; a second Esc closes the panel | none |
| Sign out | panel, last | Sign out and close the panel | Close the panel | none |
| Gate: Sign in with Google, Sign out, Restore backup, Keep the shared fund, Use this browser's copy, Reload | the sign-in screen, in reading order, whichever the status shows | Run the control | none | none |
| A control the owner has switched off for the member | its usual place | Announce "The owner has turned off …" and change nothing; the control stays in the tab order | none | none |
| Drawer | modal | none | Close, return focus | Tabs: Left and right |
