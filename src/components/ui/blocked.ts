// The look of a blocked control (design-system README, Area note): it keeps its label, sets
// aria-disabled, and shows a border-fg/15 edge and text-muted, never an opacity. It stays in the tab
// order, and pressing it calls announceBlocked. A native `disabled` left for another reason looks the same.

/** For a control with a border of its own. */
export const BLOCKED =
  'aria-disabled:cursor-not-allowed aria-disabled:border-fg/15 aria-disabled:text-muted aria-disabled:hover:bg-transparent ' +
  'disabled:cursor-not-allowed disabled:border-fg/15 disabled:text-muted disabled:hover:bg-transparent';

/** For a filled or borderless control: a transparent 1 px border holds the edge's place, and the fill goes. */
export const BLOCKED_EDGE = `border border-transparent ${BLOCKED} aria-disabled:bg-transparent disabled:bg-transparent`;
