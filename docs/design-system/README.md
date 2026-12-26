# Fluff Fund

Fluff Fund is a private reserve planner for one person, with every amount in Sri Lankan rupees. Its interface is a dark instrument panel: near-black surfaces, one orange for action and one teal for money arriving. This brand book and `tokens.json` describe the shipped app at commit `4ff8c05`. Values come from `src/index.css` and the components. The canvas comp came first; where the two differ, the code wins.

## How adherence is checked

`npm run check:design` runs `scripts/check-design.mjs` against `src/`. It fails the build on any of these:

| Check | Rule |
| --- | --- |
| Colour variables | Every colour in `src/index.css`, both themes, equals its token here. A new variable without a token fails. |
| Font stacks | `--font-serif`, `--font-sans` and `--font-mono` equal `type.families`. |
| Type scale | `text-[Npx]` and `text-xs` to `text-9xl` use a size from the 15 styles below. |
| Radius scale | Every `rounded-*` class uses a radius token. |
| Alpha steps | `*-fg/N` uses an opacity token. Hover fills use `alpha-wash` (fg/6) only. |
| Raw colour | No hex, `rgb()`, `hsl()` or `oklch()` in components. Colours come from tokens. |
| Palette classes | No Tailwind palette colours (`text-red-500`, `bg-white`). |
| Icons | Every Lucide icon sets `strokeWidth={1.5}`. |

Off-scale uses that existed on 16 Dec 2026 are listed in `scripts/design-baseline.json`: 23 values, 46 uses (27 and 54 before the wax seal left). A count there may fall and may never rise. A value not in the baseline fails. After a cleanup, `node scripts/check-design.mjs --update` lowers the baseline.

To change the system, edit `tokens.json` and `src/index.css` in the same commit, then republish the design system page.

## Content

- Sentence case everywhere: buttons, headings, toasts. "Add goal", never "Add Goal".
- Money reads `Rs 238,821`, with a no-break space after Rs. Negative amounts start with the minus sign U+2212: `−Rs 4,500`. Gains may carry a plus: `+Rs 5,000`. Amounts are stored as integer cents and formatted by `formatMoney` only.
- Figures sit in JetBrains Mono with tabular numerals (`tnum`), so columns of rupees line up.
- A button names its result. The quick-fund button reads "+ Rs 5,000" ("to Leica Q3" for screen readers) and its toast reads "Added Rs 5,000 to Leica Q3."
- Every reversible change gets a toast with Undo. Toast text states the change in the past tense.
- Field errors say what to enter: "Enter a price above Rs 0." "Choose a merchant for a skip rule."
- Dates read `14 Mar 2027`, or `14 March 2027` in sentences. Durations count days: "12 days sooner".
- Copy that names the other person says "The owner" or the person's name. A refusal says what to do next, or which switch is off.

### Shared fund copy

These strings are exact. Each comes from the source file named in its heading.

**Sign-in gate** (`src/components/gate/GateScreen.tsx`). The sentence sits under the wordmark.

| Status | Sentence | Controls |
|---|---|---|
| starting | "Opening your fund." | none |
| signed-out | "Sign in to see the same fund on every device." | "Sign in with Google" |
| signed-out, popup blocked | "Sign in to see the same fund on every device." | "Sign in with Google", then the alert "Sign-in did not finish. Allow pop-ups for this site, then try again." |
| signed-out, sign-in failed | "Sign in to see the same fund on every device." | "Sign in with Google", then the alert "Sign-in did not finish. Check your connection and try again." |
| no-access | "This Google account has no access to a fund. Ask the owner to invite you." | "Sign out" |
| not-set-up | "Fluff Fund is not connected to Firebase yet. The owner adds the project settings to `src/firebase/config.ts`." | none |
| invalid | "The fund's data could not be read. Restore a backup to repair it." | "Restore backup" when allowed, "Sign out" |
| failed | "The fund could not be loaded. Check your connection and reload." | "Reload" |
| choose | "This browser holds its own copy. Which one should the fund keep?" | "Keep the shared fund" and "Use this browser's copy", each over a line such as `5 goals, Rs 7,947,000 saved` |

A choice line reads "1 goal" in the singular and "N goals" otherwise.

A sign-in alert is one 13 px `ink` line under the button, in a `role="alert"` paragraph led by a Lucide `CircleAlert` at 16 px. A closed popup shows no alert. The next press clears it.

**Account button and panel** (`src/components/fund/`).

| Where | Copy |
|---|---|
| Account button label | "Sharing and activity" for the owner, "Activity" for the member |
| Panel title | "Sharing" for the owner, "Activity" for the member |
| Panel close | "Close" |
| Panel footer | "Signed in as {email}" and "Sign out" |
| Invite field | "Email of the person to invite", button "Invite" |
| Invite error | "Enter an email address, like name@example.com." |
| Invited | "{email} is invited. They sign in with this Google account to join." |
| Joined | "{name} joined on 18 Dec 2026." or "{name} joined." |
| Switch labels | "Deposits", "Goals", "Vaults", "Savings rules", "Backups" |
| Switch descriptions | "Add money to goals." "Change goals." "Change vault seals." "Change savings rules." "Restore backups." |
| Access sentence | "{name} can add money to goals and change goals. {name} cannot change vault seals, change savings rules or restore backups." |
| All switches off | "{name} can see the fund and change nothing." |
| Remove | "Remove {name}", armed "Click again to remove", toast "{name} removed." |
| Cancel an invite | "Cancel invite", armed "Click again to remove", toast "Invite cancelled." |
| Activity, empty | "No changes yet. Changes either of you make appear here." |
| Activity row | "You added Rs 5,000 to Leica Q3." The other person's name replaces "You", and "Someone" stands for a removed person |
| Activity time | "Just now" while the server time is pending, `10:42` today, `17 Dec` on an earlier day |
| Reset, armed | "Click again to reset for both of you" |

**Limits and offline** (`src/lib/access.ts`, `src/components/ui/AreaNote.tsx`, `src/components/ui/OfflineBar.tsx`, `src/state/store.ts`).

| Where | Copy |
|---|---|
| Area note | "The owner has turned off deposits." "…goal changes." "…vault changes." "…savings rule changes." "…backup restores." |
| Offline bar and announcement | "Offline. Changes are paused until you reconnect." |
| Write refused, member | "Not saved. The owner has turned off vault changes." The phrase follows the area |
| Write refused, owner | "Not saved. The server refused the change." |
| Connection dropped | "Not saved. Check your connection." |
| Write failed | "Not saved. Check your connection and try again." |
| Deposit refused | "Not added. The vaults no longer hold Rs 5,000 to spend." |
| Deposit capped | "Added Rs 3,000 to Leica Q3, all it still needed." |
| Undo refused | "Undo is not possible. {name} changed this since." It reads "It changed in another window since." when the same person changed it, and "The other person" stands for an unknown name |
| Undo done | "Undone." |

**Activity phrases** (`src/state/store.ts`). A phrase follows the person's name and ends with a period.

| Action | Phrase |
|---|---|
| quickFund | "added Rs 5,000 to Leica Q3." |
| setPrimary | "made Leica Q3 the primary focus." "cleared the primary focus." |
| setAllocation | "set Leica Q3 to Rs 40,000 a month." |
| setDiscretionaryBudget | "set the spending budget to Rs 95,000 a month." |
| restoreAllocations | "restored the allocations." |
| assignUnassigned | "assigned Rs 2,000 a month to Leica Q3." |
| rebalance | "moved Rs 25,000 a month from Reserve to Leica Q3." |
| setAutoSweep | "turned auto-sweep on." "turned auto-sweep off." |
| addGoal | "added the goal Leica Q3 Camera." |
| editGoal | "edited the goal Leica Q3." |
| deleteGoal | "deleted Leica Q3." |
| markPurchased | "marked Leica Q3 purchased." |
| toggleRedirect | "redirected Wine Club to the primary focus." "stopped redirecting Wine Club." |
| sealVault, unsealVault | "sealed Money Market Fund." "broke the seal on Treasury Bill Ladder." |
| triggerRule | "ran Skip coffee: Rs 1,200 moved to Leica Q3." |
| addRule, toggleRule, deleteRule | "added the rule Skip coffee." "turned Skip coffee on." "deleted the rule Skip coffee." |
| restoreBackup | "restored a backup." |
| resetDemo | "reset the fund to demo data." |
| undo | "undid a change (added Rs 5,000 to Leica Q3)." |

### Goal dialogs copy

The card menu reads "Adjust allocation", "Edit goal", "Delete goal" (`src/components/goals/`).

| Where | Copy |
|---|---|
| Edit panel | Title "Edit goal", button "Save changes", hint "Rs 1,985,000 saved so far.", toast "Leica Q3 updated." |
| Target below the savings | "Enter Rs 1,985,000 or more. That much is already saved." |
| Vault change while the savings are sealed | "Break the seal on Treasury Bill Ladder first. It holds this goal’s savings." |
| Delete confirm, title | "Delete Leica Q3 Camera?" |
| Delete confirm, text | "The Rs 1,985,000 saved goes back to Fixed Deposit Reserve." or "Nothing is saved in it yet.", then "Its Rs 40,000 a month becomes unassigned." while it has an allocation |
| Delete confirm, buttons | "Keep goal" and "Delete goal", toast "Leica Q3 deleted." |

## Goal dialogs

Both open from a goal card's menu, use existing tokens, sit over the `scrim`, trap focus and close on Esc.

- **Edit goal.** The sharing panel's shell and title style, with the New goal form's fields for name, category, target price and vault. The savings, allocation and Primary Focus keep their own controls.
- **Delete confirm.** An `alertdialog` centred on the page, at most 440 px wide, 24 px round, on `surface` with a `fg/8` hairline. The title is Instrument Serif at 26 px, the text 14 px `muted` with its amounts in JetBrains Mono `ink`. "Keep goal" is outlined in `control` and takes first focus. "Delete goal" is filled in `accent-fill`.

## Components added for the shared fund

Each uses existing tokens and classes. None adds a token.

- **Sign-in gate.** A full-page `main` on `canvas`, in place of the app until the fund is ready. It holds the wordmark in Instrument Serif at 64 px italic over a 1 px `accent` rule, one sentence in `muted` at 16 px and its controls. "Sign in with Google" is the one glowing button: `accent-fill`, 52 px high, with a Lucide `LogIn` icon at 18 px. Other buttons are 44 px high, filled in `accent-fill` or outlined in `control`.
- **Choice buttons.** Two 104 px tall cards on `surface` with a `control` border at 20 px radius. The border turns `accent` on hover. The figures sit in JetBrains Mono at 13 px.
- **Account button.** A 44 px round button with a `control` border, in the header before "New goal". It shows the person's initial in Instrument Serif at 22 px. Its label is in the copy table.
- **Sharing panel.** A dialog on the allocator drawer's shell: a 480 px drawer from the right at 768 px and up, a bottom sheet below. It is 24 px round on its free corners, on `surface` with a `fg/8` hairline, over the `scrim`. The title is Instrument Serif at 34 px (26 px below 768 px). It traps focus, closes on Esc and returns focus to the account button.
- **Switch rows.** One row per area, each with a `fg/8` hairline above. The label is 14 px semibold `ink` and the description 13 px `muted`. The switch is a 44 px target around a 44 by 24 px track. On, the track is `accent-fill` with an `on-accent` knob. Off, the track has a `control` rim and a `muted` knob. The access sentence sits below in a `plate` well at 14 px.
- **Remove.** A 44 px outline pill. Armed, its border and text turn `accent` and it reads "Click again to remove". It stays armed until focus leaves or Esc, with no timer.
- **Activity list.** Rows of 14 px `ink` text with the time in JetBrains Mono at 13 px `muted`, each over a `fg/8` hairline.
- **Area note.** One 13 px `muted` line under a section header while the owner has switched that area off for the member. A blocked control keeps its label and sets `aria-disabled` with `border-fg/15` and `text-muted`. It stays in the tab order, and pressing it announces the reason.
- **Offline bar.** A fully round pill, sticky under the header, on `glass` with a `fg/8` border and a backdrop blur, centred 13 px `ink` text. The store's live region announces it, so the bar has no role of its own.

## Colour

Dark is the first theme. Light keeps the same roles with darker text colours.

| Role | Token | Rule |
| --- | --- | --- |
| Ground | `canvas`, `surface`, `plate` | Canvas behind sections, surface for cards, plate for wells inside a card. |
| Text | `ink`, `muted` | Ink for content and figures; muted for intros, captions and labels. |
| Action | `accent`, `accent-fill`, `on-accent` | Orange marks what can be pressed and what is primary. `accent` is for text, outlines and focus rings; `accent-fill` is for fills, with `on-accent` text. |
| Money arriving | `growth`, `growth-soft` | Teal for gains, interest, sooner dates and funded goals. Never for actions. |
| Lines and washes | `fg` with an opacity token | Hairlines at fg/8, hover at fg/6. Never fg at full strength. |
| Controls | `control` | Borders of outline buttons, inputs and off switches. |
| Overlays | `glass`, `scrim`, `glow` | Frosted header and tooltips, the drawer dimmer, the card glow. |

Orange and teal never carry meaning alone. A gain also reads "+Rs" or "sooner"; a primary goal also carries its label.

Measured by `scripts/contrast.mjs`, which runs in the build checks:

| Pair | Dark | Light |
| --- | --- | --- |
| `ink` on `surface` | 17.0:1 | 19.8:1 |
| `muted` on `surface` | 5.8:1 | 6.1:1 |
| `muted` on `canvas` | 6.1:1 | 5.3:1 |
| `accent` on `surface` | 7.2:1 | 5.6:1 |
| `growth` on `plate` | 7.8:1 | 5.0:1 |
| `on-accent` on `accent-fill` | 7.6:1 | 7.6:1 |
| `control` on `surface` (3:1 needed) | 3.9:1 | 4.2:1 |
| `accent` focus ring on `canvas` (3:1 needed) | 7.6:1 | 4.9:1 |

## Type

Three families, each with one job:

- **Instrument Serif** (`--font-serif`) for titles and the headline figure of a card. Weight 400 only; italic for the intro line and short accents.
- **Inter Variable** (`--font-sans`) for sentences, labels and buttons with words.
- **JetBrains Mono Variable** (`--font-mono`) for every amount, date and count, with tabular numerals.

The scale has 15 styles in three groups: Display (72, 64, 52, 44, 34, 26, 22 px), Figures (22, 15, 13, 11 px) and Text (16, 14, 13, 12 px). Serif titles use negative tracking, −0.02em at 44 px and up, −0.01em below. Section titles drop from 72 px to 44 px below 768 px. No text uses the `uppercase` class.

## Space and shape

- Spacing follows Tailwind's 4 px grid (`space-1` to `space-7`). Cards pad 24 px (`p-6`), large cards 28 px (`p-7`). Filled buttons pad 18 or 22 px a side, between grid steps; the design check does not cover spacing.
- Anything pressable is at least 44 by 44 px (`target`).
- Radius follows hierarchy. The hero card is 32 px, section cards 24 px, vaults and panels 20 px, menus 16 px, inputs and nested groups 12 px, small marks 8 px. Buttons, pills, switches, toasts and the header are fully round.

## Surfaces and depth

- Depth comes from hairlines and light. Cards have a 1 px `hairline` border, a `glow` at the top edge and no drop shadow. The toast is the only element with a drop shadow, because it floats over content.
- Wells inside a card use `plate` with `plate-shadow`, which reads as pressed in.
- A card's border lights up in orange under the pointer (`.spotlight`). The effect is off for touch, and the border still draws the edge without it.
- A fixed noise texture covers the page at 3% opacity.

## Iconography

- Lucide icons at `strokeWidth={1.5}`, 16, 18 or 20 px, coloured by `currentColor`.
- Icons are decoration: `aria-hidden="true"`, with a visible label or an `sr-only` label on the control.
- No other icon set, emoji or bitmap icons.

## Motion

- One easing, `--ease-out-expo` (`cubic-bezier(0.16, 1, 0.3, 1)`), 400 ms for theme changes and entrances.
- One library per property (architecture P5). GSAP drives scroll reveals and the intro, Framer Motion drives layout and presence, CSS drives hovers and pulses.
- Under `prefers-reduced-motion` the intro, scroll reveals, pulses and odometers are off; values change in place.
- Live figures (interest tickers, routing pulses, the unassigned pulse) stop when "Pause live figures" is on.

## Accessibility

- Focus is a 2 px `accent` outline at 3 px offset on every control: `focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent`.
- Outcomes are announced through the store's `announce()` in a polite live region.
- WCAG 2.2 AA in both themes: contrast above, 44 px targets, reflow at 320 px, full keyboard paths. `scripts/shoot.mjs` checks these with axe.
- Anything dragged also works with single taps and the keyboard (WCAG 2.5.7). A sealed vault breaks with a full slide of its knob, or with a tap, Enter or Space and then a confirm.
- In Windows high contrast mode the slide track gains a 1 px border and the knob keeps its rim, since fills are removed.
- The slide knob is `accent-fill` with a 1 px `accent` rim on `plate`. The rim is 7.4:1 dark and 5.1:1 light, so the knob's edge clears 3:1 (WCAG 1.4.11) in both themes. `check:contrast` and the browser script check the pair.

## Recorded deviations

These are in `scripts/design-baseline.json` and may only shrink:

- Hover fills use fg/5 in 9 places and fg/8 in 1. The rule is fg/6.
- 10 font sizes sit off the scale: 9, 10, 17, 18, 20, 27, 28, 30, 36 and 40 px, 17 uses in all.
- Radii of 2, 3 and 4 px appear 8 times.
- 8 alpha steps sit off the scale: fg/0, 3, 4, 14, 20, 25, 30 and 55, 11 uses.
- No raw colours remain. The wax seal's 3 (`#FFB27A`, `#A3410A`, `#3D1503`) left with it on 16 Dec 2026; the slide control uses `accent-fill`.

## Not synced

- The 5 components here, and the shared fund components above, are static renditions styled with the app's compiled stylesheet. App components read the store, so they are not bundled.
- There is no logo file. The wordmark is "Fluff Fund" set in Instrument Serif.
- The canvas comp holds 5 colours the code never shipped: `#D4AF37`, `#836610`, `#C9CCD2`, `#3B3F47` and `#F7F7F9`. They are out of the system.
