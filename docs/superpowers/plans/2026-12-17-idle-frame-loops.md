# Idle Frame Loops Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close architecture deviation 12: an idle page runs 0 frame callbacks in 3 seconds, down from 362.

**Architecture:** Two loops keep the page drawing 60 times a second while nothing moves. Task 1 removes ScrollTrigger's empty Firefox repaint loop with a patch-package patch to GSAP 3.15.1. Task 2 takes the Lenis render off the GSAP ticker after 30 still frames and puts it back on the next scroll input, resize or programmatic scroll; the GSAP ticker then sleeps by itself. Task 3 closes the record.

**Tech Stack:** GSAP 3.15.1 (ScrollTrigger), locomotive-scroll 5.1.2 on lenis 1.3.27, Vitest 5 with happy-dom, Playwright 1.63.0 in `scripts/shoot.mjs`, patch-package 8 (new dev dependency).

**Spec:** `docs/architecture.md`, P6 "Idle means idle" and deviation 12. No design doc: the owner asked for the deviation to be fixed.

## Facts the tasks rely on

- `node_modules/gsap/ScrollTrigger.js` line 2040 calls `_rafBugFix()` inside `ScrollTrigger.enable()`. `_rafBugFix` is `return _enabled && requestAnimationFrame(_rafBugFix);` (line 61), an empty frame queued forever. Vite and Vitest both load this ESM file through the package's `./*` export. `dist/ScrollTrigger.js` serves `require` only, and nothing in the app requires it.
- GSAP's ticker sleeps on its own every 120 frames when the global timeline has no active child and fewer than 2 ticker listeners (`gsap-core.js` lines 2704 to 2713). The only other listener is `Timeline.updateRoot`. `gsap.ticker.add` wakes it.
- Locomotive calls `initCustomTicker(render)` in `start()` and `destroyCustomTicker(render)` in `stop()`. Its render runs `lenis.raf(performance.now())` and then the `data-scroll-speed` parallax.
- Lenis `raf(time)` advances by `time - (this.time || time)`. After a sleep that delta is seconds long, and the first frame jumps to the scroll target. Setting `lenis.time = 0` makes the first delta 0.
- `lenis.isScrolling` is `'smooth'` from the moment a `scrollTo` animation starts, `'native'` until 400 ms after the last native scroll event, and `false` otherwise.
- Lenis emits `'virtual-scroll'` on wheel and touch input before it starts the animation, and `'scroll'` on every native scroll event. A programmatic `scrollTo` emits nothing until its first frame runs.
- Lenis re-measures 250 ms after a window resize or a change in the page's size (debounced `ResizeObserver` on `document.documentElement`). The parallax picks the new sizes up on its next render.

## Global Constraints

- The rule is `docs/architecture.md` P6: with nothing changing, the only work is the 1 second interest tick, and it stops while live figures are paused.
- No new runtime dependency. The one new dev dependency is `patch-package` at `^8.0.1`, run from a `"postinstall": "patch-package"` script.
- The patch file is `patches/gsap+3.15.1.patch` and removes only the `_rafBugFix();` call in `ScrollTrigger.enable()`.
- Scrolling looks and feels the same as before: wheel smoothing (`lerp: 0.1`), nav anchors landing 104 px from the top, the parallax, and the scroll scrubs.
- Before each commit, `npm test` and `npm run build` pass. `SHOOT_QUICK=1 node scripts/shoot.mjs <dir>` passes against `npx vite preview --port 4173 --strictPort` on a fresh build. Delete `tsconfig.tsbuildinfo` after any build.
- Never commit `.superpowers/`, screenshots, shoot output, scratch scripts or `tsconfig.tsbuildinfo`.
- Git: work on `main`, use conventional commit messages, and push after each commit. Every commit message ends with:
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_0175AermA1z7uXPHBx6krPfh
  ```
- Copy, comments and docs use short sentences, plain words and no dashes.

## Review Focus

1. **A wheel scroll on a page that has slept.** It starts from where the page is and eases toward the target; a stale Lenis clock would jump the whole distance on the first frame. Task 2 browser check: 100 ms after an 800 px wheel, the scroll is above 0 and below 800.
2. **A header nav click on a page that has slept.** `scrollTo` emits nothing until its first frame, so the render must wake before the call. Task 2 browser check: the Vaults title lands 104 px from the top.
3. **The intro and the drawer stop Locomotive, then start it.** A wake while stopped must not run the render; a start after a sleep must run it again. Task 2 unit tests: `wake after destroy does nothing`, `init after destroy runs render again`.
4. **A resize or a taller page while asleep.** The render must wake long enough for Lenis's 250 ms re-measure to reach the parallax. Task 2 unit test `wake while running adds nothing and restarts the still count`, and the browser resize check.
5. **Reduced motion turned on, or a StrictMode remount.** The cleanup removes the resize listener and the observer, and no step stays on the ticker. Task 2 unit test `destroy takes the step off the ticker`.

---

### Task 1: Remove ScrollTrigger's empty repaint loop

**Files:**
- Create: `patches/gsap+3.15.1.patch` (generated by patch-package)
- Create: `src/motion/gsap.test.ts`
- Modify: `package.json`, `package-lock.json`, `src/motion/gsap.ts` (comment only)

**Interfaces:**
- Consumes: nothing.
- Produces: GSAP with no repaint loop, for Task 2's browser count of 0.

- [ ] **Step 1: Write the failing test** in `src/motion/gsap.test.ts`, with `// @vitest-environment happy-dom` as its first line (the same as `src/Root.test.tsx`).

```ts
test('ScrollTrigger queues no empty repaint frame when it registers', async () => {
  const queued = vi.spyOn(globalThis, 'requestAnimationFrame');
  await import('./gsap');
  const names = queued.mock.calls.map(([callback]) => callback.name);
  expect(names).not.toContain('_rafBugFix');
});
```

The callback is matched by name because Vitest loads GSAP unminified. If the spy on `globalThis` does not see the call, spy on whichever object happy-dom's global `requestAnimationFrame` resolves to; the RED run must show `_rafBugFix` in `names`.

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/motion/gsap.test.ts`
Expected: FAIL, `names` contains `'_rafBugFix'`.

- [ ] **Step 3: Patch GSAP**

Install `patch-package@^8.0.1` as a dev dependency and add `"postinstall": "patch-package"` to `scripts`. Delete the line `_rafBugFix();` inside `ScrollTrigger.enable()` in `node_modules/gsap/ScrollTrigger.js`, then run `npx patch-package gsap`. The patch must touch that one line only. Extend the comment block in `src/motion/gsap.ts` with two short lines: `patches/gsap+3.15.1.patch` removes ScrollTrigger's empty frame loop (P6); an empty `requestAnimationFrame` loop helped Firefox repaint, and the Lenis render keeps frames queued whenever the page scrolls.

- [ ] **Step 4: Run the test, the suite and a clean install**

Run: `npx vitest run src/motion/gsap.test.ts`
Expected: PASS.

Run: `rm -rf node_modules && npm ci && npx vitest run src/motion/gsap.test.ts`
Expected: `npm ci` prints `gsap@3.15.1 ✔` from patch-package, and the test passes. This is the path CI takes.

Run: `npm test && npm run build && rm -f tsconfig.tsbuildinfo`
Expected: all tests pass (one more than before), and the build prints no warning.

- [ ] **Step 5: Commit and push**

```bash
git add patches/gsap+3.15.1.patch src/motion/gsap.test.ts src/motion/gsap.ts package.json package-lock.json
git commit -m "fix: remove ScrollTrigger's empty repaint frame loop with a GSAP patch"
git push origin main
```

---

### Task 2: Let the Lenis render sleep while the page is still

**Files:**
- Create: `src/motion/idleTicker.ts`, `src/motion/idleTicker.test.ts`
- Modify: `src/motion/SmoothScroll.tsx`, `scripts/shoot.mjs` (`idlePass` only)

**Interfaces:**
- Consumes: Task 1's patched GSAP (the browser count reaches 0 only with both).
- Produces, in `src/motion/idleTicker.ts`:

```ts
/** Frames the page must be still before the render leaves the ticker: 0.5 s at 60 Hz, longer than Lenis's 250 ms resize debounce. */
export const STILL_FRAMES = 30;

/** The part of gsap.ticker the render runs on. */
export interface FrameTicker {
  add(callback: () => void): void;
  remove(callback: () => void): void;
}

export interface IdleTicker {
  /** Locomotive's initCustomTicker. */
  init(render: () => void): void;
  /** Locomotive's destroyCustomTicker. */
  destroy(render: () => void): void;
  /** Puts the render back on the ticker after a sleep. */
  wake(): void;
}

export function idleTicker(ticker: FrameTicker, isStill: () => boolean, onWake: () => void, stillFrames?: number): IdleTicker;
```

Behaviour:
- `init(render)` keeps `render`, then calls `wake()`.
- `wake()` does nothing without a kept render. While the step is on the ticker, it only resets the still count to 0. Otherwise it resets the count, calls `onWake()` once, and adds one step to the ticker.
- The step calls `render()`, then counts consecutive frames where `isStill()` is true. A frame that is not still resets the count. At `stillFrames` the step removes itself.
- `destroy(render)` forgets the render and removes the step if it is on the ticker.

- [ ] **Step 1: Write the failing unit tests** in `src/motion/idleTicker.test.ts` (node environment). Use a fake ticker that keeps its callbacks in an array and a `frame()` helper that calls each one once.

| Test | Assertions |
|------|------------|
| `init runs render each frame until the page is still for stillFrames` | `stillFrames` 3, still always: render runs 3 times over 5 frames; the ticker holds 0 callbacks after frame 3 |
| `a moving frame restarts the still count` | `stillFrames` 3, still on frames 1, 2, 4, 5, 6, moving on 3: the ticker holds 0 callbacks after frame 6 and 1 after frame 5 |
| `wake after a sleep runs render again and calls onWake once` | after the sleep, `wake()` twice: ticker holds 1 callback; `onWake` called 2 times in all (init and this wake) |
| `wake while running adds nothing and restarts the still count` | `stillFrames` 3, 2 still frames, `wake()`, 2 more still frames: ticker holds 1 callback; `onWake` called once |
| `destroy takes the step off the ticker` | after `init` and 1 frame, `destroy(render)`: ticker holds 0 callbacks |
| `wake after destroy does nothing` | `destroy(render)` then `wake()`: ticker holds 0 callbacks; render count unchanged |
| `init after destroy runs render again` | `destroy` after a sleep, then `init(render)`: 1 frame runs render once |

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run src/motion/idleTicker.test.ts`
Expected: FAIL, the module `./idleTicker` does not exist.

- [ ] **Step 3: Implement `idleTicker` in `src/motion/idleTicker.ts`**, as the Interfaces block says.

- [ ] **Step 4: Run the unit tests**

Run: `npx vitest run src/motion/idleTicker.test.ts`
Expected: 7 passed.

- [ ] **Step 5: Write the failing browser check** in `idlePass` (`scripts/shoot.mjs`).

1. In the existing init script, also wrap `window.requestAnimationFrame` so each callback that runs adds 1 to `window.__frames`.
2. After the click on "Pause live figures", wait `IDLE_SETTLE_MS = 3000` (30 still frames plus GSAP's 120-frame sleep check is 2.5 s at 60 Hz). Then count interval fires and frames over one 3 s window. Fail on any interval fire, as now, and on any frame: `idle ${theme}: ${n} frame callback(s) in 3 s with live figures paused`. Log the running and paused frame counts on the existing log line.
3. Wheel after sleep: move the mouse to (720, 450), wheel 800 px down, read `scrollY` 100 ms later and again 2000 ms later. Fail unless the first is above 0 and below 800, and the second is within 1 px of 800. Read the `style.transform` of the first `[data-scroll-speed]` element before the wheel and after it settles; fail if it did not change (the parallax followed).
4. Sleep again: wait `IDLE_SETTLE_MS`, count frames over 3 s, expect 0.
5. Nav after sleep: click `page.locator('header nav').getByRole('link', { name: 'Vaults' })`, wait 2000 ms, and fail unless `#vaults-title`'s `getBoundingClientRect().top` is within 2 px of 104.
6. Resize after sleep: wait `IDLE_SETTLE_MS`, set the viewport to 1280 by 900, and fail unless at least 1 frame callback runs in the next 300 ms.

- [ ] **Step 6: Run it to verify it fails**

Run: `npm run build && rm -f tsconfig.tsbuildinfo`, start `npx vite preview --port 4173 --strictPort` in the background, then run the idle pass alone with a temporary runner that imports everything in `shoot.mjs` before `const browser = await chromium.launch();` and calls `idlePass` for `dark`. Delete the runner afterwards.
Expected: FAIL on step 2's frame count, about 180 frame callbacks in 3 s (the ticker, now that Task 1 removed the other loop).

- [ ] **Step 7: Wire `idleTicker` into `SmoothScroll.tsx`**

- Pass `idle.init` and `idle.destroy` as `initCustomTicker` and `destroyCustomTicker`, with `gsap.ticker` as the ticker.
- `isStill` is `made.lenisInstance?.isScrolling === false`. `onWake` sets `made.lenisInstance.time = 0`.
- Wake on Lenis `'virtual-scroll'` and `'scroll'`, on window `resize`, and from a `ResizeObserver` on `document.documentElement`. Remove the listener and disconnect the observer in the `mm.add` cleanup.
- `api.scrollTo` calls the current instance's wake before `loco.scrollTo`. Keep it in a ref beside `instance`.

- [ ] **Step 8: Run the browser check, the suite and the quick group**

Run the idle pass alone again on a fresh build.
Expected: PASS, 0 frame callbacks in both idle windows, and the wheel, parallax, nav and resize checks pass.

If any frames remain, attribute them with a stack-capturing `requestAnimationFrame` probe on a build and report the source. Do not raise the expected count.

Run: `npm test && npm run build && rm -f tsconfig.tsbuildinfo`, then `SHOOT_QUICK=1 node scripts/shoot.mjs <scratch dir>` against the preview, then the full `node scripts/shoot.mjs <scratch dir>`.
Expected: all unit tests pass (7 more than after Task 1), the build prints no warning, and both browser runs end with "all checks passed".

- [ ] **Step 9: Commit and push**

```bash
git add src/motion/idleTicker.ts src/motion/idleTicker.test.ts src/motion/SmoothScroll.tsx scripts/shoot.mjs
git commit -m "fix: take the Lenis render off the GSAP ticker while the page is still"
git push origin main
```

---

### Task 3: Close deviation 12 in the docs

**Files:**
- Modify: `docs/architecture.md`, `docs/handover/README.md`, `README.md`

**Interfaces:**
- Consumes: Task 1 and Task 2 commit ids, and the counts that `npm test`, `npm run check:budget` and the idle check print.
- Produces: nothing in code.

- [ ] **Step 1: Run the gates and note the figures**

Run: `npm test`, `npm run build`, `npm run check:budget`, `npm run check:contrast`, `npm run check:design`, `rm -f tsconfig.tsbuildinfo`.
Expected: all pass. Note the test file and test counts and the budget figure in kB gzip.

- [ ] **Step 2: Update `docs/architecture.md`**

- P6 **Model**: add that `SmoothScroll.tsx` runs the Lenis render through `idleTicker`, which leaves the ticker after 30 still frames and returns on scroll input, resize or `scrollTo`, so the GSAP ticker sleeps. Add that `patches/gsap+3.15.1.patch` removes ScrollTrigger's empty frame loop.
- P6 **Check**: the idle check also counts 0 frame callbacks in 3 s while paused, after a 3 s settle.
- Conformance table: P6 becomes ✓, with "0 interval fires and 0 frame callbacks in 3 s while paused" and both deviation commits. Update the P3 test count, the P9 budget figure and the P11 run range to what Step 1 and CI show.
- Deviation 12: mark it closed with both commit ids, in the style of deviation 11. Name the patch, the 30-frame rule and the wake triggers in one sentence each.
- The checklist line on dependencies: note that a patched dependency's patch is re-checked when its version changes (patch-package fails the install).

- [ ] **Step 3: Update `docs/handover/README.md`**

- Header code commit, unit test file and test counts, and the test table rows for `gsap.test.ts` (1) and `idleTicker.test.ts` (7).
- Remove the "Idle frame loops" known-issues row and fix the count of other items.
- Add a history row for 17 Dec: deviation 12 closed, with both commits.
- In setup, note that `npm install` applies `patches/` through patch-package.

- [ ] **Step 4: Update `README.md`**: the quick-group line says the idle check counts interval fires and frame callbacks.

- [ ] **Step 5: Commit, push and check CI**

```bash
git add docs/architecture.md docs/handover/README.md README.md
git commit -m "docs: close deviation 12, idle frame loops"
git push origin main
```

Run: `gh run list --limit 3` until the run for this commit finishes.
Expected: `completed success` for all three commits of this plan.
