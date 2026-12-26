// Usage: node scripts/shoot.mjs <outDir> [url=http://localhost:4174]
// Runs against the emulator build (npm run build:emulator) with the Auth and Firestore emulators up:
// `npm run check:browser` starts the preview and the emulators, then runs this file. Every fresh page
// first wipes the Firestore emulator, and the owner's page uploads the seed.
// Screenshots both themes, runs axe (WCAG 2.2 AA tags), checks reflow at 320 and 390 px,
// checks that the first Tab focuses the skip link, checks the goal grid layout (1440 and 390 px),
// runs a quick-fund and Undo round trip against the header's Safe to spend, drives the allocator drawer
// (focus trap, Esc, new goal, End key, wheel isolation, tap-to-set, Undo changes; bottom sheet over the nav pill at 390 px;
// touch swipes that scroll the sheet without moving a slider; grabbing a thumb keeps its value),
// checks motion safety (reduced motion shows everything in its final state; the intro curtain shows,
// lifts and skips on a key or press; the drawer keeps the wheel; Tab focus is never under the header
// or nav pill; nav anchors land the section title below the header), then the Task 9 pass: reflow and clipping at
// 320, 390, 768, 1440 px and 400% zoom, the film grain and card spotlight, a keyboard walkthrough of the audit's
// Keyboard Navigation table, and the contrast table (scripts/contrast.mjs). Task 10: the routing canvas (figures, keys,
// drag, linked pills, persistence, paused and reduced-motion pulses, reflow at 320 to 1440 px). Task 11: the Unassigned pill
// (one copy per width, ring, pulse, dialog, assign), the drawer's rebalance tradeoff, monthly pacing and the rollover segment.
// Task 12: savings micro-rules (skip button, counter, round-up sweep, rule form, chip flight, reduced motion).
// The shared fund groups: the signed-out gate (?as=none), the owner's sharing panel by keyboard (invite, the
// Vaults switch and its sentence, Esc), the member's limits (?as=member), the offline bar, and an owner and a
// member side by side (a deposit within 2000 ms, then removal to the no-access screen with no console error).
// Prints the axe run count at the end. Exits 1 on any error or violation.
// Every check group gets a fresh browser context. Groups not about the intro set its session flag.
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { checkContrast, contrastRatio } from './contrast.mjs';

const require = createRequire(import.meta.url);

function loadPlaywright() {
  try {
    return require('playwright');
  } catch {
    const globalRoot = execSync('npm root -g').toString().trim();
    return require(path.join(globalRoot, 'playwright'));
  }
}

const [outDir, url = 'http://localhost:4174'] = process.argv.slice(2);
if (!outDir) {
  console.error('Usage: node scripts/shoot.mjs <outDir> [url=http://localhost:4174]');
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });

const { chromium } = loadPlaywright();
const axePath = require.resolve('axe-core/axe.min.js');
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const SETTLE_MS = 2500;

let failures = 0;
const fail = (msg) => {
  failures++;
  console.log(`  FAIL ${msg}`);
};

const INTRO_KEY = 'fluff-fund/intro-seen';

/** The emulator hosts (firebase.emulator.json). After load, the app may reach these and nothing else (P10). */
const EMULATOR_HOSTS = ['127.0.0.1:8080', '127.0.0.1:9099'];
const WIPE_URL = 'http://127.0.0.1:8080/emulator/v1/projects/demo-fluff-fund/databases/(default)/documents';

/** Deletes every Firestore document. The owner's next page load finds no fund and uploads the seed. */
async function wipeFund() {
  const res = await fetch(WIPE_URL, { method: 'DELETE' });
  if (!res.ok) throw new Error(`The Firestore emulator refused the wipe (HTTP ${res.status}). Run through npm run check:browser.`);
}

/** Wipes the fund and reloads: the page signs in again and uploads the seed. The Firestore form of clearing localStorage. */
async function resetFund(page) {
  await wipeFund();
  await page.reload({ waitUntil: 'load' });
}

/** The app's URL signed in as `as` (`?as=owner|member|outsider|none`, emulatorSignIn). No `as` signs in as the owner. */
function urlAs(as) {
  if (!as) return url;
  const u = new URL(url);
  u.searchParams.set('as', as);
  return u.href;
}

/**
 * A fresh fund and a fresh context with the theme stored. `intro: true` leaves the intro's session flag
 * unset. With no `?as=` in the URL the page signs in as the owner (emulatorSignIn). `wipe: false` keeps
 * the fund, for a second person's page in the same group. `as` names the person in failure labels.
 * `errors` collects this page's console errors, each also a failure, except those `expected` returns true for.
 */
async function freshPage(browser, theme, viewport, options = {}) {
  const { intro = false, wipe = true, as, expected = () => false, ...contextOptions } = options;
  if (wipe) await wipeFund();
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, ...contextOptions });
  await context.addInitScript(
    ([t, key, skipIntro]) => {
      try {
        localStorage.setItem('fluff-fund/theme', t);
      } catch {}
      try {
        if (skipIntro) sessionStorage.setItem(key, '1');
      } catch {}
    },
    [theme, INTRO_KEY, !intro],
  );
  const page = await context.newPage();
  const label = `${theme} ${viewport.width}px${as ? ` as ${as}` : ''}`;
  const errors = [];
  page.on('console', (m) => {
    if (m.type() !== 'error' || expected(m.text())) return;
    errors.push(m.text());
    fail(`console error (${label}): ${m.text()}`);
  });
  page.on('pageerror', (e) => {
    errors.push(e.message);
    fail(`page error (${label}): ${e.message}`);
  });
  return { context, page, errors };
}

/** Loads and settles at the top without walking the page, so scroll reveals below are still waiting. */
async function loadPage(browser, theme, viewport, options = {}) {
  const { context, page, errors } = await freshPage(browser, theme, viewport, options);
  await page.goto(urlAs(options.as), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(SETTLE_MS);
  return { context, page, errors };
}

async function openPage(browser, theme, viewport, options = {}) {
  const { context, page } = await loadPage(browser, theme, viewport, options);
  // Walk down the page so first-view effects (progress fills) play, then return to the top.
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += 400) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(1800);
  return { context, page };
}

/** Every axe run, printed at the end beside the result. */
let axeRuns = 0;

async function runAxe(page, label) {
  axeRuns++;
  await page.addScriptTag({ path: axePath });
  const violations = await page.evaluate(async (tags) => {
    const r = await window.axe.run(document, { runOnly: { type: 'tag', values: tags } });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, target: v.nodes[0]?.target.join(' ') }));
  }, AXE_TAGS);
  console.log(`  axe ${label}: ${violations.length} violations`);
  for (const v of violations) fail(`axe ${label}: ${v.id} [${v.impact}] x${v.nodes} first: ${v.target}`);
}

async function checkReflow(page, label) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  const ok = scrollWidth <= innerWidth;
  console.log(`  reflow ${label}: scrollWidth ${scrollWidth}, innerWidth ${innerWidth} ${ok ? 'ok' : 'OVERFLOW'}`);
  if (!ok) fail(`horizontal overflow at ${label}`);
}

const norm = (t) => t.replace(/\u00a0/g, ' ').trim();

/** Left edge and width of every grid wrapper in the Targets section. */
async function gridBoxes(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('#targets [data-rise]')].map((el) => {
      const r = el.getBoundingClientRect();
      return { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width) };
    }),
  );
}

async function checkGridDesktop(page, label) {
  const boxes = await gridBoxes(page);
  const rows = new Map();
  for (const b of boxes) rows.set(b.top, [...(rows.get(b.top) ?? []), b.width]);
  const ratio = (w) => Math.round((w / boxes.reduce((m, b) => Math.max(m, b.width), 0)) * 100);
  const shape = [...rows.values()].map((r) => r.length).join(',');
  console.log(`  grid ${label}: ${boxes.length} wrappers, row sizes ${shape}`);
  if (boxes.length !== 6) fail(`grid ${label}: expected 5 cards + slot, got ${boxes.length}`);
  if (shape !== '3,3') fail(`grid ${label}: expected rows of 3 and 3, got ${shape}`);
  const first = [...rows.values()][0];
  if (!(first[0] > first[1] * 1.9 && Math.abs(first[1] - first[2]) < 2)) fail(`grid ${label}: first row is not 6/3/3 (${first})`);
  void ratio;
}

async function checkGridMobile(page, label) {
  const boxes = await gridBoxes(page);
  const one = boxes.every((b) => b.left === boxes[0].left && b.width === boxes[0].width);
  console.log(`  grid ${label}: ${boxes.length} wrappers, single column ${one}`);
  if (!one) fail(`grid ${label}: not a single column`);
}

async function safeToSpend(page) {
  return norm(
    await page.evaluate(() => {
      const el = [...document.querySelectorAll('header span')].find((s) => s.textContent.trim() === 'Safe to spend');
      return el.parentElement.querySelector('.sr-only').textContent;
    }),
  );
}

async function quickFundRoundTrip(page, theme) {
  const before = await safeToSpend(page);
  if (before !== 'Rs 480,000') fail(`safe to spend before: "${before}"`);
  await page.getByRole('button', { name: /^\+\s*Rs\s*50,000 to Leica Q3/ }).click();
  await page.waitForTimeout(400);
  const after = await safeToSpend(page);
  console.log(`  quick fund: ${before} -> ${after}`);
  if (after !== 'Rs 430,000') fail(`safe to spend after deposit: "${after}"`);
  const live = norm(await page.locator('[role="status"]').first().textContent());
  console.log(`  announcement: "${live}"`);
  if (!/^Added Rs 50,000 to Leica Q3\. New ETA \d/.test(live)) fail(`announcement text: "${live}"`);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(outDir, `desktop-1440-${theme}-toast.png`) });
  await runAxe(page, `${theme} 1440 with toast`);
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.waitForTimeout(400);
  const undone = await safeToSpend(page);
  console.log(`  undo: ${after} -> ${undone}`);
  if (undone !== 'Rs 480,000') fail(`safe to spend after undo: "${undone}"`);
}

async function cashflowPass(browser, theme) {
  // Fresh page: a wiped fund, so the seed is what this group sees.
  const { context, page } = await openPage(browser, theme, { width: 1440, height: 900 });
  const targets = page.locator('#targets');
  const etaBefore = norm(await targets.textContent());
  const fitness = () => page.getByRole('button', { name: /^Redirect 15 days sooner: Fitness club, Rs 18,500\.00/ });
  await fitness().scrollIntoViewIfNeeded();
  await fitness().click();
  await page.waitForTimeout(500);
  const etaAfter = norm(await targets.textContent());
  console.log(`  redirect Fitness club: Leica card text changed ${etaBefore !== etaAfter}`);
  if (etaBefore === etaAfter) fail('Leica card ETA did not change after redirect');
  const live = norm(await page.locator('[role="status"]').first().textContent());
  console.log(`  announcement: "${live}"`);
  if (live !== 'Fitness club redirected. Leica Q3 is 15 days sooner.') fail(`redirect announcement: "${live}"`);
  const footer = await page.getByText(/^Redirecting Rs\s18,500 a month brings Leica Q3/).count();
  if (footer !== 1) fail('redirect summary line missing');
  await page.locator('#cashflow').scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(outDir, `cashflow-${theme}-redirected.png`) });
  await runAxe(page, `${theme} 1440 cashflow redirected`);

  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(SETTLE_MS);
  const undo = page.getByRole('button', { name: /^15 days sooner, undo redirect of Fitness club/ });
  const kept = await undo.count();
  console.log(`  after reload: Fitness club still redirected ${kept === 1}`);
  if (kept !== 1) fail('redirect did not persist across reload');

  await resetFund(page);
  await page.waitForTimeout(SETTLE_MS);
  const reset = await safeToSpend(page);
  const back = await fitness().count();
  console.log(`  after wiping the fund: ${reset}, Fitness club redirectable ${back === 1}`);
  if (reset !== 'Rs 480,000') fail(`safe to spend after the wipe: "${reset}"`);
  if (back !== 1) fail('seed ledger not restored after wiping the fund');

  // Filters and the no-primary state.
  await page.getByRole('button', { name: /^Impulse/ }).click();
  const ledgerRows = page.locator('#cashflow ul').first().locator('> li');
  await page.waitForFunction(() => document.querySelectorAll('#cashflow ul')[0].children.length === 6, null, { timeout: 4000 }).catch(() => {});
  const impulseRows = await ledgerRows.count();
  if (impulseRows !== 6) fail(`Impulse filter shows ${impulseRows} rows`);
  await page.getByRole('button', { name: /^All/ }).click();
  await page.getByRole('button', { name: 'Adjust allocation' }).last().click();
  await page.waitForTimeout(600);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await context.close();
}

const vaultCard = (page, name) => page.locator('#vaults [data-rise]').filter({ hasText: name });
const SLIDE = /^Slide to (release|break)/;

/** Drag a sealed vault's knob to `share` of its track (1 = the far end), then let go. */
async function slide(page, card, share, { hold = 0, shot } = {}) {
  const t = await card.locator('button[data-release]').boundingBox();
  const k = await card.locator('[data-knob]').boundingBox();
  const y = k.y + k.height / 2;
  const from = k.x + k.width / 2;
  await page.mouse.move(from, y);
  await page.mouse.down();
  await page.mouse.move(from + (t.width - 52) * share, y, { steps: 16 });
  if (shot) await page.screenshot({ path: shot });
  await page.waitForTimeout(hold);
  await page.mouse.up();
}
const tickerText = async (card) => norm(await card.locator('span[aria-hidden="true"].font-mono').textContent());

async function vaultPass(browser, theme) {
  // Fresh page: a wiped fund, so every group below starts from the seed.
  const { context, page } = await openPage(browser, theme, { width: 1440, height: 900 });
  await page.locator('#vaults').scrollIntoViewIfNeeded();
  const cards = await page.locator('#vaults [data-rise]').count();
  console.log(`  vaults: ${cards} boxes`);
  if (cards !== 4) fail(`expected 4 vault boxes, got ${cards}`);

  // Ticker moves.
  const mm = vaultCard(page, 'Money Market Fund');
  const t1 = await tickerText(mm);
  await page.waitForTimeout(1200);
  const t2 = await tickerText(mm);
  console.log(`  ticker: ${t1} -> ${t2}`);
  if (t1 === t2 || !/^\+Rs [\d,]+\.\d{6}$/.test(t1)) fail(`ticker did not move or is malformed: "${t1}" "${t2}"`);

  // Seal Money Market Fund.
  await mm.getByRole('button', { name: /^Seal vault/ }).click();
  await page.waitForTimeout(700);
  const sealed = await safeToSpend(page);
  console.log(`  seal Money Market Fund: Rs 480,000 -> ${sealed}`);
  if (sealed !== 'Rs 405,000') fail(`safe to spend after seal: "${sealed}"`);
  const said = norm(await page.locator('[role="status"]').first().textContent());
  if (said !== 'Money Market Fund sealed. Safe to spend is now Rs 405,000.') fail(`seal announcement: "${said}"`);
  const focusedAfterSeal = await page.evaluate(() => document.activeElement?.textContent?.trim());
  if (!SLIDE.test(focusedAfterSeal ?? '')) fail(`focus after seal: "${focusedAfterSeal}"`);
  await page.waitForTimeout(900);
  await page.locator('#vaults').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(outDir, `vaults-1440-${theme}.png`) });

  // Mouse: a tap opens the confirm, a full slide breaks the seal.
  const tb = vaultCard(page, 'Treasury Bill Ladder');
  const hold = tb.getByRole('button', { name: SLIDE });
  await hold.click();
  const group = tb.getByRole('group', { name: 'Break the seal on Treasury Bill Ladder?' });
  if ((await group.count()) !== 1) fail('a tap did not open the confirm');
  await page.screenshot({ path: path.join(outDir, `vaults-1440-${theme}-confirm.png`) });
  await runAxe(page, `${theme} 1440 vault confirm`);
  await page.keyboard.press('Escape');
  const backTo = await page.evaluate(() => document.activeElement?.textContent?.trim());
  if (!SLIDE.test(backTo ?? '')) fail(`focus after Esc: "${backTo}"`);
  await slide(page, tb, 1, { shot: path.join(outDir, `vaults-1440-${theme}-sliding.png`) });
  await page.waitForTimeout(800);
  const afterHold = await safeToSpend(page);
  const sealBack = await tb.getByRole('button', { name: /^Seal vault/ }).count();
  console.log(`  slide Treasury Bill Ladder: ${afterHold}, Seal vault shown ${sealBack === 1}`);
  if (afterHold !== 'Rs 805,000') fail(`safe to spend after slide: "${afterHold}"`);
  if (sealBack !== 1) fail('Seal vault did not appear on Treasury Bill Ladder');

  // A slide let go short of the end springs back and does not break the seal.
  await tb.getByRole('button', { name: /^Seal vault/ }).click();
  await page.waitForTimeout(500);
  await slide(page, tb, 0.6, { hold: 300 });
  await page.waitForTimeout(600);
  const still = await safeToSpend(page);
  if (still !== 'Rs 405,000') fail(`a short slide changed safe to spend: "${still}"`);
  const knobBack = await tb.locator('[data-knob]').evaluate((el) => getComputedStyle(el).transform);
  if (!/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/.test(knobBack)) fail(`knob did not spring back: ${knobBack}`);
  // Windows high contrast removes fills, so the track and the knob keep a border.
  await page.emulateMedia({ forcedColors: 'active' });
  const edges = await tb.evaluate((card) =>
    ['button[data-release]', '[data-knob]'].map((s) => getComputedStyle(card.querySelector(s)).borderTopWidth),
  );
  await page.emulateMedia({ forcedColors: 'none' });
  if (edges.join() !== '1px,1px') fail(`slide control in forced colours: borders ${edges.join()}`);
  // The knob's edge stands out from its track at 3:1 or more (WCAG 1.4.11), in both themes.
  const [knobEdge, trackFill] = await tb.evaluate((card) => {
    const k = getComputedStyle(card.querySelector('[data-knob]'));
    const edge = parseFloat(k.borderTopWidth) > 0 ? k.borderTopColor : k.backgroundColor;
    return [edge, getComputedStyle(card.querySelector('button[data-release]')).backgroundColor];
  });
  const knobRatio = contrastRatio(knobEdge, trackFill);
  console.log(`  slide knob edge ${knobEdge} on track ${trackFill}: ${knobRatio.toFixed(1)}:1`);
  if (knobRatio < 3) fail(`slide knob edge is ${knobRatio.toFixed(1)}:1 on its track, under 3:1`);
  await runAxe(page, `${theme} 1440 vaults`);

  // Pause live figures: the ticker stops.
  const pause = page.getByRole('button', { name: 'Pause live figures' });
  await pause.scrollIntoViewIfNeeded();
  await pause.click();
  await page.waitForTimeout(300);
  const p1 = await tickerText(vaultCard(page, 'Everyday Buffer'));
  await page.waitForTimeout(1200);
  const p2 = await tickerText(vaultCard(page, 'Everyday Buffer'));
  console.log(`  paused ticker: ${p1} -> ${p2}`);
  if (p1 !== p2) fail(`ticker moved while paused: "${p1}" "${p2}"`);
  await context.close();

  // Keyboard on a fresh seed (R4): Enter opens the confirm, Break seal takes focus, Enter breaks.
  const kb = await openPage(browser, theme, { width: 1440, height: 900 });
  await resetFund(kb.page);
  await kb.page.waitForTimeout(SETTLE_MS);
  const kbStart = await safeToSpend(kb.page);
  if (kbStart !== 'Rs 480,000') fail(`fresh seed safe to spend: "${kbStart}"`);
  const kbHold = vaultCard(kb.page, 'Treasury Bill Ladder').getByRole('button', { name: SLIDE });
  await kbHold.evaluate((el) => el.click());
  await kb.page.waitForTimeout(300);
  const atGroup = await vaultCard(kb.page, 'Treasury Bill Ladder').getByRole('group', { name: 'Break the seal on Treasury Bill Ladder?' }).count();
  console.log(`  assistive-tech click (detail 0) opens confirm: ${atGroup === 1}`);
  if (atGroup !== 1) fail('bare click on the slide control did not open the confirm');
  await kb.page.keyboard.press('Escape');
  await kb.page.waitForTimeout(150);
  await kbHold.focus();
  await kb.page.keyboard.press('Enter');
  await kb.page.waitForTimeout(300);
  const focused = await kb.page.evaluate(() => document.activeElement?.textContent?.trim());
  console.log(`  keyboard: Enter on the slide control, focus on "${focused}"`);
  if (focused !== 'Break seal') fail(`focus after Enter: "${focused}"`);
  if ((await safeToSpend(kb.page)) !== 'Rs 480,000') fail('Enter alone changed safe to spend');
  await kb.page.keyboard.press('Tab');
  await kb.page.keyboard.press('Enter');
  await kb.page.waitForTimeout(150);
  const kept = await kb.page.evaluate(() => document.activeElement?.textContent?.trim());
  if (!SLIDE.test(kept ?? '')) fail(`focus after Keep sealed: "${kept}"`);
  await kb.page.keyboard.press(' ');
  await kb.page.waitForTimeout(300);
  const spaced = await kb.page.evaluate(() => document.activeElement?.textContent?.trim());
  if (spaced !== 'Break seal') fail(`focus after Space: "${spaced}"`);
  await kb.page.keyboard.press('Enter');
  await kb.page.waitForTimeout(800);
  const kbAfter = await safeToSpend(kb.page);
  console.log(`  keyboard break seal: ${kbStart} -> ${kbAfter}`);
  if (kbAfter !== 'Rs 880,000') fail(`safe to spend after keyboard break: "${kbAfter}"`);
  const kbSaid = norm(await kb.page.locator('[role="status"]').first().textContent());
  if (kbSaid !== 'Seal broken on Treasury Bill Ladder. Its free cash is now safe to spend.') fail(`break announcement: "${kbSaid}"`);
  await kb.context.close();

  // Phone widths: screenshot, reflow, axe.
  for (const width of [375, 320]) {
    const m = await openPage(browser, theme, { width, height: 800 });
    await m.page.locator('#vaults').scrollIntoViewIfNeeded();
    await vaultCard(m.page, 'Treasury Bill Ladder').getByRole('button', { name: SLIDE }).click();
    await m.page.waitForTimeout(500);
    await m.page.locator('#vaults').screenshot({ path: path.join(outDir, `vaults-${width}-${theme}.png`) });
    await checkReflow(m.page, `${theme} ${width}px vaults`);
    if (width === 375) await runAxe(m.page, `${theme} 375 vaults`);
    await m.context.close();
  }
}

async function menuPass(page, theme) {
  const trigger = page.getByRole('button', { name: 'More options for Tokyo Sabbatical Fund' });
  await trigger.click();
  await page.waitForTimeout(300);
  const focused = await page.evaluate(() => document.activeElement?.textContent?.trim());
  if (focused !== 'Adjust allocation') fail(`menu focus went to "${focused}"`);
  await page.screenshot({ path: path.join(outDir, `desktop-1440-${theme}-menu.png`) });
  await runAxe(page, `${theme} 1440 with menu open`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const back = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
  if (back !== 'More options for Tokyo Sabbatical Fund') fail(`Esc returned focus to "${back}"`);
}

const focusInDialog = (page) => page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]')));

async function drawerPass(page, theme) {
  const newGoal = page.getByRole('button', { name: 'New goal', exact: true });
  const dialog = page.getByRole('dialog');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);

  // Opens on the New goal tab with focus in the first field.
  await newGoal.click();
  await page.waitForTimeout(900);
  const visible = await dialog.isVisible();
  const selected = visible ? await dialog.getByRole('tab', { name: 'New goal' }).getAttribute('aria-selected') : null;
  const firstFocus = await page.evaluate(() => document.activeElement?.labels?.[0]?.textContent?.trim() ?? '');
  console.log(`  drawer: visible ${visible}, New goal tab selected ${selected}, first focus "${firstFocus}"`);
  if (!visible) fail('drawer: no dialog after New goal');
  if (selected !== 'true') fail(`drawer: New goal tab aria-selected=${selected}`);
  if (firstFocus !== 'Name') fail(`drawer: first focus on "${firstFocus}"`);
  await page.screenshot({ path: path.join(outDir, `desktop-1440-${theme}-drawer-new.png`) });
  await runAxe(page, `${theme} 1440 drawer New goal`);

  // Focus stays inside; Esc closes and refocuses the trigger.
  let escaped = 0;
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Tab');
    if (!(await focusInDialog(page))) escaped++;
  }
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press('Shift+Tab');
    if (!(await focusInDialog(page))) escaped++;
  }
  console.log(`  focus trap: 40 Tab presses, ${escaped} left the dialog`);
  if (escaped) fail(`focus trap: ${escaped} presses left the dialog`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(900);
  const closed = (await dialog.count()) === 0;
  const back = await page.evaluate(() => document.activeElement?.textContent?.trim());
  console.log(`  Esc: closed ${closed}, focus on "${back}"`);
  if (!closed) fail('Esc did not close the drawer');
  if (back !== 'New goal') fail(`Esc returned focus to "${back}"`);

  // A valid goal lands as a card and its heading takes focus in view.
  await newGoal.click();
  await page.waitForTimeout(900);
  await dialog.getByLabel('Name', { exact: true }).fill('Fellow Ode');
  await dialog.getByLabel('Target price', { exact: true }).fill('95000');
  await dialog.getByRole('button', { name: 'Add goal' }).click();
  await page.waitForTimeout(2200);
  const cards = await page.getByRole('heading', { level: 3, name: 'Fellow Ode', exact: true }).count();
  const f = await page.evaluate(() => {
    const el = document.activeElement;
    const r = el.getBoundingClientRect();
    return { tag: el.tagName, text: el.textContent.trim(), top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight };
  });
  console.log(`  add goal: ${cards} card(s) "Fellow Ode", focus ${f.tag} "${f.text}" at y ${f.top}-${f.bottom} of ${f.vh}`);
  if (cards !== 1) fail(`add goal: expected 1 "Fellow Ode" card, got ${cards}`);
  if (f.tag !== 'H3' || f.text !== 'Fellow Ode') fail(`add goal: focus on ${f.tag} "${f.text}"`);
  if (f.top < 0 || f.bottom > f.vh) fail('add goal: focused heading is off screen');

  // "Adjust allocation" opens on Allocate surplus with Tokyo's slider focused; End goes to the limit.
  await page.getByRole('button', { name: 'More options for Tokyo Sabbatical Fund' }).click();
  await page.waitForTimeout(300);
  await page.getByRole('menuitem', { name: 'Adjust allocation' }).click();
  await page.waitForTimeout(1300);
  const allocSel = await dialog.getByRole('tab', { name: 'Allocate surplus' }).getAttribute('aria-selected');
  const tokyo = dialog.getByRole('slider', { name: 'Tokyo Sabbatical Fund' });
  const tokyoFocused = await tokyo.evaluate((el) => el === document.activeElement);
  console.log(`  adjust allocation: Allocate tab selected ${allocSel}, Tokyo slider focused ${tokyoFocused}`);
  if (allocSel !== 'true') fail('adjust allocation: Allocate surplus tab not selected');
  if (!tokyoFocused) fail('adjust allocation: Tokyo slider not focused');
  await tokyo.press('End');
  await page.waitForTimeout(1200);
  const [now, max] = await Promise.all([tokyo.getAttribute('aria-valuenow'), tokyo.getAttribute('aria-valuemax')]);
  console.log(`  End on Tokyo: valuenow ${now}, valuemax ${max}, valuetext "${norm(await tokyo.getAttribute('aria-valuetext'))}"`);
  if (now !== max) fail(`End: valuenow ${now} != valuemax ${max}`);
  await page.screenshot({ path: path.join(outDir, `desktop-1440-${theme}-drawer-allocate.png`) });
  await runAxe(page, `${theme} 1440 drawer Allocate`);

  // The wheel scrolls the drawer, never the page.
  const scroller = dialog.locator('[data-lenis-prevent]');
  await scroller.evaluate((el) => el.scrollTo({ top: 0 }));
  const box = await scroller.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const read = () =>
    scroller.evaluate((el) => ({ top: Math.round(el.scrollTop), room: el.scrollHeight - el.clientHeight, y: Math.round(window.scrollY) }));
  const w0 = await read();
  await page.mouse.wheel(0, 500);
  await page.waitForTimeout(700);
  const w1 = await read();
  console.log(`  wheel: drawer scrollTop ${w0.top} -> ${w1.top} (room ${w0.room}), page scrollY ${w0.y} -> ${w1.y}`);
  if (w0.room <= 0) fail('wheel: drawer content does not overflow');
  if (w1.top === w0.top) fail('wheel: drawer did not scroll');
  if (w1.y !== w0.y) fail('wheel: page scrolled under the drawer');

  // A tap a quarter along Tokyo's track sets the value; no drag.
  const track = tokyo.locator('xpath=ancestor::*[@data-track]');
  await track.scrollIntoViewIfNeeded();
  const rail = await track.locator('[data-rail]').boundingBox();
  const v0 = await tokyo.getAttribute('aria-valuenow');
  await page.mouse.click(rail.x + rail.width * 0.25, rail.y + rail.height / 2);
  await page.waitForTimeout(400);
  const v1 = await tokyo.getAttribute('aria-valuenow');
  console.log(`  tap at 25%: valuenow ${v0} -> ${v1}`);
  if (v1 === v0) fail('tap on track did not change the value');

  // Undo changes restores the opening allocations; Esc returns focus to the card's menu button.
  await dialog.getByRole('button', { name: 'Undo changes' }).click();
  await page.waitForTimeout(300);
  const restored = await tokyo.getAttribute('aria-valuenow');
  console.log(`  Undo changes: Tokyo valuenow ${restored}`);
  if (restored !== '6500000') fail(`Undo changes left Tokyo at ${restored}`);

  // Grabbing the thumb off-centre leaves the value; a 40 px drag of it raises the value.
  await tokyo.scrollIntoViewIfNeeded();
  let tb = await tokyo.boundingBox();
  await page.mouse.move(tb.x + tb.width / 2 + 9, tb.y + tb.height / 2);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(300);
  const g0 = await tokyo.getAttribute('aria-valuenow');
  console.log(`  mouse grab thumb +9 px, no move: Tokyo ${restored} -> ${g0}`);
  if (g0 !== restored) fail(`mouse grab moved Tokyo from ${restored} to ${g0}`);
  tb = await tokyo.boundingBox();
  await page.mouse.move(tb.x + tb.width / 2 + 9, tb.y + tb.height / 2);
  await page.mouse.down();
  await page.mouse.move(tb.x + tb.width / 2 + 49, tb.y + tb.height / 2, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const g1 = await tokyo.getAttribute('aria-valuenow');
  console.log(`  mouse drag thumb 40 px right: Tokyo ${g0} -> ${g1}`);
  if (!(Number(g1) > Number(g0))) fail(`mouse thumb drag left Tokyo at ${g1}`);
  await dialog.getByRole('button', { name: 'Undo changes' }).click();
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(900);
  const back2 = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
  console.log(`  Esc after Adjust allocation: focus on "${back2}"`);
  if (back2 !== 'More options for Tokyo Sabbatical Fund') fail(`Esc after Adjust allocation focused "${back2}"`);
}

async function drawerMobile(page, theme) {
  const pill = page.locator('nav[aria-label="Sections"]:visible');
  const pb = await pill.boundingBox();
  const pillPoint = [pb.x + pb.width / 2, pb.y + pb.height / 2];
  const topAt = ([x, y]) => {
    const el = document.elementFromPoint(x, y);
    return el?.closest('[role="dialog"]') ? 'dialog' : el?.closest('nav') ? 'nav' : (el?.tagName ?? 'none');
  };
  await page.getByRole('button', { name: 'New goal', exact: true }).click();
  await page.waitForTimeout(1000);
  const over = await page.evaluate(topAt, pillPoint);
  console.log(`  sheet ${theme} 390: top element over the nav pill is ${over}`);
  if (over !== 'dialog') fail(`sheet ${theme} 390: ${over} sits over the nav pill`);
  await page.screenshot({ path: path.join(outDir, `mobile-390-${theme}-drawer-new.png`) });
  await runAxe(page, `${theme} 390 drawer New goal`);
  await page.getByRole('tab', { name: 'Allocate surplus' }).click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(outDir, `mobile-390-${theme}-drawer-allocate.png`) });
  await runAxe(page, `${theme} 390 drawer Allocate`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1000);
  const after = await page.evaluate(topAt, pillPoint);
  console.log(`  after close: top element at the nav pill is ${after}`);
  if (after !== 'nav') fail(`after close: ${after} covers the nav pill`);
}

/** Touch at 390 px: a vertical swipe over a track scrolls the sheet and keeps the value; a tap or a sideways drag sets it. */
async function touchPass(page, context, theme) {
  await page.getByRole('button', { name: 'New goal', exact: true }).click();
  await page.waitForTimeout(900);
  await page.getByRole('tab', { name: 'Allocate surplus' }).click();
  await page.waitForTimeout(600);
  const dialog = page.getByRole('dialog');
  const scroller = dialog.locator('[data-lenis-prevent]');
  const tokyo = dialog.getByRole('slider', { name: 'Tokyo Sabbatical Fund' });
  const track = tokyo.locator('xpath=ancestor::*[@data-track]');
  const value = () => tokyo.getAttribute('aria-valuenow');
  const top = () => scroller.evaluate((el) => Math.round(el.scrollTop));
  const at = async (fraction) => {
    await track.scrollIntoViewIfNeeded();
    const r = await track.locator('[data-rail]').boundingBox();
    return { x: r.x + r.width * fraction, y: r.y + r.height / 2 };
  };
  const cdp = await context.newCDPSession(page);
  const touch = async (type, x, y) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: Math.round(x), y: Math.round(y) }] });

  // Real touch swipe up from 60% along the track, clear of the thumb (touch-none, a drag handle).
  await scroller.evaluate((el) => el.scrollTo({ top: 0 }));
  let p = await at(0.6);
  const v0 = await value();
  const t0 = await top();
  await touch('touchStart', p.x, p.y);
  for (let i = 1; i <= 12; i++) {
    await touch('touchMove', p.x + i * 0.5, p.y - i * 12);
    await page.waitForTimeout(16);
  }
  await touch('touchEnd');
  await page.waitForTimeout(600);
  const v1 = await value();
  const t1 = await top();
  console.log(`  touch ${theme} swipe: Tokyo ${v0} -> ${v1}, sheet scrollTop ${t0} -> ${t1}`);
  if (v1 !== v0) fail(`touch swipe changed Tokyo from ${v0} to ${v1}`);
  if (t1 === t0) fail('touch swipe did not scroll the sheet');

  // Synthetic touch pointers that never get a pointercancel: vertical travel still commits nothing.
  p = await at(0.6);
  await track.evaluate((el, { x, y }) => {
    const fire = (type, dy) =>
      el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 41, pointerType: 'touch', isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y - dy }));
    fire('pointerdown', 0);
    for (const dy of [6, 14, 30, 60]) fire('pointermove', dy);
    fire('pointerup', 60);
  }, p);
  await page.waitForTimeout(300);
  const v2 = await value();
  console.log(`  touch ${theme} pointer swipe without cancel: Tokyo ${v1} -> ${v2}`);
  if (v2 !== v1) fail(`pointer swipe changed Tokyo from ${v1} to ${v2}`);

  // Tap at 25% sets the value. End first moves the thumb (27% at 6500000) clear of 25%; a tap on the thumb is a grab.
  await tokyo.press('End');
  await page.waitForTimeout(300);
  const vEnd = await value();
  p = await at(0.25);
  await page.touchscreen.tap(p.x, p.y);
  await page.waitForTimeout(400);
  const v3 = await value();
  console.log(`  touch ${theme} tap at 25%: Tokyo ${vEnd} -> ${v3}`);
  if (v3 === vEnd) fail('touch tap at 25% did not set Tokyo');

  // A sideways drag from 10% to 30% scrubs.
  p = await at(0.1);
  const end = await at(0.3);
  await touch('touchStart', p.x, p.y);
  for (let i = 1; i <= 10; i++) {
    await touch('touchMove', p.x + ((end.x - p.x) * i) / 10, p.y + (i % 2));
    await page.waitForTimeout(16);
  }
  await touch('touchEnd');
  await page.waitForTimeout(400);
  const v4 = await value();
  console.log(`  touch ${theme} sideways drag 10% to 30%: Tokyo ${v3} -> ${v4}`);
  if (v4 === v3) fail('touch drag did not change Tokyo');

  // Touching the thumb off-centre leaves the value; a 40 px drag of it raises the value.
  await track.scrollIntoViewIfNeeded();
  let tb = await tokyo.boundingBox();
  let cx = tb.x + tb.width / 2 + 9;
  const cy = tb.y + tb.height / 2;
  await touch('touchStart', cx, cy);
  await touch('touchEnd');
  await page.waitForTimeout(300);
  const v5 = await value();
  console.log(`  touch ${theme} grab thumb +9 px, no move: Tokyo ${v4} -> ${v5}`);
  if (v5 !== v4) fail(`touch grab moved Tokyo from ${v4} to ${v5}`);
  await tokyo.press('Home');
  await page.waitForTimeout(300);
  const v6 = await value();
  tb = await tokyo.boundingBox();
  cx = tb.x + tb.width / 2 + 9;
  await touch('touchStart', cx, cy);
  for (let i = 1; i <= 8; i++) {
    await touch('touchMove', cx + i * 5, cy);
    await page.waitForTimeout(16);
  }
  await touch('touchEnd');
  await page.waitForTimeout(400);
  const v7 = await value();
  console.log(`  touch ${theme} drag thumb 40 px right: Tokyo ${v6} -> ${v7}`);
  if (!(Number(v7) > Number(v6))) fail(`touch thumb drag left Tokyo at ${v7}`);
  await cdp.detach();
}

// ---- Motion safety (Task 8) ----

/** Waits until `ms` after `t0` (Date.now() when the page finished loading). */
const until = (page, t0, ms) => page.waitForTimeout(Math.max(0, ms - (Date.now() - t0)));
/**
 * Waits until the sign-in gate hands over to App (#main attached) and returns that moment. The intro and
 * the opening mount with App, after the sign-in and the fund's first snapshot, so their times run from here.
 * It polls every frame: a locator's backoff can see the mount up to 500 ms late, longer than the lift alone.
 */
async function appMounted(page) {
  await page.waitForFunction(() => document.querySelector('#main'), null, { polling: 'raf', timeout: 10000 });
  return Date.now();
}
const curtainUp = (page) => page.evaluate(() => Boolean(document.querySelector('[data-intro]')));
const pageInert = (page) =>
  page.evaluate(() => ['#main', 'header'].map((s) => Boolean(document.querySelector(s)?.inert)));

/** Reduced motion: no intro, and every animated hook, heading and seal sits in its final state. */
async function reducedMotionPass(browser, theme) {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    // No session flag: under reduced motion the intro must not show even on a first visit.
    const { context, page } = await freshPage(browser, theme, viewport, { intro: true, reducedMotion: 'reduce' });
    await page.goto(url, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(800);
    const label = `${theme} ${viewport.width}`;
    for (const where of ['top', 'bottom']) {
      if (where === 'bottom') {
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await page.waitForTimeout(400);
      }
      const r = await page.evaluate(() => {
        const bad = [];
        for (const el of document.querySelectorAll('h2, [data-rise], [data-anim], [role="img"]')) {
          const cs = getComputedStyle(el);
          if (cs.opacity !== '1' || (cs.clipPath && cs.clipPath !== 'none') || cs.visibility === 'hidden') {
            const name = el.getAttribute('data-anim') ?? el.tagName.toLowerCase();
            bad.push(`${name} opacity ${cs.opacity} clip ${cs.clipPath} visibility ${cs.visibility}`);
          }
        }
        const vw = innerWidth;
        const vh = innerHeight;
        const covers = [...document.querySelectorAll('[aria-hidden="true"]')].filter((el) => {
          // The film grain is a fixed, pointer-transparent 3% texture; noisePass checks its attributes.
          if (el.hasAttribute('data-noise')) return false;
          if (getComputedStyle(el).position !== 'fixed') return false;
          const b = el.getBoundingClientRect();
          return b.left <= 0 && b.top <= 0 && b.right >= vw && b.bottom >= vh;
        }).length;
        const checked = document.querySelectorAll('h2, [data-rise], [data-anim], [role="img"]').length;
        return { bad, covers, checked, curtain: Boolean(document.querySelector('[data-intro]')) };
      });
      console.log(`  reduced motion ${label} ${where}: ${r.checked} elements, ${r.bad.length} not final, ${r.covers} fixed aria-hidden covers`);
      for (const b of r.bad.slice(0, 5)) fail(`reduced motion ${label} ${where}: ${b}`);
      if (r.covers) fail(`reduced motion ${label} ${where}: ${r.covers} fixed aria-hidden element(s) cover the viewport`);
      if (r.curtain) fail(`reduced motion ${label}: the intro curtain is present`);
    }
    if (viewport.width === 1440) await page.screenshot({ path: path.join(outDir, `reduced-1440-${theme}.png`) });
    await context.close();
  }
}

/**
 * Intro: present at 200 ms, gone by 2000 ms; a key at 300 ms or a press lifts it within 200 ms. After the
 * sign-in gate only the lift plays: the wordmark is whole and visible, never split into rising letters.
 */
async function introPass(browser, theme) {
  const viewport = { width: 1440, height: 900 };

  // Plays through: curtain up and page inert at 200 ms, all restored by 2000 ms, skipped on reload.
  {
    const { context, page } = await freshPage(browser, theme, viewport, { intro: true });
    await page.goto(url, { waitUntil: 'load' });
    const t0 = await appMounted(page);
    await until(page, t0, 200);
    const up = await curtainUp(page);
    const inert = await pageInert(page);
    const word = await page.evaluate(() => {
      const p = document.querySelector('[data-intro] p');
      return p ? { split: p.children.length, opacity: getComputedStyle(p).opacity } : null;
    });
    console.log(`  intro ${theme}: wordmark at 200 ms ${word ? `${word.split} split letters, opacity ${word.opacity}` : 'absent'}`);
    if (!word || word.split > 0 || word.opacity !== '1') fail(`intro ${theme}: the wordmark rises again after the gate (${JSON.stringify(word)})`);
    await until(page, t0, 300);
    await page.screenshot({ path: path.join(outDir, `intro-300-${theme}.png`) });
    await until(page, t0, 2000);
    const after = await page.evaluate((key) => ({
      curtain: Boolean(document.querySelector('[data-intro]')),
      inert: ['#main', 'header', 'nav', 'footer'].some((s) => document.querySelector(s)?.inert),
      stopped: document.documentElement.classList.contains('lenis-stopped'),
      flag: sessionStorage.getItem(key),
    }), INTRO_KEY);
    console.log(`  intro ${theme}: curtain at 200 ms ${up}, inert ${inert}; at 2000 ms curtain ${after.curtain}, inert ${after.inert}, scroll stopped ${after.stopped}, flag ${after.flag}`);
    if (!up) fail(`intro ${theme}: no curtain at 200 ms`);
    if (!inert.every(Boolean)) fail(`intro ${theme}: #main and header not inert under the curtain (${inert})`);
    if (after.curtain) fail(`intro ${theme}: curtain still up at 2000 ms`);
    if (after.inert) fail(`intro ${theme}: page still inert after the intro`);
    if (after.stopped) fail(`intro ${theme}: smooth scroll still stopped after the intro`);
    if (after.flag === null) fail(`intro ${theme}: session flag not set`);
    await page.waitForTimeout(800);
    await page.mouse.move(720, 450);
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(1000);
    const scrolled = await page.evaluate(() => Math.round(window.scrollY));
    console.log(`  intro ${theme}: wheel after the intro scrolls the page to ${scrolled}`);
    if (scrolled <= 0) fail(`intro ${theme}: page does not scroll after the intro`);
    await page.reload({ waitUntil: 'load' });
    await appMounted(page);
    await page.waitForTimeout(200);
    if (await curtainUp(page)) fail(`intro ${theme}: curtain shown again in the same session`);
    await context.close();
  }

  // A key at 300 ms lifts it within 200 ms.
  {
    const { context, page } = await freshPage(browser, theme, viewport, { intro: true });
    await page.goto(url, { waitUntil: 'load' });
    const t0 = await appMounted(page);
    await until(page, t0, 300);
    const before = await curtainUp(page);
    const pressed = Date.now();
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('[data-intro]'), null, { timeout: 1000, polling: 'raf' }).catch(() => {});
    const took = Date.now() - pressed;
    const inert = await pageInert(page);
    console.log(`  intro ${theme} key skip: curtain before ${before}, gone ${took} ms after the key, inert ${inert}`);
    if (!before) fail(`intro ${theme} key skip: no curtain at 300 ms`);
    if (took > 200) fail(`intro ${theme} key skip: curtain took ${took} ms to go`);
    if (inert.some(Boolean)) fail(`intro ${theme} key skip: page still inert`);
    await context.close();
  }

  // A click or a tap lifts it and does not also press the button underneath (a tap's click comes
  // after the curtain has gone, so it would land on the page).
  for (const how of ['click', 'tap']) {
    const { context, page } = await freshPage(browser, theme, viewport, { intro: true, hasTouch: how === 'tap' });
    await page.goto(url, { waitUntil: 'load' });
    const t0 = await appMounted(page);
    const target = await page.locator('header button:visible', { hasText: 'New goal' }).boundingBox();
    const x = target.x + target.width / 2;
    const y = target.y + target.height / 2;
    await until(page, t0, 300);
    const pressed = Date.now();
    if (how === 'tap') await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    await page.waitForFunction(() => !document.querySelector('[data-intro]'), null, { timeout: 1000, polling: 'raf' }).catch(() => {});
    const took = Date.now() - pressed;
    await page.waitForTimeout(500);
    const dialogs = await page.getByRole('dialog').count();
    console.log(`  intro ${theme} ${how} skip: curtain gone ${took} ms after the ${how}, dialogs opened ${dialogs}`);
    if (took > 200) fail(`intro ${theme} ${how} skip: curtain took ${took} ms to go`);
    if (dialogs) fail(`intro ${theme} ${how} skip: the skipping ${how} also opened the drawer`);
    await context.close();
  }

  // The opening with the session flag set: no curtain; by 4000 ms everything it moved is in place.
  {
    const { context, page } = await freshPage(browser, theme, viewport);
    await page.goto(url, { waitUntil: 'load' });
    const t0 = await appMounted(page);
    const curtain = await curtainUp(page);
    await until(page, t0, 2500);
    await page.screenshot({ path: path.join(outDir, `opening-2500-${theme}.png`) });
    await until(page, t0, 4000);
    const r = await page.evaluate(() => {
      const moved = [...document.querySelectorAll('header, [data-anim="hero-label"], [data-anim="marker"], [data-anim="curve-area"]')];
      const line = document.querySelector('[data-anim="curve-line"]');
      return {
        dim: moved.filter((el) => getComputedStyle(el).opacity !== '1').length,
        dash: line.style.strokeDasharray || 'none',
      };
    });
    console.log(`  opening ${theme}: curtain ${curtain}; at 4000 ms ${r.dim} element(s) below full opacity, curve dash ${r.dash}`);
    if (curtain) fail(`opening ${theme}: curtain shown with the session flag set`);
    if (r.dim) fail(`opening ${theme}: ${r.dim} element(s) left below full opacity`);
    if (r.dash !== 'none') fail(`opening ${theme}: curve left with dash ${r.dash}`);
    await context.close();
  }
}

/** The drawer keeps the wheel; once it closes the wheel scrolls the page again. */
async function drawerWheelPass(browser, theme) {
  const { context, page } = await openPage(browser, theme, { width: 1440, height: 900 });
  await page.getByRole('button', { name: 'New goal', exact: true }).click();
  await page.waitForTimeout(900);
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('tab', { name: 'Allocate surplus' }).click();
  await page.waitForTimeout(600);
  const panel = dialog.locator('[data-lenis-prevent]');
  await panel.evaluate((el) => el.scrollTo({ top: 0 }));
  const box = await panel.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const read = () => panel.evaluate((el) => ({ top: Math.round(el.scrollTop), room: el.scrollHeight - el.clientHeight, y: Math.round(window.scrollY) }));
  const a = await read();
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(700);
  const b = await read();
  console.log(`  drawer wheel ${theme}: panel scrollTop ${a.top} -> ${b.top} (room ${a.room}), page scrollY ${a.y} -> ${b.y}`);
  if (a.room <= 0) fail(`drawer wheel ${theme}: panel does not overflow`);
  if (!(b.top > a.top)) fail(`drawer wheel ${theme}: panel did not scroll`);
  if (b.y !== a.y) fail(`drawer wheel ${theme}: page scrolled under the drawer`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(900);
  await page.mouse.move(720, 450);
  const y0 = await page.evaluate(() => Math.round(window.scrollY));
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(1000);
  const y1 = await page.evaluate(() => Math.round(window.scrollY));
  console.log(`  drawer closed ${theme}: wheel 400 px scrolls the page ${y0} -> ${y1}`);
  if (!(y1 > y0)) fail(`drawer closed ${theme}: the wheel no longer scrolls the page`);
  await context.close();
}

/** Tab through the whole page: each focused element is inside the viewport and clear of the header and nav pill. */
async function focusPass(browser, theme, viewport) {
  // Not walked first: rows below are still waiting to rise when Tab reaches them.
  const { context, page } = await loadPage(browser, theme, viewport);
  const label = `${theme} ${viewport.width}`;
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    document.activeElement?.blur();
  });
  await page.waitForTimeout(300);
  let stops = 0;
  let problems = 0;
  let unrevealed = 0;
  for (let i = 0; i < 400; i++) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(40);
    const f = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return { end: true };
      // Element identity, so the walk stops where Tab wraps back to the start.
      window.__tabSeen ??= new WeakSet();
      if (window.__tabSeen.has(el)) return { end: true };
      window.__tabSeen.add(el);
      const r = el.getBoundingClientRect();
      const visible = (n) => n && getComputedStyle(n).display !== 'none' && n.getBoundingClientRect().width > 0;
      const header = document.querySelector('header');
      const pill = [...document.querySelectorAll('nav[aria-label="Sections"]')].find((n) => !header.contains(n) && visible(n));
      const hit = (b) => b && r.left < b.right && b.left < r.right && r.top < b.bottom && b.top < r.bottom;
      const onTop = getComputedStyle(el).position === 'fixed'; // the skip link sits above everything
      return {
        name: `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40)}"`,
        rect: [r.left, r.top, r.right, r.bottom].map(Math.round),
        inside: r.top >= -1 && r.left >= -1 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1,
        underHeader: !onTop && !header.contains(el) && hit(header.getBoundingClientRect()),
        underPill: !onTop && pill && !pill.contains(el) && hit(pill.getBoundingClientRect()),
      };
    });
    if (f.end) {
      if (stops) break;
      continue;
    }
    stops++;
    if (!f.inside || f.underHeader || f.underPill) {
      problems++;
      fail(`focus ${label}: "${f.name}" at ${f.rect} ${!f.inside ? 'outside the viewport' : f.underHeader ? 'under the header' : 'under the nav pill'}`);
    }
    // Whatever rises around the focused element is fully shown within 700 ms of the Tab.
    const shown = await page
      .waitForFunction(
        () => {
          const a = document.activeElement?.closest('[data-rise], [data-anim]');
          return !a || getComputedStyle(a).opacity === '1';
        },
        null,
        { timeout: 700, polling: 'raf' },
      )
      .then(
        () => true,
        () => false,
      );
    if (!shown) {
      unrevealed++;
      fail(`focus ${label}: "${f.name}" sits in a wrapper below full opacity 700 ms after the Tab`);
    }
  }
  console.log(`  focus ${label}: ${stops} tab stops, ${problems} obscured or off screen, ${unrevealed} in unrevealed wrappers`);
  if (stops < 20) fail(`focus ${label}: only ${stops} tab stops reached`);
  await context.close();
}

/** Deleting goals shrinks the page; rows and seals further down still show once scrolled to. */
async function shrinkPass(browser, theme) {
  const { context, page } = await loadPage(browser, theme, { width: 390, height: 844 });
  const height = () => page.evaluate(() => document.documentElement.scrollHeight);
  const before = await height();
  for (const name of ['Leica Q3 Camera', 'Tokyo Sabbatical Fund', 'Emergency Liquidity Reserve', 'Herman Miller Embody']) {
    await page.getByRole('button', { name: `More options for ${name}` }).click();
    await page.getByRole('menuitem', { name: 'Delete goal' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete goal' }).click();
    await page.waitForTimeout(700);
    const heldOn = await page.evaluate(() => {
      const a = document.activeElement;
      return a && a !== document.body ? `${a.tagName} ${a.id}` : 'BODY';
    });
    console.log(`  shrink ${theme} 390: after deleting ${name} focus is on ${heldOn}`);
    if (heldOn === 'BODY') fail(`shrink ${theme}: focus fell to body after deleting ${name}`);
  }
  await page.waitForTimeout(800);
  const after = await height();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(1500);
  const r = await page.evaluate(() => {
    const all = [...document.querySelectorAll('[data-rise], [data-anim="seal"]')];
    const dim = all.filter((el) => getComputedStyle(el).opacity !== '1');
    return { count: all.length, dim: dim.map((el) => (el.textContent ?? '').trim().slice(0, 30)) };
  });
  console.log(`  shrink ${theme} 390: page ${before} -> ${after} px after 4 deletes; ${r.count} rows and seals, ${r.dim.length} below full opacity at the bottom`);
  if (!(after < before)) fail(`shrink ${theme}: page did not shrink (${before} -> ${after})`);
  for (const d of r.dim) fail(`shrink ${theme}: "${d}" left below full opacity`);
  await context.close();
}

/** Clicking "Vaults" in the nav focuses the Vaults title and lands it just below the header. */
async function anchorPass(browser, theme) {
  const { context, page } = await openPage(browser, theme, { width: 1440, height: 900 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  await page.locator('header nav').getByRole('link', { name: 'Vaults' }).click();
  await page.waitForTimeout(2000);
  const r = await page.evaluate(() => ({
    id: document.activeElement?.id,
    top: Math.round(document.getElementById('vaults-title').getBoundingClientRect().top),
  }));
  console.log(`  anchor ${theme}: focus on #${r.id}, title top ${r.top} px`);
  if (r.id !== 'vaults-title') fail(`anchor ${theme}: focus on #${r.id}`);
  if (!(r.top >= 80 && r.top <= 160)) fail(`anchor ${theme}: #vaults-title top at ${r.top} px`);
  await context.close();
}

// ---- Final pass (Task 9): responsive, spotlight, keyboard walkthrough, contrast ----

/** True when `locator`'s text sits on one line (every client rect of its text shares a top). */
const oneLine = (locator) =>
  locator.evaluate((el) => {
    const tops = new Set();
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const parent = n.parentElement;
      // Skip visually hidden suffixes: they are 1 px boxes whose words stack.
      if (!n.textContent.trim() || (getComputedStyle(parent).position === 'absolute' && parent.clientWidth <= 1)) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) if (r.width > 0) tops.add(Math.round(r.top / 4));
    }
    return tops.size <= 1;
  });

/** Text cut off by an ellipsis or a clipped box, anywhere on the page. */
const clippedText = (page) =>
  page.evaluate(() => {
    const bad = [];
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest('[aria-hidden="true"], .sr-only, .visually-hidden')) continue;
      if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'inline') continue;
      if (cs.position === 'absolute' && el.clientWidth <= 1) continue; // visually hidden (sr-only at a breakpoint)
      const clips = cs.overflowX !== 'visible' || cs.textOverflow === 'ellipsis';
      if (clips && el.scrollWidth > el.clientWidth + 1) bad.push(`${el.tagName.toLowerCase()} "${el.textContent.trim().slice(0, 30)}" ${el.scrollWidth}>${el.clientWidth}`);
    }
    return bad;
  });

/** Layout checks shared by every width and by the 400% zoom emulation. */
async function layoutChecks(page, label, { full }) {
  await checkReflow(page, label);
  const total = page.locator('main span.sr-only').filter({ hasText: /^Rs\s7,947,000$/ }).locator('..').first();
  if ((await total.count()) === 0) fail(`${label}: hero total "Rs 7,947,000" not found`);
  else {
    // Odometer digits sit in fixed slots: one line means every slot shares a top and the box is one line tall.
    const line = await total.evaluate((el) => {
      const tops = new Set([...el.querySelectorAll('[aria-hidden="true"] > span')].map((n) => Math.round(n.getBoundingClientRect().top)));
      return { tops: tops.size, height: el.getBoundingClientRect().height, right: Math.round(el.getBoundingClientRect().right), vw: innerWidth, font: parseFloat(getComputedStyle(el).fontSize) };
    });
    if (line.tops !== 1 || line.height > line.font * 1.5 || line.right > line.vw) fail(`${label}: "Rs 7,947,000" wraps ${JSON.stringify(line)}`);
  }

  // "Discretionary" is visible in full beside the income bar, whatever width its segment has.
  const legendLabel = page.locator('#cashflow li').filter({ hasText: /^Discretionary/ }).first();
  await legendLabel.scrollIntoViewIfNeeded();
  const fits = await legendLabel.evaluate((el) => {
    const b = el.getBoundingClientRect();
    return b.width > 0 && el.scrollWidth <= el.clientWidth + 1 && b.left >= 0 && b.right <= innerWidth;
  });
  if (!fits) fail(`${label}: the "Discretionary" label is cut off or off screen`);

  // Seal controls stay on one line. A short press on a sealed vault opens its confirm.
  await page.locator('#vaults').scrollIntoViewIfNeeded();
  const hold = page.locator('#vaults button[data-release]').first();
  for (const line of await hold.locator('.truncate').all())
    if (!(await oneLine(line))) fail(`${label}: "${norm(await line.textContent())}" in the slide control wraps`);
  await hold.click();
  for (const name of ['Break seal', 'Keep sealed']) {
    const b = page.locator('#vaults').getByRole('button', { name, exact: true }).first();
    if (!(await oneLine(b))) fail(`${label}: "${name}" wraps`);
  }
  await page.keyboard.press('Escape');

  // Fixed-costs chevron: present and rotates with the open state.
  await page.locator('#cashflow summary').scrollIntoViewIfNeeded();
  const chev = page.locator('#cashflow summary svg');
  if ((await chev.count()) !== 1) fail(`${label}: fixed-costs summary has no chevron`);
  else {
    const turn = async () => chev.evaluate((el) => getComputedStyle(el).rotate);
    const closed = await turn();
    await page.locator('#cashflow summary').click();
    await page.waitForTimeout(500);
    const open = await turn();
    await page.locator('#cashflow summary').click();
    if (closed === open) fail(`${label}: the chevron does not turn when the fixed costs open`);
  }

  const clipped = await clippedText(page);
  console.log(`  layout ${label}: ${clipped.length} clipped text node(s)`);
  for (const c of clipped.slice(0, 6)) fail(`${label}: clipped text ${c}`);
  if (full) await page.evaluate(() => window.scrollTo(0, 0));
}

async function responsivePass(browser, theme) {
  for (const [name, viewport] of [
    ['mobile-320', { width: 320, height: 640 }],
    ['mobile-390', { width: 390, height: 844 }],
    ['tablet-768', { width: 768, height: 1024 }],
    ['laptop-1024', { width: 1024, height: 768 }],
    ['desktop-1440', { width: 1440, height: 900 }],
  ]) {
    const { context, page } = await openPage(browser, theme, viewport);
    const label = `${theme} ${viewport.width}px`;
    if (viewport.width === 768) await page.screenshot({ path: path.join(outDir, `tablet-768-${theme}.png`), fullPage: true });
    await layoutChecks(page, label, { full: true });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    await checkReflow(page, `${label} after checks`);
    await page.locator('#vaults').scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(outDir, `${name}-${theme}-vaults.png`) });
    await context.close();
  }
  // 400% zoom: a 360 x 800 viewport at device scale 4 (1440 device px across).
  const { context, page } = await openPage(browser, theme, { width: 360, height: 800 }, { deviceScaleFactor: 4 });
  await layoutChecks(page, `${theme} 400% zoom`, { full: true });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: path.join(outDir, `zoom-400-${theme}.png`), scale: 'css' });
  await context.close();
}

/** Noise overlay and card spotlight. */
async function effectsPass(browser, theme) {
  const { context, page } = await openPage(browser, theme, { width: 1440, height: 900 });
  const noise = await page.evaluate(() => {
    const els = document.querySelectorAll('svg[data-noise]');
    const el = els[0];
    if (!el) return null;
    const cs = getComputedStyle(el);
    const turb = el.querySelector('feTurbulence');
    return {
      count: els.length,
      position: cs.position,
      z: cs.zIndex,
      opacity: cs.opacity,
      events: cs.pointerEvents,
      hidden: el.getAttribute('aria-hidden'),
      type: turb?.getAttribute('type'),
      freq: turb?.getAttribute('baseFrequency'),
      octaves: turb?.getAttribute('numOctaves'),
      stitch: turb?.getAttribute('stitchTiles'),
      animated: el.querySelectorAll('animate, animateTransform, set').length,
    };
  });
  console.log(`  noise ${theme}: ${JSON.stringify(noise)}`);
  if (!noise || noise.count !== 1) fail('noise overlay: expected exactly one');
  else if (
    noise.position !== 'fixed' || noise.z !== '100' || noise.opacity !== '0.03' || noise.events !== 'none' ||
    noise.hidden !== 'true' || noise.type !== 'fractalNoise' || noise.freq !== '0.8' || noise.octaves !== '3' ||
    noise.stitch !== 'stitch' || noise.animated !== 0
  ) fail(`noise overlay attributes wrong: ${JSON.stringify(noise)}`);

  // Hover: the ring lights at the pointer without touching React state, and the card keeps its radius and focus ring.
  const card = page.locator('#targets [data-rise] .spotlight').first();
  await card.scrollIntoViewIfNeeded();
  const box = await card.boundingBox();
  await page.mouse.move(box.x + 60, box.y + 40);
  await page.mouse.move(box.x + 140, box.y + 90);
  await page.waitForTimeout(700);
  const lit = await card.evaluate((el) => {
    const before = getComputedStyle(el, '::before');
    return {
      opacity: before.opacity,
      x: el.style.getPropertyValue('--x'),
      y: el.style.getPropertyValue('--y'),
      image: before.backgroundImage,
      composite: before.maskComposite || before.webkitMaskComposite,
      radius: before.borderTopLeftRadius,
      events: before.pointerEvents,
      cardRadius: getComputedStyle(el).borderTopLeftRadius,
    };
  });
  console.log(`  spotlight ${theme}: ${JSON.stringify({ ...lit, image: lit.image.slice(0, 40) })}`);
  if (lit.opacity !== '1') fail(`spotlight ${theme}: ::before opacity ${lit.opacity} on hover`);
  if (lit.x !== '140px' || lit.y !== '90px') fail(`spotlight ${theme}: --x/--y "${lit.x}" "${lit.y}", expected 140px 90px`);
  if (!/260px/.test(lit.image) || !/radial-gradient/.test(lit.image)) fail(`spotlight ${theme}: gradient "${lit.image}"`);
  if (!/exclude|xor/.test(lit.composite)) fail(`spotlight ${theme}: mask composite "${lit.composite}"`);
  if (lit.radius !== lit.cardRadius || lit.cardRadius !== '24px') fail(`spotlight ${theme}: radius ${lit.radius} vs card ${lit.cardRadius}`);
  await page.screenshot({ path: path.join(outDir, `spotlight-${theme}.png`) });
  await page.mouse.move(2, 2);
  await page.waitForTimeout(700);
  const off = await card.evaluate((el) => getComputedStyle(el, '::before').opacity);
  if (off !== '0') fail(`spotlight ${theme}: ::before opacity ${off} when the pointer leaves`);

  // Vault card keeps its 20 px radius and its brushed overlay.
  const vault = await page.locator('#vaults .spotlight').first().evaluate((el) => ({
    radius: getComputedStyle(el).borderTopLeftRadius,
    inner: getComputedStyle(el.firstElementChild).backgroundImage.includes('repeating-linear-gradient'),
    before: getComputedStyle(el, '::before').borderTopLeftRadius,
  }));
  if (vault.radius !== '20px' || vault.before !== '20px' || !vault.inner) fail(`spotlight ${theme}: vault ${JSON.stringify(vault)}`);

  // A focus ring on a control inside a card is unchanged.
  await page.getByRole('button', { name: /^\+\s*Rs\s*50,000 to Leica Q3/ }).focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  const ring = await page.evaluate(() => {
    const cs = getComputedStyle(document.activeElement);
    return { style: cs.outlineStyle, width: cs.outlineWidth, offset: cs.outlineOffset };
  });
  if (ring.style === 'none' || ring.width !== '2px' || ring.offset !== '3px') fail(`spotlight ${theme}: focus ring ${JSON.stringify(ring)}`);
  await context.close();

  // Touch: hover is off, so the layers are not rendered.
  const touch = await freshPage(browser, theme, { width: 390, height: 844 }, { hasTouch: true, isMobile: true });
  await touch.page.goto(url, { waitUntil: 'load' });
  await touch.page.waitForTimeout(1500);
  const none = await touch.page.evaluate(() => ({
    hover: matchMedia('(hover: none)').matches,
    display: getComputedStyle(document.querySelector('.spotlight'), '::before').display,
  }));
  console.log(`  spotlight touch ${theme}: ${JSON.stringify(none)}`);
  if (!none.hover || none.display !== 'none') fail(`spotlight ${theme}: not off under hover: none ${JSON.stringify(none)}`);
  await touch.context.close();

  // Reduced motion: the spotlight layers are not rendered.
  const rm = await freshPage(browser, theme, { width: 1440, height: 900 }, { reducedMotion: 'reduce' });
  await rm.page.goto(url, { waitUntil: 'load' });
  await rm.page.waitForTimeout(1500);
  const shown = await rm.page.evaluate(() => {
    const el = document.querySelector('.spotlight');
    return [getComputedStyle(el, '::before').display, getComputedStyle(el, '::after').display];
  });
  if (shown.join() !== 'none,none') fail(`spotlight ${theme}: reduced motion display ${shown.join()}`);
  await rm.context.close();
}

// ---- Keyboard walkthrough: the Keyboard Navigation table, row by row ----

const activeName = (page) =>
  page.evaluate(() => {
    const e = document.activeElement;
    return (e.getAttribute('aria-label') || e.textContent || '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
  });

/** Presses Tab until the active element's name matches `re`; returns the names passed. Fails after `max` presses. */
async function tabTo(page, re, what, max = 140) {
  const seen = [];
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    const name = await activeName(page);
    seen.push(name);
    if (re.test(name)) return seen;
  }
  fail(`keyboard: Tab never reached ${what}`);
  return null;
}

async function keyboardPass(browser, theme) {
  const row = (ok, msg) => {
    console.log(`  key ${theme}: ${msg} ${ok ? 'ok' : 'FAIL'}`);
    if (!ok) fail(`keyboard ${theme}: ${msg}`);
  };
  const start = async () => {
    const c = await freshPage(browser, theme, { width: 1440, height: 900 });
    await c.page.goto(url, { waitUntil: 'load' });
    await c.page.evaluate(() => document.fonts.ready);
    await c.page.waitForTimeout(2200);
    return c;
  };
  const dialog = (page) => page.getByRole('dialog');
  const status = async (page) => norm(await page.locator('[role="status"]').first().textContent());

  // Rows 1 to 4: skip link, nav tabs, theme toggle, the account button, New goal. Tab order is checked as a sequence.
  {
    const { context, page } = await start();
    await page.keyboard.press('Tab');
    row((await activeName(page)) === 'Skip to content', 'Tab 1 is "Skip to content"');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(800);
    row(await page.evaluate(() => document.activeElement?.id === 'main' && location.hash === '#main'), 'Enter on the skip link focuses main');
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForTimeout(1500);
    const order = [];
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press('Tab');
      order.push(await activeName(page));
    }
    // Stops 1 to 10 as numbered in the audit table.
    const brand = /^Fluff Fund/.test(order[1] ?? '');
    const navOk = order.slice(2, 6).join('|') === 'Overview|Purchase Targets|Cashflow|Vaults';
    row(
      order[0] === 'Skip to content' &&
        brand &&
        navOk &&
        /^Unassigned/.test(order[6] ?? '') &&
        /^Switch to/.test(order[7] ?? '') &&
        order[8] === 'Sharing and activity' &&
        order[9] === 'New goal',
      `Tab stops 1 skip, 2 brand, 3-6 nav, 7 Unassigned, 8 theme toggle, 9 account, 10 New goal (${order.map((n, i) => `${i + 1} ${n.slice(0, 14)}`).join(', ')})`,
    );
    // Tab order so far: skip, brand link, 4 nav links, Unassigned pill, toggle, account button, New goal.
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForTimeout(1500);
    await tabTo(page, /^Vaults$/, 'the Vaults nav link');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(2200);
    const landed = await page.evaluate(() => ({ id: document.activeElement?.id, top: Math.round(document.getElementById('vaults-title').getBoundingClientRect().top) }));
    row(landed.id === 'vaults-title' && landed.top >= 80 && landed.top <= 160, `Enter on a nav tab glides and focuses its heading (top ${landed.top} px)`);
    await context.close();
  }
  {
    const { context, page } = await start();
    await tabTo(page, /^Switch to/, 'the theme toggle');
    const before = await page.evaluate(() => document.documentElement.dataset.theme);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(700);
    const flipped = await page.evaluate(() => document.documentElement.dataset.theme);
    const said = await status(page);
    row(flipped !== before && /theme/i.test(said), `Enter on the theme toggle switches ${before} to ${flipped} and announces "${said}"`);
    await page.keyboard.press('Space');
    await page.waitForTimeout(700);
    row((await page.evaluate(() => document.documentElement.dataset.theme)) === before, 'Space on the theme toggle switches back');
    // The account button opens the sharing panel; Esc closes it and returns focus.
    await tabTo(page, /^Sharing and activity$/, 'the account button');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(900);
    const panelTitle = (await dialog(page).isVisible()) ? norm((await dialog(page).locator('h2').textContent()) ?? '') : null;
    const switchCount = await dialog(page).getByRole('switch').count();
    row(panelTitle === 'Sharing', `Enter on the account button opens the "${panelTitle}" panel (${switchCount} switches before an invite)`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(900);
    const fromPanel = await activeName(page);
    row(!(await dialog(page).isVisible()) && fromPanel === 'Sharing and activity', `Esc closes the panel and returns focus to "${fromPanel}"`);
    await tabTo(page, /^New goal$/, 'New goal');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(900);
    row(
      (await dialog(page).isVisible()) && (await dialog(page).getByRole('tab', { name: 'New goal' }).getAttribute('aria-selected')) === 'true',
      'Enter on New goal opens the drawer on the New goal tab',
    );
    // Drawer: tabs answer left and right arrows; Esc closes and returns focus.
    await tabTo(page, /^(New goal|Allocate surplus)$/, 'a drawer tab');
    const tabsNow = async () => page.evaluate(() => [...document.querySelectorAll('[role="dialog"] [role="tab"]')].map((t) => t.getAttribute('aria-selected')).join());
    const t0 = await tabsNow();
    await page.keyboard.press('ArrowRight');
    const t1 = await tabsNow();
    const focusedTab = await page.evaluate(() => document.activeElement?.getAttribute('role'));
    await page.keyboard.press('ArrowLeft');
    const t2 = await tabsNow();
    row(t0 === t2 && t1 !== t0 && focusedTab === 'tab', `Drawer tabs: ArrowRight then ArrowLeft move selection (${t0} -> ${t1} -> ${t2})`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(900);
    row((await dialog(page).count()) === 0 && (await activeName(page)) === 'New goal', 'Esc closes the drawer and refocuses New goal');
    await context.close();
  }

  // Pause live figures, then the chart.
  {
    const { context, page } = await start();
    await tabTo(page, /^Pause live figures$/, 'Pause live figures');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    const paused = await activeName(page);
    await page.keyboard.press('Space');
    await page.waitForTimeout(400);
    const resumed = await activeName(page);
    row(paused === 'Resume live figures' && resumed === 'Pause live figures', `Enter pauses, Space resumes (${paused} / ${resumed})`);
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForTimeout(1500);
    await tabTo(page, /^Projected savings/, 'the projection chart');
    // The chart speaks through the page's one Announcer, 400 ms after the last step.
    const readout = async () => {
      await page.waitForTimeout(700);
      return norm(await page.locator('[role="status"]').first().textContent());
    };
    const tooltips = () => page.locator('[aria-label^="Projected savings"] > div.pointer-events-none.rounded-2xl').count();
    await page.keyboard.press('ArrowRight');
    const r1 = await readout();
    await page.keyboard.press('ArrowRight');
    const r2 = await readout();
    row(/fully funded/.test(r1) && /fully funded/.test(r2) && r1 !== r2, `Chart arrows step markers ("${r1}" then "${r2}")`);
    await page.keyboard.press('Home');
    const home = await readout();
    await page.keyboard.press('End');
    const end = await readout();
    row(home !== end && /fully funded/.test(home) && /fully funded/.test(end), `Chart Home and End jump to the ends ("${home}" / "${end}")`);
    await page.keyboard.press('ArrowLeft');
    row((await readout()) !== end, 'Chart ArrowLeft steps back from the end');
    const shown = await tooltips();
    await page.keyboard.press('Escape');
    row(shown === 1 && (await tooltips()) === 0, 'Esc hides the chart tooltip');
    await context.close();
  }

  // Cards: star, quick-fund with Undo, menu.
  {
    const { context, page } = await start();
    const pressed = (n) => page.getByRole('button', { name: `Make ${n} your Primary Focus` }).getAttribute('aria-pressed');
    await tabTo(page, /^Make Tokyo Sabbatical Fund your Primary Focus$/, 'the Tokyo star');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    const set = [await pressed('Tokyo Sabbatical Fund'), await pressed('Leica Q3 Camera')];
    await page.keyboard.press('Space');
    await page.waitForTimeout(400);
    const cleared = await pressed('Tokyo Sabbatical Fund');
    row(set.join() === 'true,false' && cleared === 'false', `Enter sets Primary Focus, Space clears it (${set.join()} then ${cleared})`);
    await tabTo(page, /^\+ Rs 50,000 to Tokyo/, 'Tokyo quick-fund');
    const before = await safeToSpend(page);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
    const after = await safeToSpend(page);
    const undoVisible = await page.getByRole('button', { name: 'Undo' }).isVisible();
    row(before === 'Rs 480,000' && after === 'Rs 430,000' && undoVisible, `Enter on quick-fund deposits (${before} to ${after}) and shows a toast with Undo`);
    await context.close();
  }
  {
    // A later change strips Undo from the standing toast, so it cannot revert that change.
    const { context, page } = await start();
    await page.getByRole('button', { name: /^\+ Rs 10,000 to Tokyo/ }).click();
    await page.waitForTimeout(500);
    const had = await page.getByRole('button', { name: 'Undo', exact: true }).count();
    await page.getByRole('switch', { name: /^Auto-sweep/ }).click();
    await page.waitForTimeout(500);
    const left = await page.getByRole('button', { name: 'Undo', exact: true }).count();
    row(had === 1 && left === 0, `a later change removes the deposit's Undo (${had} then ${left})`);
    await context.close();
  }
  {
    const { context, page } = await start();
    await tabTo(page, /^\+ Rs 10,000 to Tokyo/, 'Tokyo +10,000');
    await page.keyboard.press('Space');
    await page.waitForTimeout(500);
    const spaced = await safeToSpend(page);
    row(spaced === 'Rs 470,000', `Space on quick-fund deposits (${spaced})`);
    for (let i = 0; i < 200 && !(await activeName(page)).startsWith('Undo'); i++) await page.keyboard.press('Tab');
    const onUndo = (await activeName(page)).startsWith('Undo');
    if (onUndo) {
      await page.keyboard.press('Enter');
      await page.waitForTimeout(500);
    }
    row(onUndo && (await safeToSpend(page)) === 'Rs 480,000', 'Enter on Undo restores the deposit');
    await context.close();
  }
  {
    const { context, page } = await start();
    await tabTo(page, /^More options for Tokyo Sabbatical Fund$/, 'the Tokyo menu');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    const first = await activeName(page);
    await page.keyboard.press('ArrowDown');
    const second = await activeName(page);
    await page.keyboard.press('ArrowUp');
    const back = await activeName(page);
    row(first === 'Adjust allocation' && second !== first && back === first, `Menu: Enter focuses the first item, arrows move (${first} / ${second} / ${back})`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(900);
    const menuGone = (await page.getByRole('menuitem').count()) === 0;
    row((await activeName(page)) === 'More options for Tokyo Sabbatical Fund' && menuGone, `Esc closes the menu (${menuGone}) and refocuses its trigger ("${await activeName(page)}")`);

    // Allocation slider: arrows, Shift, Home, End, Esc.
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(1300);
    const slider = dialog(page).getByRole('slider', { name: 'Tokyo Sabbatical Fund' });
    const val = async () => Number(await slider.getAttribute('aria-valuenow'));
    const focusedSlider = await slider.evaluate((el) => el === document.activeElement);
    await page.keyboard.press('Home');
    await page.waitForTimeout(250);
    const h = await val();
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(250);
    const a = await val();
    await page.keyboard.press('Shift+ArrowRight');
    await page.waitForTimeout(250);
    const sh = await val();
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(250);
    const l = await val();
    await page.keyboard.press('End');
    await page.waitForTimeout(250);
    const e = await val();
    const max = Number(await slider.getAttribute('aria-valuemax'));
    row(
      focusedSlider && h === 0 && a === 100000 && sh === 1100000 && l === 1000000 && e === max && max > 1100000,
      `Slider: Home ${h}, Right ${a} (Rs 1,000), Shift+Right ${sh} (Rs 10,000 more), Left ${l}, End ${e} of ${max}`,
    );
    await page.keyboard.press('Escape');
    await page.waitForTimeout(900);
    row((await dialog(page).count()) === 0, 'Esc on the slider closes the drawer');
    await context.close();
  }

  // Card menu dialogs: Edit goal and Delete goal.
  {
    const { context, page } = await start();
    const MENU = 'More options for Tokyo Sabbatical Fund';
    const confirm = page.getByRole('alertdialog');
    /** Opens the Tokyo menu from its button and presses the item `downs` below the first. */
    const choose = async (downs) => {
      await page.keyboard.press('Enter');
      await page.waitForTimeout(400);
      for (let i = 0; i < downs; i++) await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(900);
    };
    const inside = (role) => page.evaluate((r) => Boolean(document.activeElement?.closest(`[role="${r}"]`)), role);
    const trapped = async (role) => {
      for (let i = 0; i < 16; i++) {
        await page.keyboard.press('Tab');
        if (!(await inside(role))) return false;
      }
      return true;
    };
    await tabTo(page, /^More options for Tokyo Sabbatical Fund$/, 'the Tokyo menu');

    await choose(1);
    const onName = await page.evaluate(() => document.activeElement?.labels?.[0]?.textContent?.trim() ?? '');
    await page.screenshot({ path: path.join(outDir, `desktop-1440-${theme}-goal-edit.png`) });
    await runAxe(page, `${theme} 1440 Edit goal`);
    const editTrap = await trapped('dialog');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(900);
    const editBack = await activeName(page);
    row(onName === 'Name' && editTrap && editBack === MENU, `Edit goal: focus on "${onName}", Tab stays inside (${editTrap}), Esc returns to "${editBack}"`);

    await choose(1);
    await page.getByLabel('Target price', { exact: true }).last().fill('3500000');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(900);
    const target = norm(await page.locator('#targets article', { hasText: 'Tokyo Sabbatical Fund' }).textContent());
    row(target.includes('Rs 3,500,000') && (await activeName(page)) === MENU, 'Enter in Edit goal saves the new target and refocuses the menu button');

    await choose(2);
    const onKeep = await activeName(page);
    await page.screenshot({ path: path.join(outDir, `desktop-1440-${theme}-goal-delete.png`) });
    await runAxe(page, `${theme} 1440 Delete goal confirm`);
    const deleteTrap = await trapped('alertdialog');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(600);
    const kept = (await confirm.count()) === 0 && (await activeName(page)) === MENU;
    row(onKeep === 'Keep goal' && deleteTrap && kept, `Delete goal: focus on "${onKeep}", Tab stays inside (${deleteTrap}), Esc keeps the goal (${kept})`);

    await choose(2);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(900);
    const left = await page.getByRole('button', { name: MENU }).count();
    const heading = await page.evaluate(() => document.activeElement?.tagName);
    const undo = await page.getByRole('button', { name: 'Undo', exact: true }).count();
    row(left === 0 && heading === 'H3' && undo === 1, `Enter on Delete goal deletes it (${left} left), focuses a card heading (${heading}) and offers Undo (${undo})`);
    await context.close();

    // Both dialogs fit 320 px.
    const narrow = await freshPage(browser, theme, { width: 320, height: 640 });
    await narrow.page.goto(url, { waitUntil: 'load' });
    await narrow.page.waitForTimeout(2200);
    for (const [item, role] of [['Edit goal', 'dialog'], ['Delete goal', 'alertdialog']]) {
      await narrow.page.getByRole('button', { name: MENU }).click();
      await narrow.page.getByRole('menuitem', { name: item }).click();
      await narrow.page.waitForTimeout(900);
      const box = await narrow.page.getByRole(role).boundingBox();
      await narrow.page.screenshot({ path: path.join(outDir, `mobile-320-${theme}-${item.split(' ')[0].toLowerCase()}-goal.png`) });
      await runAxe(narrow.page, `${theme} 320 ${item}`);
      row(box.x >= 0 && box.x + box.width <= 320 && box.y >= 0, `${item} fits 320 px (x ${Math.round(box.x)}, width ${Math.round(box.width)})`);
      await narrow.page.keyboard.press('Escape');
      await narrow.page.waitForTimeout(900);
    }
    await narrow.context.close();
  }

  // Ledger: filters, redirect and undo.
  {
    const { context, page } = await start();
    const rows = () => page.locator('#cashflow li:has(button)').count();
    await tabTo(page, /^Recurring \d+$/, 'the Recurring filter');
    const all = await rows();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(1500);
    const pressedNow = await page.getByRole('button', { name: /^Recurring/ }).getAttribute('aria-pressed');
    const recurring = await rows();
    row(pressedNow === 'true' && recurring < all && recurring > 0, `Enter selects a filter (${all} rows to ${recurring})`);
    await tabTo(page, /^Redirect .*Daraz|^Redirect .*Netflix/, 'a Redirect button');
    const name = await activeName(page);
    const merchant = /Netflix/.test(name) ? 'Netflix' : 'Daraz';
    await page.keyboard.press('Enter');
    await page.waitForTimeout(700);
    const undo = await page.getByRole('button', { name: new RegExp(`undo redirect of ${merchant}`) }).count();
    const kept = await page.evaluate(() => /undo/.test(document.activeElement?.textContent ?? ''));
    await page.keyboard.press('Space');
    await page.waitForTimeout(700);
    const undone = await page.getByRole('button', { name: new RegExp(`^Redirect .*${merchant}`) }).count();
    row(undo === 1 && kept && undone === 1, `Enter redirects ${merchant}, Space undoes it, focus stays on the button`);
    await context.close();
  }

  // Vaults: slide control, then the chevron after it.
  {
    const { context, page } = await start();
    await tabTo(page, /^Slide to release Rs 400,000 from Treasury Bill Ladder/, 'the Treasury slide control');
    await page.keyboard.press('Tab');
    const toChevron = await activeName(page);
    row(/^Show what's inside Treasury Bill Ladder/.test(toChevron), `Tab from the slide control reaches the vault chevron (${toChevron})`);
    const chev = page.getByRole('button', { name: /Show what's inside Treasury Bill Ladder/ });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
    const open = await chev.getAttribute('aria-expanded');
    await page.keyboard.press('Space');
    await page.waitForTimeout(500);
    const shut = await chev.getAttribute('aria-expanded');
    row(open === 'true' && shut === 'false', `Enter opens the vault drawer, Space closes it (${open}, ${shut})`);
    await page.keyboard.press('Shift+Tab');
    const group = page.getByRole('group', { name: 'Break the seal on Treasury Bill Ladder?' });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    const enterOk = (await group.count()) === 1 && (await activeName(page)) === 'Break seal';
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    const cancelled = (await group.count()) === 0 && SLIDE.test(await activeName(page));
    await page.keyboard.press('Space');
    await page.waitForTimeout(400);
    const spaceOk = (await group.count()) === 1 && (await activeName(page)) === 'Break seal';
    await page.keyboard.press('Escape');
    row(enterOk && cancelled && spaceOk, 'Enter and Space open the confirm on "Break seal"; Esc cancels and refocuses the slide control');
    await context.close();
  }
}


// ---- Task 10: routing canvas ----

/** The seed's day, so the Leica ETA reads 19 Feb 2027 whatever day the run is on. The clock then runs at real speed. */
const SEED_DAY = new Date('2026-12-10T06:30:00Z');

async function routingPage(browser, theme, viewport, options = {}) {
  const { time = SEED_DAY, ...rest } = options;
  const { context, page } = await freshPage(browser, theme, viewport, rest);
  // setFixedTime would freeze Date.now, and with it GSAP's ticker; install + resume lets time flow from `time`.
  await context.clock.install({ time });
  await context.clock.resume();
  await page.goto(url, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(SETTLE_MS);
  return { context, page };
}

const routeCard = (page) => page.locator('[data-routing]').locator('xpath=ancestor::div[contains(@class,"spotlight")][1]');

async function routingPass(browser, theme) {
  // Figures, keys, End, drawer leftover, reload.
  {
    const { context, page } = await routingPage(browser, theme, { width: 1440, height: 900 });
    const card = routeCard(page);
    await card.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    const text = norm(await card.textContent());
    const pcts = ['60.7%', '11.2%', '28.1%'].filter((p) => text.includes(p));
    const goalNodes = await card.locator('[data-route-goal]').count();
    console.log(`  routing ${theme}: percentages ${pcts.join(' ')}, ${goalNodes} goal nodes`);
    if (pcts.length !== 3) fail(`routing ${theme}: percentages shown ${pcts.join(',')}`);
    if (goalNodes !== 5) fail(`routing ${theme}: ${goalNodes} goal nodes, expected 5`);
    // The rise (Task 8's batch) finishes within 3 s of the card coming into view.
    const risen = await card
      .evaluate((el) => new Promise((done) => {
        const wrap = el.closest('[data-rise]');
        const t0 = performance.now();
        const tick = () => (getComputedStyle(wrap).opacity === '1' ? done(true) : performance.now() - t0 > 3000 ? done(false) : requestAnimationFrame(tick));
        tick();
      }));
    if (!risen) fail(`routing ${theme}: the canvas wrapper is below full opacity 3 s after it came into view`);
    await card.screenshot({ path: path.join(outDir, `routing-1440-${theme}.png`) });

    const disc = page.getByRole('slider', { name: 'Discretionary buffer' });
    const pool = page.getByRole('slider', { name: 'Goal pool' });
    const leicaEta = () => card.locator('[data-route-goal="leica"] [data-eta]').textContent().then(norm);
    const poolBefore = norm(await pool.textContent());
    const etaBefore = await leicaEta();
    await disc.focus();
    for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(400);
    const now = Number(await disc.getAttribute('aria-valuenow'));
    const poolAfter = norm(await pool.textContent());
    const etaAfter = await leicaEta();
    const said = norm(await page.locator('[role="status"]').first().textContent());
    console.log(`  routing ${theme}: 10 x ArrowRight ${now}, pool ${poolBefore} -> ${poolAfter}, Leica ${etaBefore} -> ${etaAfter}, said "${said}"`);
    if (now !== 10500000) fail(`routing ${theme}: aria-valuenow ${now} after 10 ArrowRight, expected 10500000`);
    if (poolBefore !== '28.1%' || poolAfter !== '26.9%') fail(`routing ${theme}: goal pool pill ${poolBefore} -> ${poolAfter}`);
    if (etaBefore !== '19 Feb 2027' || etaAfter !== '3 Mar 2027') fail(`routing ${theme}: Leica ETA ${etaBefore} -> ${etaAfter}`);
    if (said !== 'Goal pool Rs 228,821 a month. Leica Q3 now 3 Mar 2027.') fail(`routing ${theme}: release announcement "${said}"`);
    const valuetext = await disc.getAttribute('aria-valuetext');
    if (norm(valuetext ?? '') !== 'Discretionary buffer Rs 105,000, 12.4% of income') fail(`routing ${theme}: aria-valuetext "${valuetext}"`);

    // The goal pool pill moves the same value the other way.
    await pool.focus();
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(200);
    const linked = Number(await disc.getAttribute('aria-valuenow'));
    if (linked !== 10400000) fail(`routing ${theme}: ArrowRight on the goal pool left the buffer at ${linked}, expected 10400000`);

    await disc.focus();
    await page.keyboard.press('End');
    await page.waitForTimeout(400);
    const end = Number(await disc.getAttribute('aria-valuenow'));
    console.log(`  routing ${theme}: End ${end}`);
    if (end !== 12582100) fail(`routing ${theme}: End gives ${end}, expected 12582100`);
    const leftoverRow = page.locator('#cashflow li').filter({ hasText: /^Leftover for Leica Q3/ });
    const leftover = norm(await leftoverRow.locator('span.font-mono').first().textContent());
    if (leftover !== 'Rs 0') fail(`routing ${theme}: Surplus split leftover reads "${leftover}"`);
    await page.locator('#cashflow').getByRole('button', { name: 'Adjust allocation', exact: true }).click();
    await page.waitForTimeout(900);
    const drawer = norm(await page.getByRole('dialog').textContent());
    const allAllocated = drawer.includes('Rs 208,000 of Rs 208,000 allocated') && drawer.includes('Every rupee of surplus is allocated.');
    console.log(`  routing ${theme}: drawer leftover Rs 0 ${allAllocated}`);
    if (!allAllocated) fail(`routing ${theme}: the drawer does not show a Rs 0 leftover`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(900);

    await page.reload({ waitUntil: 'load' });
    await page.waitForTimeout(SETTLE_MS);
    const kept = Number(await page.getByRole('slider', { name: 'Discretionary buffer' }).getAttribute('aria-valuenow'));
    console.log(`  routing ${theme}: after reload ${kept}`);
    if (kept !== 12582100) fail(`routing ${theme}: value after reload ${kept}, expected 12582100`);
    await context.close();
  }

  // Pointer drag (1 px = Rs 500), delta chip, release announcement, + button, Restore.
  {
    const { context, page } = await routingPage(browser, theme, { width: 1440, height: 900 });
    const card = routeCard(page);
    await card.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    const disc = page.getByRole('slider', { name: 'Discretionary buffer' });
    const box = await disc.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    const grabbed = Number(await disc.getAttribute('aria-valuenow'));
    await page.mouse.move(box.x + box.width / 2 + 20, box.y + box.height / 2, { steps: 5 });
    await page.waitForTimeout(300);
    const dragged = Number(await disc.getAttribute('aria-valuenow'));
    const chip = norm((await card.locator('[data-route-goal="leica"]').textContent()) ?? '');
    await card.screenshot({ path: path.join(outDir, `routing-1440-${theme}-drag.png`) });
    await page.mouse.up();
    await page.waitForTimeout(500);
    const said = norm(await page.locator('[role="status"]').first().textContent());
    const chipGone = !/\+12 days/.test(norm(await card.locator('[data-route-goal="leica"]').textContent()));
    console.log(`  routing ${theme}: grab ${grabbed}, drag 20 px ${dragged}, chip "${chip}", released "${said}"`);
    if (grabbed !== 9500000) fail(`routing ${theme}: grabbing the pill moved it to ${grabbed}`);
    if (dragged !== 10500000) fail(`routing ${theme}: a 20 px drag gave ${dragged}, expected 10500000`);
    if (!/\+12 days/.test(chip)) fail(`routing ${theme}: no "+12 days" chip on Leica during the drag ("${chip}")`);
    if (!chipGone) fail(`routing ${theme}: the delta chip stayed after release`);
    if (said !== 'Goal pool Rs 228,821 a month. Leica Q3 now 3 Mar 2027.') fail(`routing ${theme}: drag release announcement "${said}"`);

    await page.getByRole('button', { name: 'Raise discretionary buffer by Rs 1,000' }).click();
    await page.waitForTimeout(200);
    const plus = Number(await disc.getAttribute('aria-valuenow'));
    if (plus !== 10600000) fail(`routing ${theme}: + gave ${plus}, expected 10600000`);
    await page.getByRole('button', { name: /^Restore Rs 95,000/ }).click();
    await page.waitForTimeout(200);
    const restored = Number(await disc.getAttribute('aria-valuenow'));
    if (restored !== 9500000) fail(`routing ${theme}: Restore gave ${restored}, expected 9500000`);
    await runAxe(page, `${theme} 1440 routing canvas`);
    await context.close();
  }

  // Pause live figures pauses every pulse.
  {
    const { context, page } = await routingPage(browser, theme, { width: 1440, height: 900 });
    const states = () => page.evaluate(() => [...document.querySelectorAll('[data-pulse]')].map((p) => getComputedStyle(p).animationPlayState));
    const running = await states();
    await page.getByRole('button', { name: 'Pause live figures' }).click();
    await page.waitForTimeout(300);
    const paused = await states();
    console.log(`  routing ${theme}: ${running.length} pulse paths, running ${running.every((s) => s === 'running')}, paused ${paused.every((s) => s === 'paused')}`);
    if (running.length === 0 || !running.every((s) => s === 'running')) fail(`routing ${theme}: pulses not running (${running.join()})`);
    if (paused.length === 0 || !paused.every((s) => s === 'paused')) fail(`routing ${theme}: pulses after pause ${paused.join()}`);
    await context.close();
  }

  // Reduced motion: no pulse overlays, the connectors still drawn.
  {
    const { context, page } = await routingPage(browser, theme, { width: 1440, height: 900 }, { reducedMotion: 'reduce' });
    const r = await page.evaluate(() => ({
      pulses: document.querySelectorAll('[data-pulse]').length,
      edges: document.querySelectorAll('[data-routing] > svg path').length,
    }));
    console.log(`  routing ${theme} reduced motion: ${r.pulses} pulse paths, ${r.edges} connectors`);
    if (r.pulses !== 0) fail(`routing ${theme}: ${r.pulses} pulse paths under reduced motion`);
    if (r.edges !== 8) fail(`routing ${theme}: ${r.edges} connectors under reduced motion, expected 8`);
    await context.close();
  }

  // No overflow at 320, 375, 768 and 1440 px, page and card; screenshots at 375.
  for (const width of [320, 375, 768, 1440]) {
    const { context, page } = await routingPage(browser, theme, { width, height: 900 });
    const card = routeCard(page);
    await card.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await checkReflow(page, `${theme} ${width}px routing`);
    const inside = await card.evaluate((el) => {
      const b = el.getBoundingClientRect();
      const kids = [...el.querySelectorAll('*')].filter((n) => !n.closest('.sr-only'));
      return b.left >= 0 && b.right <= innerWidth && kids.every((n) => n.getBoundingClientRect().right <= b.right + 1);
    });
    if (!inside) fail(`routing ${theme} ${width}px: something in the canvas runs past the card`);
    const clipped = (await clippedText(page)).filter((c) => /%|Rs|Restore|Lower|Raise/.test(c));
    for (const c of clipped) fail(`routing ${theme} ${width}px: clipped ${c}`);
    if (width === 375) await card.screenshot({ path: path.join(outDir, `routing-375-${theme}.png`) });
    await context.close();
  }
}

// ---- Task 11: Unassigned pill, rebalance tradeoff, monthly pacing ----

const PILL = /^Unassigned/;
/** The --accent colour as computed, to find it in a box-shadow. */
const accentRgb = (page) =>
  page.evaluate(() => {
    const s = document.createElement('span');
    s.style.color = 'var(--accent)';
    document.body.append(s);
    const c = getComputedStyle(s).color;
    s.remove();
    return c;
  });
const pillState = (pill) =>
  pill.evaluate((el) => ({
    text: [...el.querySelectorAll('.sr-only')].map((n) => n.textContent).join('').replace(/\u00a0/g, ' '),
    shadow: getComputedStyle(el).boxShadow,
    pulse: getComputedStyle(el, '::after').animationName,
    pulseDisplay: getComputedStyle(el, '::after').display,
  }));

async function unassignedPass(browser, theme) {
  const say = async (page) => norm(await page.locator('[role="status"]').first().textContent());

  // Header copy at 1440: figure, ring, pulse; the dialog; assigning to Tokyo.
  {
    const { context, page } = await routingPage(browser, theme, { width: 1440, height: 900 });
    const pill = page.getByRole('button', { name: PILL });
    const accent = await accentRgb(page);
    const s = await pillState(pill);
    const inHeader = await pill.evaluate((el) => Boolean(el.closest('header')));
    console.log(`  unassigned ${theme}: "${s.text}", header ${inHeader}, ring ${s.shadow.includes(accent)}, pulse ${s.pulse}`);
    if (s.text !== 'Rs 30,821 a month') fail(`unassigned ${theme}: pill reads "${s.text}", expected Rs 30,821`);
    if (!inHeader) fail(`unassigned ${theme}: at 1440 the pill is not in the header`);
    if (!s.shadow.includes(accent)) fail(`unassigned ${theme}: no accent ring (${s.shadow})`);
    if (s.pulse !== 'unassigned-pulse') fail(`unassigned ${theme}: pulse animation "${s.pulse}"`);
    await page.locator('header').screenshot({ path: path.join(outDir, `t11-header-1440-${theme}.png`) });

    await pill.click();
    await page.waitForTimeout(600);
    const dialog = page.getByRole('dialog', { name: 'Give it a job' });
    const line = norm(await dialog.locator('p').first().textContent());
    const tokyo = dialog.getByRole('button', { name: /^Tokyo,/ });
    const tokyoText = norm(await tokyo.textContent());
    const firstFocused = await page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]')));
    console.log(`  unassigned ${theme}: "${line}" / "${tokyoText}"`);
    if (line !== 'Rs 30,821 a month has no job. It goes to Leica Q3 until you assign it.') fail(`unassigned ${theme}: dialog line "${line}"`);
    if (tokyoText !== 'Tokyo, 158 days sooner. Leica Q3 55 days later.') fail(`unassigned ${theme}: Tokyo option "${tokyoText}"`);
    if (!firstFocused) fail(`unassigned ${theme}: focus did not move into the dialog`);
    const leicaText = norm(await dialog.getByRole('button', { name: /^Leica Q3,/ }).textContent());
    if (leicaText !== 'Leica Q3, same date. Locks it in.') fail(`unassigned ${theme}: Leica option "${leicaText}"`);
    await page.screenshot({ path: path.join(outDir, `t11-dialog-1440-${theme}.png`), clip: { x: 560, y: 0, width: 880, height: 620 } });
    await runAxe(page, `${theme} 1440 Give it a job`);

    // Esc closes and refocuses the pill.
    await page.keyboard.press('Escape');
    await page.waitForTimeout(900);
    const escOk = (await dialog.count()) === 0 && PILL.test(await activeName(page));
    if (!escOk) fail(`unassigned ${theme}: Esc did not close the dialog and refocus the pill`);

    // Shift+Tab from the first option back to the pill keeps the dialog open; Esc there closes it.
    await page.keyboard.press('Enter');
    await page.waitForTimeout(600);
    await page.keyboard.press('Shift+Tab');
    await page.waitForTimeout(200);
    const onPill = PILL.test(await activeName(page)) && (await dialog.count()) === 1;
    await page.keyboard.press('Escape');
    await page.waitForTimeout(900);
    const pillEsc = (await dialog.count()) === 0 && PILL.test(await activeName(page));
    console.log(`  unassigned ${theme}: Shift+Tab to the pill with the dialog open ${onPill}, Esc there closes it ${pillEsc}`);
    if (!onPill || !pillEsc) fail(`unassigned ${theme}: Esc on the pill with the dialog open (${onPill}, ${pillEsc})`);

    await pill.click();
    await page.waitForTimeout(500);
    await tokyo.press('Enter');
    await page.waitForTimeout(900);
    const after = await pillState(pill);
    const focusBack = PILL.test(await activeName(page));
    const said = await say(page);
    console.log(`  unassigned ${theme}: after Tokyo "${after.text}", focus on pill ${focusBack}, said "${said}"`);
    if (after.text !== 'Rs 0, all assigned') fail(`unassigned ${theme}: after assigning the pill reads "${after.text}"`);
    if (after.shadow.includes(accent)) fail(`unassigned ${theme}: the ring stays at Rs 0`);
    if (!focusBack) fail(`unassigned ${theme}: focus did not return to the pill`);
    if (said !== 'Rs 30,821 a month assigned to Tokyo.') fail(`unassigned ${theme}: announcement "${said}"`);
    if ((await page.locator('[role="dialog"]').count()) !== 0) fail(`unassigned ${theme}: the dialog stayed open`);
    await context.close();
  }

  // Below md the hero copy is the one shown; exactly one pill in the accessibility tree at every width.
  for (const width of [320, 375, 768, 1024, 1440]) {
    const { context, page } = await routingPage(browser, theme, { width, height: 900 });
    const label = `${theme} ${width}px`;
    const count = await page.getByRole('button', { name: PILL }).count();
    const where = await page.evaluate(() =>
      [...document.querySelectorAll('[data-unassigned]')].map((el) => `${el.dataset.unassigned}:${getComputedStyle(el.parentElement.parentElement).display}`).join(' '),
    );
    console.log(`  unassigned ${label}: ${count} in the tree (${where})`);
    if (count !== 1) fail(`unassigned ${label}: ${count} pills in the accessibility tree`);
    if (width < 768 && !/hero:block/.test(where)) fail(`unassigned ${label}: hero copy hidden (${where})`);
    if (width < 768 && !/header:none/.test(where)) fail(`unassigned ${label}: header copy not display: none (${where})`);
    if (width >= 768 && !(/header:block/.test(where) && /hero:none/.test(where))) fail(`unassigned ${label}: wrong copy shown (${where})`);
    await checkReflow(page, `${label} unassigned`);
    const header = await page.locator('header').evaluate((el) => [el.scrollWidth, el.clientWidth]);
    if (header[0] > header[1]) fail(`unassigned ${label}: header content overflows (${header.join(' > ')})`);
    if (width === 768 || width === 1024) {
      // The 340 px dialog opens inside the viewport.
      await page.getByRole('button', { name: PILL }).click();
      await page.waitForTimeout(900);
      const box = await page.getByRole('dialog', { name: 'Give it a job' }).boundingBox();
      const inside = box && box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= 900;
      console.log(`  unassigned ${label}: dialog ${box ? `${Math.round(box.x)}..${Math.round(box.x + box.width)} x ${Math.round(box.y)}..${Math.round(box.y + box.height)}` : 'missing'}`);
      if (!inside) fail(`unassigned ${label}: the dialog runs outside the viewport (${JSON.stringify(box)})`);
      await checkReflow(page, `${label} dialog open`);
      const header = await page.locator('header').evaluate((el) => [el.scrollWidth, el.clientWidth]);
      if (header[0] > header[1]) fail(`unassigned ${label}: header overflows with the dialog open (${header.join(' > ')})`);
      await page.screenshot({ path: path.join(outDir, `t11-dialog-${width}-${theme}.png`) });
    }
    if (width === 375) {
      const pill = page.getByRole('button', { name: PILL });
      await pill.scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(outDir, `t11-pill-375-${theme}.png`) });
      await pill.click();
      await page.waitForTimeout(600);
      await checkReflow(page, `${label} dialog open`);
      await page.screenshot({ path: path.join(outDir, `t11-dialog-375-${theme}.png`) });
      await runAxe(page, `${theme} 375 Give it a job`);
    }
    await context.close();
  }

  // Pause live figures and reduced motion stop the pulse; the static ring stays.
  {
    const { context, page } = await routingPage(browser, theme, { width: 1440, height: 900 });
    const pill = page.getByRole('button', { name: PILL });
    const accent = await accentRgb(page);
    await page.getByRole('button', { name: 'Pause live figures' }).click();
    await page.waitForTimeout(300);
    const paused = await pillState(pill);
    await context.close();
    const rm = await routingPage(browser, theme, { width: 1440, height: 900 }, { reducedMotion: 'reduce' });
    const reduced = await pillState(rm.page.getByRole('button', { name: PILL }));
    await rm.context.close();
    console.log(`  unassigned ${theme}: paused pulse ${paused.pulse}/${paused.pulseDisplay}, reduced ${reduced.pulse}/${reduced.pulseDisplay}`);
    if (paused.pulse !== 'none' || paused.pulseDisplay !== 'none') fail(`unassigned ${theme}: pulse runs while paused`);
    if (reduced.pulse !== 'none' || reduced.pulseDisplay !== 'none') fail(`unassigned ${theme}: pulse runs under reduced motion`);
    if (!paused.shadow.includes(accent) || !reduced.shadow.includes(accent)) fail(`unassigned ${theme}: static ring missing when the pulse stops`);
  }
}

async function tradeoffPass(browser, theme) {
  for (const width of [1440, 375]) {
    const { context, page } = await routingPage(browser, theme, { width, height: 900 });
    const label = `${theme} ${width}px`;
    await page.getByRole('button', { name: 'More options for Leica Q3 Camera' }).click();
    await page.waitForTimeout(300);
    await page.getByRole('menuitem', { name: 'Adjust allocation' }).click();
    await page.waitForTimeout(1300);
    const dialog = page.getByRole('dialog');
    const slider = dialog.getByRole('slider', { name: 'Leica Q3 Camera' });
    await slider.focus();
    // Holding ArrowRight from Rs 3,000 under the limit: auto-repeat stops at the limit, no tradeoff, focus stays.
    await page.keyboard.press('End');
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(200);
    for (let i = 0; i < 8; i++) await page.keyboard.down('ArrowRight');
    await page.keyboard.up('ArrowRight');
    await page.waitForTimeout(400);
    const held = Number(await slider.getAttribute('aria-valuenow'));
    const heldGroup = await dialog.getByRole('group', { name: 'Rebalance tradeoff' }).count();
    const heldFocus = await slider.evaluate((el) => el === document.activeElement);
    console.log(`  tradeoff ${label}: held ArrowRight ${held}, group ${heldGroup}, focus on slider ${heldFocus}`);
    if (held !== 7000000 || heldGroup !== 0 || !heldFocus) fail(`tradeoff ${label}: holding ArrowRight to the limit (${held}, group ${heldGroup}, focus ${heldFocus})`);
    const atMax = Number(await slider.getAttribute('aria-valuenow'));
    const leicaLink = () => dialog.getByRole('button', { name: 'Pull from another goal into Leica Q3' });
    const link = await leicaLink().count();
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(600);
    const group = dialog.getByRole('group', { name: 'Rebalance tradeoff' });
    const text = norm((await group.count()) ? await group.locator('p').first().textContent() : '');
    const focused = await activeName(page);
    console.log(`  tradeoff ${label}: End ${atMax}, link ${link}, "${text}", focus "${focused.slice(0, 40)}"`);
    if (atMax !== 7000000) fail(`tradeoff ${label}: End gave ${atMax}, expected 7000000`);
    if (link !== 1) fail(`tradeoff ${label}: "Pull from another goal" missing under Leica at its limit`);
    if (text !== 'Pull Rs 25,000 from Reserve (+261 days) to hit Leica Q3 19 days sooner.') fail(`tradeoff ${label}: group reads "${text}"`);
    if (!/^Pull Rs 25,000/.test(focused)) fail(`tradeoff ${label}: focus on "${focused}", expected "Pull Rs 25,000"`);
    const row = dialog.locator('li[data-goal="leica"]');
    await row.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(outDir, `t11-tradeoff-${width}-${theme}.png`) });
    await runAxe(page, `${label} drawer with the tradeoff`);

    // The donor select changes the plan: OP-1 is capped and paused.
    if (width === 1440) {
      await group.getByLabel('Pull from').selectOption('op1');
      await page.waitForTimeout(300);
      const op1 = norm(await group.locator('p').first().textContent());
      if (!/^Pull Rs 18,000 from OP-1 \(pauses OP-1\) to hit Leica Q3 \d+ days sooner\.$/.test(op1)) fail(`tradeoff ${label}: OP-1 plan "${op1}"`);
      await group.getByLabel('Pull from').selectOption('reserve');
      await group.getByRole('button', { name: /^Pull Rs 25,000/ }).focus();
    }

    await page.keyboard.press('Enter');
    await page.waitForTimeout(700);
    const said = norm(await page.locator('[role="status"]').first().textContent());
    const card = norm(await page.locator('#targets article[aria-labelledby="goal-leica-title"]').textContent());
    const rowEta = norm(await row.textContent());
    const back = await slider.evaluate((el) => el === document.activeElement);
    const reserve = Number(await dialog.getByRole('slider', { name: 'Emergency Liquidity Reserve' }).getAttribute('aria-valuenow'));
    console.log(`  tradeoff ${label}: said "${said}", card 1 Feb 2027 ${card.includes('1 Feb 2027')}, reserve ${reserve}, focus on slider ${back}`);
    if (said !== 'Moved Rs 25,000 a month from Reserve to Leica Q3. Leica Q3 now 1 Feb 2027.') fail(`tradeoff ${label}: announcement "${said}"`);
    if (!card.includes('1 Feb 2027') || !rowEta.includes('1 Feb 2027')) fail(`tradeoff ${label}: the Leica ETA does not read 1 Feb 2027`);
    if (reserve !== 3500000) fail(`tradeoff ${label}: Reserve at ${reserve}, expected 3500000`);
    if (!back) fail(`tradeoff ${label}: focus did not return to the Leica slider after confirming`);
    if ((await page.getByRole('button', { name: 'Undo', exact: true }).count()) !== 0) fail(`tradeoff ${label}: a toast with Undo appeared`);

    // A second opening: the link button, then Esc returns focus to the slider and the drawer stays open.
    await leicaLink().click();
    await page.waitForTimeout(500);
    const reopened = (await group.count()) === 1 && /^Pull Rs/.test(await activeName(page));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    const escBack = await slider.evaluate((el) => el === document.activeElement);
    const stillOpen = (await dialog.count()) === 1 && (await group.count()) === 0;
    console.log(`  tradeoff ${label}: reopened ${reopened}, Esc to slider ${escBack}, drawer open ${stillOpen}`);
    if (!reopened || !escBack || !stillOpen) fail(`tradeoff ${label}: second opening and Esc (${reopened}, ${escBack}, ${stillOpen})`);
    // "Not now" also returns focus.
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(400);
    await group.getByRole('button', { name: 'Not now' }).click();
    await page.waitForTimeout(400);
    if (!(await slider.evaluate((el) => el === document.activeElement))) fail(`tradeoff ${label}: "Not now" did not return focus to the slider`);
    await checkReflow(page, `${label} drawer tradeoff`);
    await context.close();
  }

  // Drag past the limit opens it too.
  {
    const { context, page } = await routingPage(browser, theme, { width: 1440, height: 900 });
    await page.getByRole('button', { name: 'More options for Leica Q3 Camera' }).click();
    await page.waitForTimeout(300);
    await page.getByRole('menuitem', { name: 'Adjust allocation' }).click();
    await page.waitForTimeout(1300);
    const dialog = page.getByRole('dialog');
    const slider = dialog.getByRole('slider', { name: 'Leica Q3 Camera' });
    const track = dialog.locator('li[data-goal="leica"] [data-track]');
    const box = await track.boundingBox();
    const thumb = await slider.boundingBox();
    await page.mouse.move(thumb.x + thumb.width / 2, thumb.y + thumb.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 4, thumb.y + thumb.height / 2, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(600);
    const opened = await dialog.getByRole('group', { name: 'Rebalance tradeoff' }).count();
    console.log(`  tradeoff ${theme}: drag past the limit opens the group ${opened === 1}`);
    if (opened !== 1) fail(`tradeoff ${theme}: a drag past the limit did not open the tradeoff`);
    await context.close();
  }
}

async function pacingPass(browser, theme) {
  // Seed day: over pace.
  for (const width of [1440, 375]) {
    const { context, page } = await routingPage(browser, theme, { width, height: 900 });
    const card = page.locator('h3', { hasText: 'Monthly pacing' }).locator('xpath=ancestor::div[contains(@class,"spotlight")][1]');
    await card.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1500);
    const status = norm(await card.locator('[data-pace]').textContent());
    const svg = await card.getByRole('img').getAttribute('aria-label');
    const risen = await card.evaluate((el) => getComputedStyle(el.closest('[data-rise]')).opacity);
    console.log(`  pacing ${theme} ${width}px: "${status}", "${svg}", wrapper opacity ${risen}`);
    if (status !== 'Rs 30,805 over pace') fail(`pacing ${theme}: status "${status}"`);
    if (norm(svg ?? '') !== 'Rs 61,450 spent of Rs 95,000 by day 10 of 31. Rs 30,805 over pace.') fail(`pacing ${theme}: chart label "${svg}"`);
    if (risen !== '1') fail(`pacing ${theme}: the card's wrapper is at opacity ${risen}`);
    await card.screenshot({ path: path.join(outDir, `t11-pacing-${width}-${theme}.png`) });
    await checkReflow(page, `${theme} ${width}px pacing`);
    if (width === 1440) await runAxe(page, `${theme} 1440 pacing`);
    await context.close();
  }

  // A fresh seed on 1 Dec: a rollover above Rs 0; the switch puts a dashed segment on the Leica bar.
  {
    const { context, page } = await routingPage(browser, theme, { width: 1440, height: 900 }, { time: new Date(2026, 11, 1, 12) });
    const card = page.locator('h3', { hasText: 'Monthly pacing' }).locator('xpath=ancestor::div[contains(@class,"spotlight")][1]');
    await card.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1200);
    const status = norm(await card.locator('[data-pace]').textContent());
    const sw = card.getByRole('switch', { name: 'Auto-sweep unspent buffer' });
    const before = await page.locator('#targets [data-rollover]').count();
    await sw.click();
    await page.waitForTimeout(500);
    const checked = await sw.getAttribute('aria-checked');
    const note = norm(await card.locator('[data-sweep-note]').textContent());
    const amount = Number((note.match(/Rs ([\d,]+)/)?.[1] ?? '0').replace(/,/g, ''));
    const bar = page.locator('#targets article[aria-labelledby="goal-leica-title"] [data-rollover]');
    await bar.scrollIntoViewIfNeeded();
    await page.waitForTimeout(800);
    const seg = (await bar.count())
      ? await bar.evaluate((el) => ({ w: el.getBoundingClientRect().width, style: getComputedStyle(el).borderTopStyle }))
      : null;
    const sr = await page.locator('#targets article[aria-labelledby="goal-leica-title"] .sr-only').filter({ hasText: /^Projected rollover boost Rs/ }).count();
    console.log(`  pacing ${theme} 1 Dec: "${status}", switch ${checked}, "${note}", segment ${JSON.stringify(seg)}, sr ${sr}`);
    if (!/under pace$/.test(status)) fail(`pacing ${theme} 1 Dec: status "${status}"`);
    if (before !== 0) fail(`pacing ${theme} 1 Dec: a rollover segment shows before the switch is on`);
    if (checked !== 'true') fail(`pacing ${theme} 1 Dec: switch aria-checked ${checked}`);
    if (!(amount > 0) || !/^Projected rollover boost Rs [\d,]+ to Leica Q3$/.test(note)) fail(`pacing ${theme} 1 Dec: note "${note}"`);
    if (!seg || seg.w < 6 || seg.style !== 'dashed') fail(`pacing ${theme} 1 Dec: rollover segment ${JSON.stringify(seg)}`);
    if (sr !== 1) fail(`pacing ${theme} 1 Dec: no hidden "Projected rollover boost" text`);
    await page.locator('#targets article[aria-labelledby="goal-leica-title"]').screenshot({ path: path.join(outDir, `t11-rollover-card-${theme}.png`) });
    await card.scrollIntoViewIfNeeded();
    await card.screenshot({ path: path.join(outDir, `t11-pacing-1dec-${theme}.png`) });
    await page.reload({ waitUntil: 'load' });
    await page.waitForTimeout(SETTLE_MS);
    const kept = await page.getByRole('switch', { name: 'Auto-sweep unspent buffer' }).getAttribute('aria-checked');
    if (kept !== 'true') fail(`pacing ${theme} 1 Dec: auto-sweep did not persist (${kept})`);
    await context.close();
  }
}

// Task 12: savings micro-rules in the leak analyzer. Time is pinned to 10 Dec 2026 (routingPage), so "Rs 550 waiting" matches.
async function rulesPass(browser, theme) {
  const counter = (page) => page.locator('[data-rules-counter] span.sr-only').first();
  const counterText = async (page) => norm((await counter(page).textContent()) ?? '');
  const skipBtns = (page) => page.locator('#cashflow ul').first().getByRole('button', { name: /^\+ Rs/ });
  for (const width of [1440, 375]) {
    const { context, page } = await routingPage(browser, theme, { width, height: 900 });
    const label = `${theme} ${width}px`;
    const card = page.locator('#cashflow h3', { hasText: 'Leak analyzer' }).locator('xpath=ancestor::div[contains(@class,"spotlight")][1]');
    await card.scrollIntoViewIfNeeded();
    await page.waitForTimeout(900);

    // Only the PickMe Food row has a skip button.
    const buttons = await skipBtns(page).count();
    const pickme = await page.locator('#cashflow ul').first().locator('li', { hasText: 'PickMe Food' }).getByRole('button', { name: /^\+ Rs 1,500/ }).count();
    console.log(`  rules ${label}: skip buttons ${buttons}, on PickMe Food ${pickme}`);
    if (buttons !== 1 || pickme !== 1) fail(`rules ${label}: expected one "+ Rs 1,500" on PickMe Food (total ${buttons}, PickMe ${pickme})`);
    await card.screenshot({ path: path.join(outDir, `t12-leak-${width}-${theme}.png`) });
    await runAxe(page, `${label} leak analyzer with rules`);

    // Skip: counter rolls to Rs 1,986,500, a toast with Undo, an announcement naming Leica Q3.
    const before = await counterText(page);
    await skipBtns(page).first().click();
    const said = norm(await page.locator('[role="status"]').first().textContent());
    await page.waitForTimeout(1600);
    const after = await counterText(page);
    const undo = page.getByRole('button', { name: 'Undo' });
    console.log(`  rules ${label}: counter "${before}" -> "${after}", Undo ${await undo.count()}, said "${said}"`);
    if (!/Rs 1,985,000$/.test(before)) fail(`rules ${label}: counter before "${before}"`);
    if (!/Rs 1,986,500$/.test(after)) fail(`rules ${label}: counter after "${after}"`);
    if ((await undo.count()) !== 1) fail(`rules ${label}: no Undo toast after the skip`);
    if (!/Leica Q3/.test(said)) fail(`rules ${label}: announcement "${said}" does not name Leica Q3`);
    await undo.click();
    await page.waitForTimeout(1600);
    const restored = await counterText(page);
    if (!/Rs 1,985,000$/.test(restored)) fail(`rules ${label}: Undo left the counter at "${restored}"`);

    // Round-up: Rs 550 waiting, one trigger, then it is spent.
    const trigger = () => page.getByRole('button', { name: /^Trigger rule now \(\+ Rs 550\)/ });
    if ((await page.getByText(/Rs\s550\swaiting/).count()) < 1) fail(`rules ${label}: "Rs 550 waiting" missing`);
    await trigger().click();
    await page.waitForTimeout(1500);
    const gone = (await trigger().count()) === 0;
    const movedSoFar = await page.getByText('Rs 550 moved so far').count();
    console.log(`  rules ${label}: trigger gone ${gone}, "Rs 550 moved so far" ${movedSoFar}`);
    if (!gone) fail(`rules ${label}: the trigger button is still there after sweeping`);
    if (movedSoFar !== 1) fail(`rules ${label}: "Rs 550 moved so far" shows ${movedSoFar} time(s)`);
    const rf = await page.evaluate(() => document.activeElement?.getAttribute('role'));
    if (rf !== 'switch') fail(`rules ${label}: focus after the sweep is on "${rf}", expected the rule's switch`);

    // The form: empty submit names its errors and focuses the first.
    await page.getByRole('button', { name: 'Add a rule' }).click();
    await page.waitForTimeout(500);
    const form = page.getByRole('form', { name: 'Add a savings rule' });
    const kindFocus = await page.evaluate(() => document.activeElement?.getAttribute('type'));
    if (kindFocus !== 'radio') fail(`rules ${label}: opening the form did not focus the rule type`);
    await form.getByLabel('Amount moved each time').fill('');
    await form.getByLabel('Label').fill('');
    await form.getByRole('button', { name: 'Add rule' }).click();
    await page.waitForTimeout(300);
    const errs = await form.locator('p[id$="-error"]').allTextContents();
    const focusId = await page.evaluate(() => document.activeElement?.id ?? '');
    const merchantId = await form.getByLabel('Applies to').getAttribute('id');
    console.log(`  rules ${label}: empty submit errors ${JSON.stringify(errs)}, focus on the first ${focusId === merchantId}`);
    if (errs.length < 3) fail(`rules ${label}: empty submit shows ${errs.length} error(s)`);
    if (focusId !== merchantId) fail(`rules ${label}: focus after an empty submit is on "${focusId}", expected the merchant select`);
    if ((await form.getByLabel('Applies to').getAttribute('aria-invalid')) !== 'true') fail(`rules ${label}: merchant select is not aria-invalid`);
    await form.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(outDir, `t12-form-errors-${width}-${theme}.png`) });
    await runAxe(page, `${label} rule form open with errors`);

    // A valid skip rule on Cocktail bar for Rs 2,000.
    await form.getByLabel('Applies to').selectOption('Cocktail bar');
    await form.getByLabel('Amount moved each time').fill('2,000');
    await form.getByLabel('Label').fill('Skip a bar tab');
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(outDir, `t12-form-filled-${width}-${theme}.png`) });
    await form.getByRole('button', { name: 'Add rule' }).click();
    await page.waitForTimeout(700);
    const bar = () => page.locator('#cashflow ul').first().locator('li', { hasText: 'Cocktail bar' }).getByRole('button', { name: /^\+ Rs 2,000/ });
    if ((await bar().count()) !== 1) fail(`rules ${label}: the Cocktail bar row did not gain "+ Rs 2,000"`);
    const addFocus = await activeName(page);
    if (addFocus !== 'Add a rule') fail(`rules ${label}: focus after adding is on "${addFocus}"`);
    await page.reload({ waitUntil: 'load' });
    await page.waitForTimeout(SETTLE_MS);
    // Walk the page so the scroll reveals above the analyzer finish before axe reads them.
    await page.evaluate(async () => {
      for (let y = 0; y < document.documentElement.scrollHeight; y += 400) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 60));
      }
    });
    await page.waitForTimeout(1800);
    if ((await bar().count()) !== 1) fail(`rules ${label}: the Cocktail bar rule did not persist across reload`);
    console.log(`  rules ${label}: Cocktail bar "+ Rs 2,000" added and persisted`);

    await page.getByRole('button', { name: 'Add a rule' }).click();
    await page.waitForTimeout(500);
    await page.locator('#cashflow').getByRole('form', { name: 'Add a savings rule' }).scrollIntoViewIfNeeded();
    await runAxe(page, `${label} rule form open`);
    await checkReflow(page, `${label} rule form open`);
    await page.getByRole('heading', { name: 'Savings rules' }).scrollIntoViewIfNeeded();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(outDir, `t12-rules-${width}-${theme}.png`) });
    await context.close();
  }

  // Round-up form variant at 320 px: no overflow.
  {
    const { context, page } = await routingPage(browser, theme, { width: 320, height: 640 });
    await page.getByRole('button', { name: 'Add a rule' }).scrollIntoViewIfNeeded();
    await page.getByRole('button', { name: 'Add a rule' }).click();
    await page.waitForTimeout(500);
    await page.getByRole('form', { name: 'Add a savings rule' }).getByText('Round up', { exact: true }).click();
    await page.waitForTimeout(300);
    await checkReflow(page, `${theme} 320px rules form (round up)`);
    await page.locator('#cashflow ul').first().scrollIntoViewIfNeeded();
    await checkReflow(page, `${theme} 320px rules panel`);
    await context.close();
  }

  // Reduced motion: no chip overlay element on a trigger, and the counter still updates.
  {
    const { context, page } = await routingPage(browser, theme, { width: 1440, height: 900 }, { reducedMotion: 'reduce' });
    await page.locator('#cashflow ul').first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    let seen = 0;
    await skipBtns(page).first().click();
    for (let i = 0; i < 12; i++) {
      seen += await page.locator('[data-chip-flight]').count();
      await page.waitForTimeout(80);
    }
    const after = await counterText(page);
    console.log(`  rules ${theme} reduced motion: chip overlays seen ${seen}, counter "${after}"`);
    if (seen !== 0) fail(`rules ${theme} reduced motion: a chip overlay appeared`);
    if (!/Rs 1,986,500$/.test(after)) fail(`rules ${theme} reduced motion: counter "${after}"`);
    await context.close();
  }

  // With motion, the overlay exists in flight, is aria-hidden, and is gone after landing.
  {
    const { context, page } = await routingPage(browser, theme, { width: 1440, height: 900 });
    await page.locator('#cashflow ul').first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    // The overlay lives in document.body, so a transform on a [data-rise] ancestor cannot offset it:
    // the chip's first rect sits near the pressed button and its last near the counter.
    const btn = skipBtns(page).first();
    await btn.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await page.evaluate(() => {
      window.__chip = { first: null, last: null };
      const read = () => {
        const el = document.querySelector('[data-chip-flight] span');
        if (!el) return;
        const r = el.getBoundingClientRect();
        const c = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        window.__chip.first ??= c;
        window.__chip.last = c;
      };
      // The observer reads the chip the moment it mounts, before its first animation frame.
      new MutationObserver(read).observe(document.body, { childList: true, subtree: true });
      const tick = () => {
        read();
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const from = await btn.boundingBox();
    const to = await page.locator('[data-rules-counter]').boundingBox();
    await btn.click();
    await page.waitForTimeout(120);
    const flying = await page.locator('[data-chip-flight][aria-hidden="true"]').count();
    await page.waitForTimeout(1800);
    const left = await page.locator('[data-chip-flight]').count();
    console.log(`  rules ${theme}: chip overlay in flight ${flying}, after landing ${left}`);
    const chip = await page.evaluate(() => window.__chip);
    const near = (c, b) => c && Math.abs(c.x - (b.x + b.width / 2)) <= 24 && Math.abs(c.y - (b.y + b.height / 2)) <= 24;
    console.log(`  rules ${theme}: chip first ${JSON.stringify(chip.first)} last ${JSON.stringify(chip.last)}`);
    if (!near(chip.first, from)) fail(`rules ${theme}: the chip starts away from the pressed button`);
    if (!near(chip.last, to)) fail(`rules ${theme}: the chip lands away from the counter`);
    if (flying !== 1) fail(`rules ${theme}: no aria-hidden chip overlay during the flight`);
    if (left !== 0) fail(`rules ${theme}: the chip overlay stayed after landing`);
    await context.close();
  }
}

/**
 * P10: after load, using the app reaches the emulators and no other host. Records every request but
 * data: and blob: URLs. A quick-fund writes to Firestore, so emulator requests are expected.
 */
async function networkSilencePass(browser, theme) {
  const { context, page } = await loadPage(browser, theme, { width: 1440, height: 900 });
  const urls = [];
  page.on('request', (req) => {
    const u = req.url();
    if (!u.startsWith('data:') && !u.startsWith('blob:')) urls.push(u);
  });
  await page.getByRole('button', { name: /^\+\s*Rs\s*[\d,]+ to / }).first().click();
  await page.getByRole('button', { name: 'New goal', exact: true }).click();
  await page.waitForTimeout(900);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(1500);
  const byHost = new Map();
  for (const u of urls) byHost.set(new URL(u).host, (byHost.get(new URL(u).host) ?? 0) + 1);
  const hosts = [...byHost].map(([host, n]) => `${host} x${n}`).join(', ') || 'none';
  console.log(`  network ${theme}: ${urls.length} request(s) after load (${hosts})`);
  const elsewhere = urls.filter((u) => !EMULATOR_HOSTS.includes(new URL(u).host));
  if (elsewhere.length) fail(`${theme}: ${elsewhere.length} request(s) after load to a host other than the emulators: ${elsewhere.join(', ')}`);
  await context.close();
}

// 500 ms still plus GSAP's 120 frame sleep check (2 s) is 2.5 s at 60 Hz.
const IDLE_SETTLE_MS = 3000;

/**
 * Init script: counts setInterval fires in __intervalFires and requestAnimationFrame callbacks in
 * __frames. __intervalSources and __frameSources name the built file that set up each one, read from
 * the call stack, with its hash dropped (firebase-auth, index, gsap).
 */
function countCallbacks() {
  const fires = [];
  const sources = [];
  const frameSources = {};
  const sourceOf = () => {
    const file = (new Error().stack ?? '').match(/\/assets\/([\w.-]+)\.js/);
    return file ? file[1].replace(/-[\w-]{8}$/, '') : 'unknown';
  };
  const setInterval = window.setInterval.bind(window);
  window.__intervalFires = fires;
  window.__intervalSources = sources;
  window.setInterval = (fn, ms, ...args) => {
    const source = sourceOf();
    return setInterval(typeof fn === 'function' ? (...a) => (fires.push(ms), sources.push(source), fn(...a)) : fn, ms, ...args);
  };
  const raf = window.requestAnimationFrame.bind(window);
  window.__frames = 0;
  window.__frameSources = frameSources;
  window.requestAnimationFrame = (cb) => {
    const source = sourceOf();
    return raf((t) => (window.__frames++, (frameSources[source] = (frameSources[source] ?? 0) + 1), cb(t)));
  };
}

/** "index 1000 ms x3, firebase-auth 800 ms x4" from parallel lists of sources and delays, or "none". */
function bySource(sources, delays) {
  const counts = new Map();
  sources.forEach((source, i) => {
    const key = delays ? `${source} ${delays[i]} ms` : source;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  return [...counts].map(([key, n]) => `${key} x${n}`).join(', ') || 'none';
}

/**
 * P6: with live figures paused and nothing changing, no interval or frame callback runs. Resumed, only the 1 s tick runs.
 * An init script wraps setInterval and requestAnimationFrame before any app or library code loads, so every one is counted.
 * After the sleep, a wheel, a nav click and a resize each wake the Lenis render.
 */
async function idlePass(browser, theme) {
  const { context, page } = await freshPage(browser, theme, { width: 1440, height: 900 });
  await context.addInitScript(countCallbacks);
  await page.goto(url, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(SETTLE_MS);
  const count = async () => {
    await page.evaluate(() => {
      window.__intervalFires.length = 0;
      window.__intervalSources.length = 0;
      window.__frames = 0;
      for (const key of Object.keys(window.__frameSources)) delete window.__frameSources[key];
    });
    await page.waitForTimeout(3000);
    return page.evaluate(() => ({
      fires: [...window.__intervalFires],
      sources: [...window.__intervalSources],
      frames: window.__frames,
      frameSources: Object.entries(window.__frameSources).flatMap(([source, n]) => Array(n).fill(source)),
    }));
  };
  const running = await count();
  await page.getByRole('button', { name: 'Pause live figures' }).click();
  await page.waitForTimeout(IDLE_SETTLE_MS);
  const paused = await count();
  console.log(
    `  idle ${theme}: ${running.fires.length} interval fire(s) and ${running.frames} frame(s) in 3 s running, ` +
      `${paused.fires.length} and ${paused.frames} paused (${paused.fires.join(', ')})`,
  );
  console.log(`  idle ${theme}: running fires by source: ${bySource(running.sources, running.fires)}; frames: ${bySource(running.frameSources)}`);
  console.log(`  idle ${theme}: paused fires by source: ${bySource(paused.sources, paused.fires)}; frames: ${bySource(paused.frameSources)}`);
  if (running.fires.length < 2 || running.fires.length > 4 || running.fires.some((ms) => ms !== 1000))
    fail(`idle ${theme}: running, expected 2 to 4 fires of the 1 s tick, got ${running.fires.join(', ')}`);
  // Measured against the emulators on 18 Dec 2026: Firestore and Auth add 0 interval fires and 0 frame
  // callbacks to the paused window, so the allowance for Firebase's own timers is 0 and every fire fails.
  if (paused.fires.length) fail(`idle ${theme}: ${paused.fires.length} interval fire(s) in 3 s with live figures paused`);
  if (paused.frames) fail(`idle ${theme}: ${paused.frames} frame callback(s) in 3 s with live figures paused`);

  // Wheel after the sleep: the render wakes and the scroll eases from where the page is, with the parallax following.
  // It cannot show the Lenis clock reset. SmoothScroll.test.tsx covers that.
  const parallax = () => page.evaluate(() => document.querySelector('[data-scroll-speed]')?.style.transform ?? null);
  const before = await parallax();
  await page.mouse.move(720, 450);
  await page.mouse.wheel(0, 800);
  await page.waitForTimeout(100);
  const early = await page.evaluate(() => window.scrollY);
  await page.waitForTimeout(2000);
  const late = await page.evaluate(() => window.scrollY);
  const after = await parallax();
  console.log(`  idle ${theme}: wheel 800 px, scrollY ${Math.round(early)} after 100 ms, ${Math.round(late)} after 2 s`);
  if (!(early > 0 && early < 800)) fail(`idle ${theme}: wheel after sleep, scrollY ${early} after 100 ms, expected above 0 and below 800`);
  if (Math.abs(late - 800) > 1) fail(`idle ${theme}: wheel after sleep, scrollY ${late} after 2 s, expected 800`);
  if (before === after) fail(`idle ${theme}: parallax transform did not change after the wheel (${after})`);

  // The render sleeps again.
  await page.waitForTimeout(IDLE_SETTLE_MS);
  const again = await count();
  if (again.frames) fail(`idle ${theme}: ${again.frames} frame callback(s) in 3 s after the wheel settled`);

  // A nav click on a page that has slept: scrollTo must wake the render first.
  await page.locator('header nav').getByRole('link', { name: 'Vaults' }).click();
  await page.waitForTimeout(2000);
  const top = await page.evaluate(() => document.querySelector('#vaults-title')?.getBoundingClientRect().top);
  console.log(`  idle ${theme}: Vaults title ${top} px from the top after the nav click`);
  // The same window as the anchor checks above. The title's parallax transform puts it a little below 104 px.
  if (top === undefined || top < 80 || top > 160) fail(`idle ${theme}: nav after sleep, Vaults title ${top} px from the top, expected 80 to 160`);

  // A resize on a page that has slept wakes the render. ScrollTrigger's own resize handler keeps GSAP's ticker
  // running for a moment, so frames prove nothing. Only Locomotive's render writes the parallax transform.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(IDLE_SETTLE_MS);
  // The browser rewrites the value as translate3d(0px, 7px, 0px), so the check compares with what it reads back.
  const sentinel = await page.evaluate((value) => {
    const el = [...document.querySelectorAll('[data-scroll-speed]')].find((e) => {
      const r = e.getBoundingClientRect();
      return r.bottom > 0 && r.top < innerHeight;
    });
    el.dataset.sentinel = '1';
    el.style.transform = value;
    return el.style.transform;
  }, 'translate3d(0, 7px, 0)');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForTimeout(400);
  const redrawn = await page.evaluate(() => document.querySelector('[data-sentinel]').style.transform);
  console.log(`  idle ${theme}: sentinel transform "${redrawn}" 400 ms after a resize`);
  if (redrawn === sentinel) fail(`idle ${theme}: the parallax did not redraw after a resize`);
  await context.close();

  // A touch that scrolls nothing leaves Lenis reading 'native'. The render must still sleep.
  const touch = await freshPage(browser, theme, { width: 390, height: 844 }, { hasTouch: true });
  await touch.context.addInitScript(countCallbacks);
  await touch.page.goto(url, { waitUntil: 'load' });
  await touch.page.evaluate(() => document.fonts.ready);
  await touch.page.waitForTimeout(SETTLE_MS);
  await touch.page.getByRole('button', { name: 'Pause live figures' }).click();
  await touch.page.waitForTimeout(IDLE_SETTLE_MS);
  const lenisClass = await touch.page.evaluate(() => {
    const at = (type, y) => {
      const t = new Touch({ identifier: 1, target: document.body, clientX: 200, clientY: y });
      const list = type === 'touchend' ? [] : [t];
      window.dispatchEvent(new TouchEvent(type, { touches: list, targetTouches: list, changedTouches: [t], bubbles: true, cancelable: true }));
    };
    at('touchstart', 400);
    at('touchmove', 500);
    const cls = document.documentElement.className;
    at('touchend', 500);
    return cls;
  });
  console.log(`  idle ${theme}: html class after the touchmove: "${lenisClass}"`);
  if (!lenisClass.includes('lenis-scrolling')) fail(`idle ${theme}: Lenis did not read the synthetic touch (class "${lenisClass}")`);
  await touch.page.waitForTimeout(IDLE_SETTLE_MS);
  await touch.page.evaluate(() => (window.__frames = 0));
  await touch.page.waitForTimeout(3000);
  const touched = await touch.page.evaluate(() => window.__frames);
  console.log(`  idle ${theme}: ${touched} frame(s) in 3 s after a touch that scrolled nothing`);
  if (touched) fail(`idle ${theme}: ${touched} frame callback(s) in 3 s after a touch that scrolled nothing`);
  await touch.context.close();
}

async function backupPass(browser, theme) {
  const { context, page } = await loadPage(browser, theme, { width: 1440, height: 900 });
  const total = () => page.locator('#overview .sr-only').filter({ hasText: /^Rs/ }).first().textContent();
  const saved = await total();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(600);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download backup', exact: true }).click(),
  ]);
  const name = download.suggestedFilename();
  if (!/^fluff-fund-backup-\d{4}-\d{2}-\d{2}\.json$/.test(name)) fail(`backup ${theme}: file name "${name}"`);
  const file = path.join(outDir, `backup-${theme}.json`);
  await download.saveAs(file);

  const picker = page.locator('input[type="file"]');
  await picker.setInputFiles({ name: 'notes.json', mimeType: 'application/json', buffer: Buffer.from('{"goals": 5}') });
  const alert = page.getByRole('alert');
  await alert.waitFor({ timeout: 3000 }).catch(() => {});
  const alertText = (await alert.count()) ? (await alert.textContent())?.trim() : '';
  if (alertText !== 'That file is not a Fluff Fund backup. Nothing changed.') fail(`backup ${theme}: alert read "${alertText}"`);
  await page.screenshot({ path: path.join(outDir, `backup-alert-${theme}.png`) });
  await runAxe(page, `${theme} 1440 backup alert`);

  // Change the data, then restore the file: the total goes back to the saved one.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole('button', { name: /^\+\s*Rs\s*[\d,]+ to / }).first().click();
  await page.waitForTimeout(400);
  const changed = await total();
  await picker.setInputFiles(file);
  const toast = page.locator('.pointer-events-auto').getByText('Backup restored.', { exact: true });
  await toast.waitFor({ timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(1500); // The odometer rolls back.
  const restored = await total();
  const toastShown = (await toast.count()) === 1;
  const alertGone = (await page.getByRole('alert').count()) === 0;
  console.log(`  backup ${theme}: ${name}; alert ok; ${saved} to ${changed} to ${restored}; toast ${toastShown}`);
  if (!toastShown) fail(`backup ${theme}: no "Backup restored." toast`);
  if (changed === saved || restored !== saved) fail(`backup ${theme}: total ${saved} to ${changed} to ${restored}`);
  if (!alertGone) fail(`backup ${theme}: the alert stayed after a valid restore`);
  await context.close();
}

// ---- The shared fund: the sign-in gate, the sharing panel, the member's limits, the offline bar, live sync ----

const MEMBER_EMAIL = 'member@example.com';
const SIGNED_OUT = 'Sign in to see the same fund on every device.';
const NO_ACCESS = 'This Google account has no access to a fund. Ask the owner to invite you.';
const OFFLINE = 'Offline. Changes are paused until you reconnect.';
const INVITED = `${MEMBER_EMAIL} is invited. They sign in with this Google account to join.`;
/** The access sentence for the default switches, then with Vaults on (src/lib/access.ts accessSentence). */
const ACCESS_DEFAULT = `${MEMBER_EMAIL} can add money to goals and change goals. ${MEMBER_EMAIL} cannot change vault seals, change savings rules or restore backups.`;
const ACCESS_VAULTS = `${MEMBER_EMAIL} can add money to goals, change goals and change vault seals. ${MEMBER_EMAIL} cannot change savings rules or restore backups.`;
/** The smallest quick-fund the cards offer (QUICK_FUND_CENTS). */
const QUICK_LEICA = /^\+\s*Rs\s*10,000 to Leica Q3/;

/** The live region's text: the store's announce() (Announcer, the page's first status region). */
const announced = async (page) => norm((await page.locator('[role="status"]').first().textContent()) ?? '');

/** The focused element's accessible name: aria-label, then aria-labelledby, then its label, then its text. Switches read "switch Vaults". */
const stopName = (page) =>
  page.evaluate(() => {
    const e = document.activeElement;
    if (!e || e === document.body) return '(body)';
    const by = e.getAttribute('aria-labelledby');
    const name = e.getAttribute('aria-label') || (by && document.getElementById(by)?.textContent) || e.labels?.[0]?.textContent || e.textContent || '';
    return `${e.getAttribute('role') === 'switch' ? 'switch ' : ''}${name.replace(/\s+/g, ' ').trim()}`;
  });

/** Money figures in the page's text, sr-only copies included: "Rs 480,000" and the like. */
const figuresIn = (page) => page.evaluate(() => document.body.textContent.match(/Rs\s?\d[\d,]*/g) ?? []);

/** Presses `key` (Tab by default) `count` times from the focused element and returns each stop's name. */
async function walk(page, count, key = 'Tab') {
  const stops = [];
  for (let i = 0; i < count; i++) {
    await page.keyboard.press(key);
    stops.push(await stopName(page));
  }
  return stops;
}

/** Opens the panel from the account button. */
async function openFundPanel(page, name = 'Sharing and activity') {
  await page.getByRole('button', { name, exact: true }).click();
  await page.getByRole('dialog').waitFor({ timeout: 3000 });
  await page.waitForTimeout(700);
}

/** The owner invites member@example.com with the default switches through the panel, then closes it. */
async function inviteMember(page) {
  await openFundPanel(page);
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Email of the person to invite').fill(MEMBER_EMAIL);
  await dialog.getByRole('button', { name: 'Invite', exact: true }).click();
  const ok = await dialog
    .getByRole('switch')
    .nth(4)
    .waitFor({ timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  if (!ok) fail(`invite: the switches never showed after inviting ${MEMBER_EMAIL}`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(700);
}

/**
 * The sign-in gate, signed out (`?as=none`): the copy and the button, no figures, the first Tab, axe,
 * and reflow at 320 px.
 */
async function gatePass(browser, theme) {
  const { context, page } = await loadPage(browser, theme, { width: 1440, height: 900 }, { as: 'none' });
  const copy = await page.getByText(SIGNED_OUT, { exact: true }).isVisible();
  const button = await page.getByRole('button', { name: 'Sign in with Google', exact: true }).isVisible();
  const figures = await figuresIn(page);
  console.log(`  gate ${theme}: signed-out copy ${copy}, sign-in button ${button}, ${figures.length} figure(s)`);
  if (!copy) fail(`gate ${theme}: the signed-out copy "${SIGNED_OUT}" is not shown`);
  if (!button) fail(`gate ${theme}: no "Sign in with Google" button`);
  if (figures.length) fail(`gate ${theme}: the signed-out screen shows figures (${figures.join(', ')})`);
  await page.screenshot({ path: path.join(outDir, `gate-1440-${theme}.png`) });
  await runAxe(page, `${theme} 1440 gate signed out`);
  // The gate has one control and no repeated blocks, so it may carry no skip link (WCAG 2.4.1).
  await page.keyboard.press('Tab');
  let first = await stopName(page);
  const skip = first === 'Skip to content';
  if (skip) {
    await page.keyboard.press('Tab');
    first = await stopName(page);
  }
  console.log(`  gate ${theme}: first Tab ${skip ? 'after the skip link ' : '(no skip link) '}focuses "${first}"`);
  if (first !== 'Sign in with Google') fail(`gate ${theme}: the first Tab after the skip link focused "${first}"`);
  await context.close();

  const narrow = await loadPage(browser, theme, { width: 320, height: 640 }, { as: 'none' });
  await narrow.page.screenshot({ path: path.join(outDir, `gate-320-${theme}.png`), fullPage: true });
  await checkReflow(narrow.page, `${theme} 320px gate`);
  await narrow.context.close();
}

/** The dialog's own horizontal overflow, and its scroller's: the panel reflows inside 320 px. */
async function checkPanelReflow(page, label) {
  await checkReflow(page, label);
  const boxes = await page.evaluate(() =>
    [document.querySelector('[role="dialog"]'), document.querySelector('[role="dialog"] [data-lenis-prevent]')].map((el) => ({
      scroll: el?.scrollWidth ?? -1,
      client: el?.clientWidth ?? -1,
    })),
  );
  const ok = boxes.every((b) => b.client > 0 && b.scroll <= b.client);
  console.log(`  reflow ${label} panel: ${boxes.map((b) => `${b.scroll}/${b.client}`).join(', ')} ${ok ? 'ok' : 'OVERFLOW'}`);
  if (!ok) fail(`panel overflow at ${label}`);
}

/**
 * The owner's sharing panel, by keyboard: open it, walk it, invite member@example.com, flip Vaults and
 * read the new sentence, walk again, and Esc back to the account button. Axe on both states; reflow at 320 px.
 */
async function sharingPass(browser, theme) {
  const row = (ok, msg) => {
    console.log(`  sharing ${theme}: ${msg} ${ok ? 'ok' : 'FAIL'}`);
    if (!ok) fail(`sharing ${theme}: ${msg}`);
  };
  const { context, page } = await loadPage(browser, theme, { width: 1440, height: 900 });
  const dialog = page.getByRole('dialog');
  await tabTo(page, /^Sharing and activity$/, 'the account button');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(900);
  const opened = await stopName(page);
  row((await dialog.isVisible()) && opened === 'Close', `Enter on the account button opens the panel with focus on "${opened}"`);
  await page.screenshot({ path: path.join(outDir, `sharing-1440-${theme}-invite.png`) });
  await runAxe(page, `${theme} 1440 sharing panel, invite form`);

  // The walk before an invite: Close, the email field, Invite, Sign out, then back to Close. Shift+Tab wraps the other way.
  const before = await walk(page, 4);
  row(
    before.join('|') === 'Email of the person to invite|Invite|Sign out|Close',
    `Tab walks the invite form and wraps (${before.join(', ')})`,
  );
  const back = await walk(page, 1, 'Shift+Tab');
  row(back[0] === 'Sign out', `Shift+Tab from Close wraps to "${back[0]}"`);

  // Invite by keyboard: Tab from Sign out past Close to the field, type the address and press Enter.
  // Focus moves to the first switch once the invite's snapshot lands.
  const toField = await walk(page, 2);
  if (toField[1] !== 'Email of the person to invite') fail(`sharing ${theme}: Tab from Sign out reached ${toField.join(', ')}`);
  await page.keyboard.type(MEMBER_EMAIL);
  await page.keyboard.press('Enter');
  const switches = dialog.getByRole('switch');
  await switches.nth(4).waitFor({ timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(600);
  const focused = await stopName(page);
  const said = await announced(page);
  const status = norm((await dialog.getByText(/is invited\./).textContent().catch(() => '')) ?? '');
  row(
    (await switches.count()) === 5 && focused === 'switch Deposits' && status === INVITED && said === INVITED,
    `Enter invites; 5 switches, focus on "${focused}", status "${status}", announced "${said}"`,
  );
  const sentence = () => dialog.locator('[data-access-sentence]').textContent().then((t) => norm(t ?? ''));
  const s0 = await sentence();
  row(s0 === ACCESS_DEFAULT, `the default switches read "${s0}"`);
  await page.screenshot({ path: path.join(outDir, `sharing-1440-${theme}-switches.png`) });
  await runAxe(page, `${theme} 1440 sharing panel, switches`);

  // Flip Vaults with Space: the switch, the sentence and the announcement change at once, and stay once the write lands.
  const toVaults = await walk(page, 2);
  const vaults = dialog.getByRole('switch', { name: 'Vaults' });
  const offBefore = await vaults.getAttribute('aria-checked');
  await page.keyboard.press(' ');
  await page.waitForTimeout(400);
  const s1 = await sentence();
  const flipSaid = await announced(page);
  row(
    toVaults.join('|') === 'switch Goals|switch Vaults' && offBefore === 'false' && (await vaults.getAttribute('aria-checked')) === 'true',
    `Space on the Vaults switch turns it on (${toVaults.join(', ')})`,
  );
  row(s1 === ACCESS_VAULTS && flipSaid === ACCESS_VAULTS, `the sentence changes to "${s1}" and is announced`);
  await page.waitForTimeout(1500);
  const landed = await sentence();
  const toasts = await page.locator('.pointer-events-auto').allTextContents();
  row(landed === ACCESS_VAULTS && (await vaults.getAttribute('aria-checked')) === 'true' && toasts.length === 0, `the flip lands: the sentence stays, ${toasts.length} toast(s) ${toasts.join(' ')}`);

  // The walk with a person: Close, five switches, Cancel invite, Sign out, then back to Close.
  await dialog.getByRole('button', { name: 'Close' }).focus();
  const after = await walk(page, 8);
  row(
    after.join('|') ===
      'switch Deposits|switch Goals|switch Vaults|switch Savings rules|switch Backups|Cancel invite|Sign out|Close',
    `Tab walks the switches and wraps (${after.join(', ')})`,
  );
  await page.keyboard.press('Escape');
  await page.waitForTimeout(900);
  const returned = await activeName(page);
  row((await dialog.count()) === 0 && returned === 'Sharing and activity', `Esc closes the panel and returns focus to "${returned}"`);
  await context.close();

  // 320 px: the bottom sheet reflows with the invite form and with the switches.
  const narrow = await loadPage(browser, theme, { width: 320, height: 640 });
  await openFundPanel(narrow.page);
  await narrow.page.screenshot({ path: path.join(outDir, `sharing-320-${theme}-invite.png`) });
  await checkPanelReflow(narrow.page, `${theme} 320px invite form`);
  const sheet = narrow.page.getByRole('dialog');
  await sheet.getByLabel('Email of the person to invite').fill(MEMBER_EMAIL);
  await sheet.getByRole('button', { name: 'Invite', exact: true }).click();
  await sheet.getByRole('switch').nth(4).waitFor({ timeout: 5000 }).catch(() => fail(`sharing ${theme}: no switches at 320 px after the invite`));
  await narrow.page.waitForTimeout(600);
  await narrow.page.screenshot({ path: path.join(outDir, `sharing-320-${theme}-switches.png`) });
  await checkPanelReflow(narrow.page, `${theme} 320px switches`);
  await narrow.context.close();
}

/**
 * The member after the owner's invite (`?as=member`), with the default switches: the Vaults note shows,
 * the seal buttons are aria-disabled, stay focusable and say why on Enter, a quick-fund lands, and
 * Activity holds the owner's invite.
 */
async function memberPass(browser, theme) {
  const row = (ok, msg) => {
    console.log(`  member ${theme}: ${msg} ${ok ? 'ok' : 'FAIL'}`);
    if (!ok) fail(`member ${theme}: ${msg}`);
  };
  const owner = await loadPage(browser, theme, { width: 1440, height: 900 });
  await inviteMember(owner.page);
  await owner.context.close();

  const { context, page } = await loadPage(browser, theme, { width: 1440, height: 900 }, { as: 'member', wipe: false });
  const vaults = page.locator('#vaults');
  const note = await vaults.getByText('The owner has turned off vault changes.', { exact: true }).isVisible();
  const seals = vaults.getByRole('button', { name: /^Seal vault/ });
  const sealCount = await seals.count();
  const blocked = await Promise.all((await seals.all()).map((b) => b.getAttribute('aria-disabled')));
  row(note, 'the Vaults note "The owner has turned off vault changes." shows');
  row(
    sealCount === 3 && blocked.every((v) => v === 'true'),
    `${blocked.filter((v) => v === 'true').length} of ${sealCount} seal buttons are aria-disabled`,
  );
  // A blocked control stays in the tab order, and pressing it announces the reason (design-system README).
  const firstSeal = seals.first();
  await firstSeal.focus();
  const focused = await firstSeal.evaluate((el) => el === document.activeElement);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  const reason = await announced(page);
  const stillOpen = (await vaults.getByRole('button', { name: /^Seal vault/ }).count()) === 3;
  row(
    focused && reason === 'The owner has turned off vault changes.' && stillOpen,
    `Enter on a focused seal announces "${reason}" and seals nothing`,
  );
  await page.screenshot({ path: path.join(outDir, `member-1440-${theme}.png`) });
  await runAxe(page, `${theme} 1440 member`);

  const before = await safeToSpend(page);
  await page.getByRole('button', { name: QUICK_LEICA }).click();
  await page.waitForTimeout(400);
  const after = await safeToSpend(page);
  const said = await announced(page);
  await page.waitForTimeout(1500);
  const landed = await safeToSpend(page);
  const toasts = await page.locator('.pointer-events-auto').allTextContents();
  row(
    before === 'Rs 480,000' && after === 'Rs 470,000' && landed === after && /^Added Rs 10,000 to Leica Q3\. New ETA \d/.test(said),
    `quick-fund ${before} -> ${after}, ${landed} once it lands, announced "${said}"`,
  );
  row(!toasts.some((t) => /^Not /.test(norm(t))), `no refusal toast (${toasts.map(norm).join(' | ') || 'none'})`);

  await openFundPanel(page, 'Activity');
  const dialog = page.getByRole('dialog');
  const title = norm((await dialog.locator('h2').textContent()) ?? '');
  const lines = (await dialog.locator('li').allTextContents()).map(norm);
  const invite = lines.find((l) => l.startsWith(`Owner invited ${MEMBER_EMAIL}.`));
  const own = lines.find((l) => l.startsWith('You added Rs 10,000 to Leica Q3.'));
  row(title === 'Activity' && Boolean(invite) && Boolean(own), `the "${title}" panel lists "${invite}" and "${own}"`);
  await page.screenshot({ path: path.join(outDir, `member-1440-${theme}-activity.png`) });
  await runAxe(page, `${theme} 1440 member activity`);
  await context.close();
}

/** Offline: the bar shows and announces, quick-fund is disabled and moves nothing; online again, the bar goes. */
async function offlinePass(browser, theme) {
  const row = (ok, msg) => {
    console.log(`  offline ${theme}: ${msg} ${ok ? 'ok' : 'FAIL'}`);
    if (!ok) fail(`offline ${theme}: ${msg}`);
  };
  // Chromium logs each request Firestore tries while offline. Those errors are the offline emulation's own.
  let dropped = 0;
  const expected = (text) => {
    const offline = /net::ERR_INTERNET_DISCONNECTED/.test(text);
    if (offline) dropped++;
    return offline;
  };
  const { context, page } = await loadPage(browser, theme, { width: 1440, height: 900 }, { expected });
  const bar = page.locator('p', { hasText: OFFLINE });
  const quick = page.getByRole('button', { name: QUICK_LEICA });
  const before = await safeToSpend(page);
  await context.setOffline(true);
  const shown = await bar.waitFor({ timeout: 3000 }).then(() => true, () => false);
  await page.waitForTimeout(300);
  const said = await announced(page);
  const disabled = await quick.getAttribute('aria-disabled');
  row(shown && said === OFFLINE, `the bar reads "${shown ? OFFLINE : ''}" and the live region "${said}"`);
  // aria-disabled keeps the button focusable; Enter on it moves nothing.
  await quick.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  const after = await safeToSpend(page);
  row(disabled === 'true' && after === before, `quick-fund is aria-disabled (${disabled}) and Enter on it moves nothing (${before} -> ${after})`);
  await page.screenshot({ path: path.join(outDir, `offline-1440-${theme}.png`) });
  await runAxe(page, `${theme} 1440 offline`);

  const started = Date.now();
  await context.setOffline(false);
  const gone = await bar.waitFor({ state: 'detached', timeout: 10000 }).then(() => true, () => false);
  const ms = Date.now() - started;
  row(gone && (await quick.getAttribute('aria-disabled')) === null, `online again, the bar goes after ${ms} ms and quick-fund is enabled`);
  console.log(`  offline ${theme}: ${dropped} request error(s) logged by Chromium while offline (net::ERR_INTERNET_DISCONNECTED)`);
  await context.close();
}

/**
 * Owner and member side by side: the owner's deposit shows on the member's Safe to spend within 2000 ms.
 * The owner then removes the member, and the member's page shows the no-access copy with no figures and
 * no console error (Review Focus 3). The member's page records every request from load to removal (P10).
 */
async function syncPass(browser, theme) {
  const row = (ok, msg) => {
    console.log(`  sync ${theme}: ${msg} ${ok ? 'ok' : 'FAIL'}`);
    if (!ok) fail(`sync ${theme}: ${msg}`);
  };
  const owner = await loadPage(browser, theme, { width: 1440, height: 900 });
  await inviteMember(owner.page);

  const member = await freshPage(browser, theme, { width: 1440, height: 900 }, { as: 'member', wipe: false });
  const hosts = new Map();
  member.page.on('request', (req) => {
    const u = req.url();
    if (u.startsWith('data:') || u.startsWith('blob:')) return;
    const host = new URL(u).host;
    hosts.set(host, (hosts.get(host) ?? 0) + 1);
  });
  await member.page.goto(urlAs('member'), { waitUntil: 'load' });
  await member.page.evaluate(() => document.fonts.ready);
  await member.page.waitForTimeout(SETTLE_MS);

  const before = await safeToSpend(member.page);
  const started = Date.now();
  await owner.page.getByRole('button', { name: QUICK_LEICA }).click();
  const seen = await member.page
    .waitForFunction(
      () => {
        const label = [...document.querySelectorAll('header span')].find((s) => s.textContent.trim() === 'Safe to spend');
        return label?.parentElement.querySelector('.sr-only')?.textContent.replace(/\u00a0/g, ' ').trim() === 'Rs 470,000';
      },
      null,
      { timeout: 2000 },
    )
    .then(() => true, () => false);
  const ms = Date.now() - started;
  const after = await safeToSpend(member.page);
  row(before === 'Rs 480,000' && seen, `the owner's Rs 10,000 deposit shows on the member's Safe to spend in ${ms} ms (${before} -> ${after})`);

  // The owner removes the member: Remove, then Click again to remove.
  await openFundPanel(owner.page);
  const remove = owner.page.getByRole('dialog').getByRole('button', { name: 'Remove Member', exact: true });
  await remove.click();
  await owner.page.getByRole('dialog').getByRole('button', { name: 'Click again to remove', exact: true }).click();
  const removedAt = Date.now();
  const lost = await member.page
    .getByText(NO_ACCESS, { exact: true })
    .waitFor({ timeout: 5000 })
    .then(() => true, () => false);
  const lostMs = Date.now() - removedAt;
  await member.page.waitForTimeout(1000);
  const figures = await figuresIn(member.page);
  row(lost, `the member's page shows the no-access copy ${lostMs} ms after the removal`);
  row(figures.length === 0, `the no-access screen shows ${figures.length} figure(s)${figures.length ? ` (${figures.slice(0, 5).join(', ')})` : ''}`);
  row(member.errors.length === 0, `the member's page logged ${member.errors.length} console error(s)`);
  await member.page.screenshot({ path: path.join(outDir, `sync-1440-${theme}-no-access.png`) });
  await runAxe(member.page, `${theme} 1440 no access`);

  const list = [...hosts].map(([host, n]) => `${host} x${n}`).join(', ');
  console.log(`  sync ${theme}: member requests from load to removal: ${list}`);
  const allowed = [new URL(url).host, ...EMULATOR_HOSTS];
  const elsewhere = [...hosts.keys()].filter((h) => !allowed.includes(h));
  if (elsewhere.length) fail(`sync ${theme}: the member's page reached ${elsewhere.join(', ')}`);
  await member.context.close();
  await owner.context.close();
}

/** The five shared fund groups, in one theme. */
async function sharedFundPasses(browser, theme) {
  await gatePass(browser, theme);
  await sharingPass(browser, theme);
  await memberPass(browser, theme);
  await offlinePass(browser, theme);
  await syncPass(browser, theme);
}

// SHOOT_QUICK=1 runs the CI group: axe and the first Tab at 1440, axe at 390, reflow at 320, the keyboard
// walkthrough, network silence, backup and restore, the idle interval count, the sign-in gate and live sync
// between the owner and the member, in both themes.
const QUICK = process.env.SHOOT_QUICK === '1';
// SHOOT_SHARED=1 runs only the shared fund groups: gate, sharing panel, member, offline and sync.
const SHARED_ONLY = process.env.SHOOT_SHARED === '1';
// SHOOT_FINAL=1 runs only the Task 9 groups, for quick iteration.
const FINAL_ONLY = process.env.SHOOT_FINAL === '1';
// SHOOT_T11=1 runs only the Task 11 groups.
const T11_ONLY = process.env.SHOOT_T11 === '1';
// SHOOT_T12=1 runs only the Task 12 group.
const T12_ONLY = process.env.SHOOT_T12 === '1';
const browser = await chromium.launch();
try {
  for (const theme of ['dark', 'light']) {
    console.log(`theme ${theme}`);

    if (QUICK) {
      const desk = await openPage(browser, theme, { width: 1440, height: 900 });
      await runAxe(desk.page, `${theme} 1440`);
      await desk.page.evaluate(() => window.scrollTo(0, 0));
      await desk.page.keyboard.press('Tab');
      const first = await desk.page.evaluate(() => document.activeElement?.textContent?.trim() ?? '');
      console.log(`  first Tab focuses: "${first}"`);
      if (first !== 'Skip to content') fail(`first Tab focused "${first}"`);
      await desk.context.close();
      const mobile = await openPage(browser, theme, { width: 390, height: 844 });
      await runAxe(mobile.page, `${theme} 390`);
      await mobile.context.close();
      const narrow = await openPage(browser, theme, { width: 320, height: 640 });
      await checkReflow(narrow.page, `${theme} 320px`);
      await narrow.context.close();
      await keyboardPass(browser, theme);
      await networkSilencePass(browser, theme);
      await backupPass(browser, theme);
      await idlePass(browser, theme);
      await gatePass(browser, theme);
      await syncPass(browser, theme);
      continue;
    }

    if (SHARED_ONLY) {
      await sharedFundPasses(browser, theme);
      continue;
    }

    if (!FINAL_ONLY && !T11_ONLY && !T12_ONLY) {
      const desk = await openPage(browser, theme, { width: 1440, height: 900 });
      await desk.page.screenshot({ path: path.join(outDir, `desktop-1440-${theme}.png`), fullPage: true });
      await runAxe(desk.page, `${theme} 1440`);
      await checkGridDesktop(desk.page, `${theme} 1440`);
      await desk.page.evaluate(() => window.scrollTo(0, 0));
      await desk.page.keyboard.press('Tab');
      const first = await desk.page.evaluate(() => document.activeElement?.textContent?.trim() ?? '');
      console.log(`  first Tab focuses: "${first}"`);
      if (first !== 'Skip to content') fail(`first Tab focused "${first}"`);
      await quickFundRoundTrip(desk.page, theme);
      await menuPass(desk.page, theme);
      await drawerPass(desk.page, theme);
      await desk.context.close();

      await cashflowPass(browser, theme);
      await vaultPass(browser, theme);

      const mobile = await openPage(browser, theme, { width: 390, height: 844 });
      await mobile.page.screenshot({ path: path.join(outDir, `mobile-390-${theme}.png`), fullPage: true });
      await runAxe(mobile.page, `${theme} 390`);
      await checkReflow(mobile.page, `${theme} 390px`);
      await checkGridMobile(mobile.page, `${theme} 390`);
      await drawerMobile(mobile.page, theme);
      await mobile.context.close();

      const touchscreen = await openPage(browser, theme, { width: 390, height: 844 }, { hasTouch: true });
      await touchPass(touchscreen.page, touchscreen.context, theme);
      await touchscreen.context.close();

      const narrow = await openPage(browser, theme, { width: 320, height: 640 });
      await narrow.page.screenshot({ path: path.join(outDir, `mobile-320-${theme}.png`), fullPage: true });
      await checkReflow(narrow.page, `${theme} 320px`);
      await narrow.context.close();

      await reducedMotionPass(browser, theme);
      await introPass(browser, theme);
      await drawerWheelPass(browser, theme);
      await focusPass(browser, theme, { width: 1440, height: 900 });
      await focusPass(browser, theme, { width: 390, height: 844 });
      await anchorPass(browser, theme);
      await shrinkPass(browser, theme);

    }

    if (!T11_ONLY && !T12_ONLY) {
      await responsivePass(browser, theme);
      await effectsPass(browser, theme);
      await keyboardPass(browser, theme);
      await routingPass(browser, theme);
    }
    if (!T12_ONLY) {
      await unassignedPass(browser, theme);
      await tradeoffPass(browser, theme);
      await pacingPass(browser, theme);
    }
    await rulesPass(browser, theme);
    if (!T11_ONLY && !T12_ONLY) {
      await sharedFundPasses(browser, theme);
      await idlePass(browser, theme);
    }
  }
  console.log('contrast table against src/index.css');
  if (checkContrast()) fail('contrast: a pair is under its required ratio');
} finally {
  await browser.close();
}

console.log(`axe runs: ${axeRuns}`);
console.log(failures ? `${failures} failure(s)` : 'all checks passed');
process.exit(failures ? 1 : 0);
