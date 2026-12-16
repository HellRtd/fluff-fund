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

- The 5 components here are static renditions styled with the app's compiled stylesheet. App components read the store, so they are not bundled.
- There is no logo file. The wordmark is "Fluff Fund" set in Instrument Serif.
- The canvas comp holds 5 colours the code never shipped: `#D4AF37`, `#836610`, `#C9CCD2`, `#3B3F47` and `#F7F7F9`. They are out of the system.
