/** sessionStorage key: set once the intro has played, so later loads in the same session skip it. */
export const INTRO_SESSION_KEY = 'fluff-fund/intro-seen';

/** The intro plays on the first load of a session, and never under reduced motion. */
export function shouldPlayIntro(seenThisSession: boolean, reducedMotion: boolean): boolean {
  return !seenThisSession && !reducedMotion;
}

export type IntroStep = 'rise' | 'rule' | 'lift';

/**
 * The intro's steps. After the sign-in gate, whose screen is the curtain held open with the wordmark
 * and its rule in place, only the lift plays (design A in the shared fund plan).
 */
export function introSteps(afterGate: boolean): readonly IntroStep[] {
  return afterGate ? ['lift'] : ['rise', 'rule', 'lift'];
}

/**
 * The time (s) at which a line drawn left to right reaches a marker. `xFraction` is the marker's
 * horizontal position across the chart (0 to 1), clamped so a stray value lands at an end.
 */
export function markerBeat(xFraction: number, drawStart: number, drawDuration: number): number {
  const x = Math.min(1, Math.max(0, Number.isFinite(xFraction) ? xFraction : 0));
  return drawStart + x * drawDuration;
}
