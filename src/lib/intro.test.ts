import { describe, expect, it } from 'vitest';
import { INTRO_SESSION_KEY, introSteps, markerBeat, shouldPlayIntro } from './intro';

describe('shouldPlayIntro', () => {
  it('plays once per session and never under reduced motion', () => {
    expect(shouldPlayIntro(false, false)).toBe(true);
    expect(shouldPlayIntro(true, false)).toBe(false);
    expect(shouldPlayIntro(false, true)).toBe(false);
  });
  it('keys the session flag under the app namespace', () => {
    expect(INTRO_SESSION_KEY).toBe('fluff-fund/intro-seen');
  });
});

describe('introSteps', () => {
  it('after the sign-in gate plays the lift alone, since the gate already shows the wordmark and its rule', () => {
    expect(introSteps(true)).toEqual(['lift']);
  });
  it('without the gate the letters rise, the rule draws, then the curtain lifts', () => {
    expect(introSteps(false)).toEqual(['rise', 'rule', 'lift']);
  });
});

describe('markerBeat', () => {
  it('places a marker where the drawing line reaches it', () => {
    expect(markerBeat(0, 1, 1.8)).toBe(1);
    expect(markerBeat(0.5, 1, 1.8)).toBeCloseTo(1.9, 6);
    expect(markerBeat(1.2, 1, 1.8)).toBeCloseTo(2.8, 6); // clamped to the end
  });
});
