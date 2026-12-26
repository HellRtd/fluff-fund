## Accessibility Audit: Fluff Fund design (canvas comp, spec and plan)
**Standard:** WCAG 2.2 AA | **Date:** 10 Dec 2026

Scope: the canvas comp (`docs/design/canvas-main.dc.html`, dark and light), the design spec and the implementation plan. Orange `#FF7A1A` is the primary accent and teal `#14B8A6` the secondary. "Fixed in comp" means the canvas now shows the fix; "Build" means the plan carries it as a requirement with a check.

### Summary
**Issues found:** 26 | **Critical:** 2 | **Major:** 18 | **Minor:** 6

### Findings

#### Perceivable
| # | Issue | WCAG Criterion | Severity | Recommendation | Status |
|---|-------|---------------|----------|----------------|--------|
| 1 | Selected nav and filter pills were marked only by a 10% tint (about 1.3:1) | 1.4.11 Non-text Contrast | 🟡 Major | 1 px inset ring in the control colour (`#6E737C` dark, `#767B85` light) | Fixed in comp |
| 2 | Hairline borders on form fields would be about 1.4:1 | 1.4.11 Non-text Contrast | 🟡 Major | Field borders use the control colour (3.9:1 dark, 3.7:1 light) | Build |
| 3 | The muted count inside the selected filter pill was 4.41:1 in dark | 1.4.3 Contrast | 🟢 Minor | Count uses full ink inside the selected pill | Fixed in comp |
| 4 | Hero figure (`clamp(56px, …)`) overflowed a 320 px viewport | 1.4.10 Reflow | 🟡 Major | Minimum size 40 px | Fixed in comp |
| 5 | The projection chart was a picture with a one-line label | 1.1.1 Non-text Content, 1.3.1 | 🟡 Major | Summary label, a milestone list and a polite readout while stepping | Fixed in comp |
| 6 | No `h1`, no `main` landmark, Overview had no heading | 1.3.1 Info and Relationships, 2.4.6 | 🟡 Major | Hidden `h1` "Fluff Fund", `main`, hidden `h2` "Overview" | Fixed in comp |
| 7 | The floating "+Rs 50,000" ghost would be read out as stray text | 1.3.1 Info and Relationships | 🟢 Minor | Ghost is `aria-hidden`; a live region announces the deposit | Fixed in comp |
| 8 | Wax seal used `aria-label` on a plain `div` (ignored) | 1.1.1, 4.1.2 | 🟢 Minor | `role="img" aria-label="Sealed"` | Fixed in comp |
| 9 | Odometer slots clip text, so user letter-spacing could cut digits | 1.4.12 Text Spacing | 🟢 Minor | Clip vertically only (`overflow-x: visible`) | Build |

#### Operable
| # | Issue | WCAG Criterion | Severity | Recommendation | Status |
|---|-------|---------------|----------|----------------|--------|
| 10 | Breaking a seal by keyboard meant holding Space or Enter for 2 s | 2.1.1 Keyboard (no timed keystrokes) | 🔴 Critical | Enter, Space or a short click opens an inline confirm ("Break seal" / "Keep sealed"); holding stays as the pointer shortcut | Fixed in comp |
| 11 | Interest tickers and the "live" dot update for ever with no way to stop them | 2.2.2 Pause, Stop, Hide | 🔴 Critical | "Pause live figures" button in the hero stat row stops tickers, pulse and shimmer | Fixed in comp |
| 12 | The progress shimmer loops for ever | 2.2.2 Pause, Stop, Hide | 🟡 Major | Three sweeps after a change, then still; also stopped by the pause button | Build |
| 13 | No way past the header | 2.4.1 Bypass Blocks | 🟡 Major | "Skip to content" link, first in the tab order | Fixed in comp |
| 14 | The sticky header, mobile nav pill and toasts can cover the focused control | 2.4.11 Focus Not Obscured | 🟡 Major | `scroll-padding-top: 104px`; `scroll-padding-bottom` for the pill and toast | Top fixed in comp; bottom Build |
| 15 | The chart could only be explored with a mouse | 2.1.1 Keyboard | 🟡 Major | One tab stop; ←/→ step markers, Home/End jump | Fixed in comp |
| 16 | Inline confirms (Delete, Mark purchased, Reset) expire after 4 s | 2.2.1 Timing Adjustable | 🟡 Major | Stay armed until focus leaves or Esc | Build |
| 17 | Auto-dismissing toasts would carry the only Undo | 2.2.1 Timing Adjustable | 🟡 Major | Toasts with Undo stay until dismissed or replaced | Build |
| 18 | Allocation sliders needed dragging | 2.5.7 Dragging Movements | 🟡 Major | Tap the track to set the value; arrows, Shift+arrows, Home/End | Build |
| 19 | Smooth scrolling could fight the drawer's own scroll and keyboard scrolling | 2.1.1 Keyboard | 🟡 Major | Native keys kept; `stop()` while the drawer is open; `data-lenis-prevent` on the panel | Build |
| 20 | The intro curtain could sit over focusable content | 2.4.3 Focus Order, 2.4.11 | 🟢 Minor | Page is `inert` until the curtain lifts; any key or click skips it | Build |
| 21 | "Undo" on a redirected row had an `aria-label` that dropped its visible text | 2.5.3 Label in Name | 🟡 Major | Visible text plus a hidden suffix ("15 days sooner, undo redirect of Daraz") | Fixed in comp |
| 22 | Quick-fund buttons did not say which goal, and the disabled reason was only a `title` | 2.5.3 Label in Name, 1.3.1 | 🟢 Minor | Hidden suffix "to Leica Q3 Camera"; visible reason text under the row | Fixed in comp |

#### Understandable
| # | Issue | WCAG Criterion | Severity | Recommendation | Status |
|---|-------|---------------|----------|----------------|--------|
| 23 | New-goal form errors were not specified in detail | 3.3.1 Error Identification, 3.3.3 Error Suggestion | 🟡 Major | Text errors under each field with the fix, tied by `aria-describedby`; focus to the first error | Build |
| 24 | Deposits, deletes and purchases change saved data with no way back | 3.3.4 Error Prevention | 🟡 Major | Undo for each; Reset asks first | Build |

#### Robust
| # | Issue | WCAG Criterion | Severity | Recommendation | Status |
|---|-------|---------------|----------|----------------|--------|
| 25 | Custom slider, star, filters and vault drawers need exposed roles and states | 4.1.2 Name, Role, Value | 🟡 Major | `role="slider"` with `aria-valuetext`, `aria-pressed`, `aria-expanded`, `aria-current` | Build |
| 26 | Money changes were only partly announced | 4.1.3 Status Messages | 🟡 Major | One polite live region for deposits, redirects, seals and theme changes | Deposits and seals fixed in comp; rest Build |

### Color Contrast Check
| Element | Foreground | Background | Ratio | Required | Pass? |
|---------|-----------|------------|-------|----------|-------|
| Body text on card (dark) | `#F4F4F6` | `#121215` | 17.0:1 | 4.5:1 | ✅ |
| Muted text on card (dark) | `#8A8F98` | `#121215` | 5.8:1 | 4.5:1 | ✅ |
| Muted label on income bar (dark) | `#8A8F98` | `#252528` | 4.7:1 | 4.5:1 | ✅ |
| Orange text on card (dark) | `#FF7A1A` | `#121215` | 7.2:1 | 4.5:1 | ✅ |
| Teal text on vault plate (dark) | `#14B8A6` | `#0D0D10` | 7.8:1 | 4.5:1 | ✅ |
| Teal chip text on teal tint (dark) | `#14B8A6` | `#122626` | 6.3:1 | 4.5:1 | ✅ |
| Dark text on orange fill (both) | `#0A0A0C` | `#FF7A1A` | 7.6:1 | 4.5:1 | ✅ |
| Body text on card (light) | `#0A0A0C` | `#FFFFFF` | 19.8:1 | 4.5:1 | ✅ |
| Muted text on canvas (light) | `#5D626C` | `#EFEFF2` | 5.3:1 | 4.5:1 | ✅ |
| Orange text on canvas (light) | `#B93D0A` | `#EFEFF2` | 4.9:1 | 4.5:1 | ✅ |
| Teal text on vault plate (light) | `#0F766E` | `#F4F4F6` | 5.0:1 | 4.5:1 | ✅ |
| Teal chip text on teal tint (light) | `#0F766E` | `#E7F1F1` | 4.8:1 | 4.5:1 | ✅ |
| Focus ring on canvas (dark / light) | `#FF7A1A` / `#B93D0A` | `#0A0A0C` / `#EFEFF2` | 7.6 / 4.9:1 | 3:1 | ✅ |
| Progress fill vs empty track (dark / light) | orange | track | 6.0 / 4.9:1 | 3:1 | ✅ |
| Control border on card (dark / light) | `#6E737C` / `#767B85` | `#121215` / `#FFFFFF` | 3.9 / 4.3:1 | 3:1 | ✅ |
| Control border on canvas (light) | `#767B85` | `#EFEFF2` | 3.7:1 | 3:1 | ✅ |
| Old hairline field border (dark / light) | white / black at 12% | card | 1.4 / 1.3:1 | 3:1 | ❌ replaced by the control border |

### Keyboard Navigation
| Element | Tab Order | Enter/Space | Escape | Arrow Keys |
|---------|-----------|-------------|--------|------------|
| Skip to content | 1 | Jumps to `main` | — | — |
| Brand link | 2 | Scroll to top | — | — |
| Nav tabs | 3–6 | Glide to section, focus its heading | — | — |
| Unassigned pill | 7 from md; below md in the hero, after the total | Open "Give it a job", focus its first option | Close, refocus the pill | — |
| "Give it a job" options | in its dialog, one per unfunded goal | Assign the whole amount, announce it, close, refocus the pill | Close, refocus the pill | — |
| Theme toggle | 8 | Switch theme, announce it | — | — |
| New goal | 9 | Open drawer on New goal | — | — |
| Pause live figures | in hero | Pause or resume tickers, pulse, shimmer | — | — |
| Projection chart | in hero | — | Hide tooltip | ←/→ markers, Home/End ends |
| Star toggle | per card | Set or clear Primary Focus | — | — |
| Quick-fund | per card | Deposit; toast with Undo | — | — |
| Card menu | per card | Open popover, focus first item; Edit goal and Delete goal open a dialog; after Delete, focus moves to the next card heading (else the previous, else the section title) | Close, refocus trigger | ↑/↓ items |
| Allocation slider | in drawer | — | Close drawer | ←/→ Rs 1,000, Shift Rs 10,000, Home/End; at the limit →/↑/PageUp/End open the rebalance tradeoff |
| Pull from another goal | in drawer, under a slider at its limit | Open the rebalance tradeoff, focus "Pull" | — | — |
| Rebalance tradeoff: Pull from, Pull, Not now | in drawer, under its slider | Pull moves the allocation and announces it; Not now closes | Close, refocus the slider | Pull from: ↑/↓ donors |
| Auto-sweep switch | Monthly pacing card, Overview | Switch the sweep on or off | — | — |
| Routing canvas Restore, −, + | Cashflow canvas, before the ledger | Restore the opening buffer, or step Rs 1,000 | — | — |
| Discretionary buffer and Goal pool pills | Cashflow canvas, each between its − and + | Announce on key release | — | ←/→ Rs 1,000, Shift or PageUp/PageDown Rs 10,000, Home/End |
| Filters | ledger | Select filter | — | — |
| Redirect / Undo | per row | Toggle redirect | — | — |
| Skip button ("+ Rs 1,500") | per impulse row with a matching rule, before Redirect | Move the rule's amount to the Primary Focus, toast with Undo, announce it | — | — |
| Rule switch, Trigger rule now, Delete | Savings rules, per rule | Switch the rule; sweep the round-ups with Undo (focus moves to the rule's switch); Delete opens an inline confirm, focus "Keep" | — | — |
| Add a rule form | Savings rules, after the last rule | Opens the form, focus the rule type; an invalid submit focuses the first named error; Add rule closes it and refocuses "Add a rule" | — | Rule type: ←/→ |
| Vault chevron | per vault, before the hold button | Open or close its drawer | — | — |
| Hold to break seal | per sealed vault, after the chevron | Open confirm, focus "Break seal" | Cancel confirm | — |
| Toast: Undo, Dismiss | after the footer, before the drawer; reachable only while a toast shows | Undo restores the change; Dismiss closes. A later change removes a toast's Undo | — | — |
| Drawer | modal | — | Close, return focus | Tabs: ←/→ |

### Screen Reader
| Element | Announced As | Issue |
|---------|-------------|-------|
| Hero total | "Total allocated capital Rs 7,947,000" | None: odometer slots are hidden, the label carries the value |
| Chart | "Savings projection… group", then help and milestones | None |
| Quick-fund | "+ Rs 50,000 to Leica Q3 Camera, button" | None |
| Deposit | "Added Rs 50,000 to Leica Q3 Camera. Safe to spend is now Rs 430,000." | None |
| Sealed vault | "Sealed, image" then "Hold to break seal on Treasury Bill Ladder, button" | None |
| Section titles after SplitText | The whole title once | Needs SplitText `aria: "auto"`, verified in the build |

### Priority Fixes
1. **Keyboard seal-break without holding (#10)**: blocks keyboard and switch users from a core action. Fixed in the comp, specified in the plan.
2. **Pause for live figures (#11, #12)**: endless updates distract people with attention or vestibular conditions and talk over screen readers. Fixed in the comp; the shimmer limit is in the build.
3. **Reversible money changes and untimed confirms (#16, #17, #24)**: protect everyone from a mis-tap; required for WCAG 3.3.4 and 2.2.1.
4. **State and field contrast (#1, #2)**: people with low vision can see which tab is selected and where fields are.
5. **Smooth-scroll and focus safety (#14, #19, #20)**: keeps the GSAP and Locomotive motion from hiding or trapping focus.

Automated checks (axe-core) catch only part of these. The build's final review walks the page by keyboard and with VoiceOver in both themes.
