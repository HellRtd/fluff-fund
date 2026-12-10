// Usage: node scripts/shoot.mjs <outDir> [url=http://localhost:4173]
// Screenshots both themes, runs axe (WCAG 2.2 AA tags), checks reflow at 320 and 390 px,
// checks that the first Tab focuses the skip link, checks the goal grid layout (1440 and 390 px),
// runs a quick-fund and Undo round trip against the header's Safe to spend, drives the allocator drawer
// (focus trap, Esc, new goal, End key, wheel isolation, tap-to-set, Undo changes; bottom sheet over the nav pill at 390 px;
// touch swipes that scroll the sheet without moving a slider; grabbing a thumb keeps its value),
// checks motion safety (reduced motion shows everything in its final state; the intro curtain shows,
// lifts and skips on a key or press; the drawer keeps the wheel; Tab focus is never under the header
// or nav pill; nav anchors land the section title below the header), and exits 1 on any error or violation.
// Every check group gets a fresh browser context. Groups not about the intro set its session flag.
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);

function loadPlaywright() {
  try {
    return require('playwright');
  } catch {
    const globalRoot = execSync('npm root -g').toString().trim();
    return require(path.join(globalRoot, 'playwright'));
  }
}

const [outDir, url = 'http://localhost:4173'] = process.argv.slice(2);
if (!outDir) {
  console.error('Usage: node scripts/shoot.mjs <outDir> [url=http://localhost:4173]');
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

/** A fresh context with the theme stored. `intro: true` leaves the intro's session flag unset. */
async function freshPage(browser, theme, viewport, options = {}) {
  const { intro = false, ...contextOptions } = options;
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
  const label = `${theme} ${viewport.width}px`;
  page.on('console', (m) => {
    if (m.type() === 'error') fail(`console error (${label}): ${m.text()}`);
  });
  page.on('pageerror', (e) => fail(`page error (${label}): ${e.message}`));
  return { context, page };
}

/** Loads and settles at the top without walking the page, so scroll reveals below are still waiting. */
async function loadPage(browser, theme, viewport, options = {}) {
  const { context, page } = await freshPage(browser, theme, viewport, options);
  await page.goto(url, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(SETTLE_MS);
  return { context, page };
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

async function runAxe(page, label) {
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
  // Fresh context: empty localStorage, so the seed is what this group sees.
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

  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(SETTLE_MS);
  const reset = await safeToSpend(page);
  const back = await fitness().count();
  console.log(`  after clearing localStorage: ${reset}, Fitness club redirectable ${back === 1}`);
  if (reset !== 'Rs 480,000') fail(`safe to spend after clear: "${reset}"`);
  if (back !== 1) fail('seed ledger not restored after clearing localStorage');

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
const tickerText = async (card) => norm(await card.locator('span[aria-hidden="true"].font-mono').textContent());

async function vaultPass(browser, theme) {
  // Fresh context: empty localStorage, so every group below starts from the seed.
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
  if (!/^Hold to break seal/.test(focusedAfterSeal ?? '')) fail(`focus after seal: "${focusedAfterSeal}"`);
  await page.waitForTimeout(900);
  await page.locator('#vaults').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(outDir, `vaults-1440-${theme}.png`) });

  // Mouse: a short press opens the confirm, a 2.2 s hold breaks the seal.
  const tb = vaultCard(page, 'Treasury Bill Ladder');
  const hold = tb.getByRole('button', { name: /^Hold to break seal/ });
  await hold.click();
  const group = tb.getByRole('group', { name: 'Break the seal on Treasury Bill Ladder?' });
  if ((await group.count()) !== 1) fail('short press did not open the confirm');
  await page.screenshot({ path: path.join(outDir, `vaults-1440-${theme}-confirm.png`) });
  await runAxe(page, `${theme} 1440 vault confirm`);
  await page.keyboard.press('Escape');
  const backTo = await page.evaluate(() => document.activeElement?.textContent?.trim());
  if (!/^Hold to break seal/.test(backTo ?? '')) fail(`focus after Esc: "${backTo}"`);
  const box = await hold.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(outDir, `vaults-1440-${theme}-holding.png`) });
  await page.waitForTimeout(1200);
  await page.mouse.up();
  await page.waitForTimeout(800);
  const afterHold = await safeToSpend(page);
  const sealBack = await tb.getByRole('button', { name: /^Seal vault/ }).count();
  console.log(`  hold Treasury Bill Ladder 2.2 s: ${afterHold}, Seal vault shown ${sealBack === 1}`);
  if (afterHold !== 'Rs 805,000') fail(`safe to spend after hold: "${afterHold}"`);
  if (sealBack !== 1) fail('Seal vault did not appear on Treasury Bill Ladder');

  // An early release springs the ring back and does not break the seal.
  await tb.getByRole('button', { name: /^Seal vault/ }).click();
  await page.waitForTimeout(500);
  const box2 = await hold.boundingBox();
  await page.mouse.move(box2.x + box2.width / 2, box2.y + box2.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.move(box2.x + box2.width / 2, box2.y - 80);
  await page.mouse.up();
  await page.waitForTimeout(500);
  const still = await safeToSpend(page);
  if (still !== 'Rs 405,000') fail(`pointer leaving mid-hold changed safe to spend: "${still}"`);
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
  await kb.page.evaluate(() => localStorage.clear());
  await kb.page.reload({ waitUntil: 'load' });
  await kb.page.waitForTimeout(SETTLE_MS);
  const kbStart = await safeToSpend(kb.page);
  if (kbStart !== 'Rs 480,000') fail(`fresh seed safe to spend: "${kbStart}"`);
  const kbHold = vaultCard(kb.page, 'Treasury Bill Ladder').getByRole('button', { name: /^Hold to break seal/ });
  await kbHold.evaluate((el) => el.click());
  await kb.page.waitForTimeout(300);
  const atGroup = await vaultCard(kb.page, 'Treasury Bill Ladder').getByRole('group', { name: 'Break the seal on Treasury Bill Ladder?' }).count();
  console.log(`  assistive-tech click (detail 0) opens confirm: ${atGroup === 1}`);
  if (atGroup !== 1) fail('bare click on hold button did not open the confirm');
  await kb.page.keyboard.press('Escape');
  await kb.page.waitForTimeout(150);
  await kbHold.focus();
  await kb.page.keyboard.press('Enter');
  await kb.page.waitForTimeout(300);
  const focused = await kb.page.evaluate(() => document.activeElement?.textContent?.trim());
  console.log(`  keyboard: Enter on hold button, focus on "${focused}"`);
  if (focused !== 'Break seal') fail(`focus after Enter: "${focused}"`);
  if ((await safeToSpend(kb.page)) !== 'Rs 480,000') fail('Enter alone changed safe to spend');
  await kb.page.keyboard.press('Tab');
  await kb.page.keyboard.press('Enter');
  await kb.page.waitForTimeout(150);
  const kept = await kb.page.evaluate(() => document.activeElement?.textContent?.trim());
  if (!/^Hold to break seal/.test(kept ?? '')) fail(`focus after Keep sealed: "${kept}"`);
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
    await vaultCard(m.page, 'Treasury Bill Ladder').getByRole('button', { name: /^Hold to break seal/ }).click();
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

/** Intro: present at 200 ms, gone by 2000 ms; a key at 300 ms or a press lifts it within 200 ms. */
async function introPass(browser, theme) {
  const viewport = { width: 1440, height: 900 };

  // Plays through: curtain up and page inert at 200 ms, all restored by 2000 ms, skipped on reload.
  {
    const { context, page } = await freshPage(browser, theme, viewport, { intro: true });
    await page.goto(url, { waitUntil: 'load' });
    const t0 = Date.now();
    await until(page, t0, 200);
    const up = await curtainUp(page);
    const inert = await pageInert(page);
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
    await page.waitForTimeout(200);
    if (await curtainUp(page)) fail(`intro ${theme}: curtain shown again in the same session`);
    await context.close();
  }

  // A key at 300 ms lifts it within 200 ms.
  {
    const { context, page } = await freshPage(browser, theme, viewport, { intro: true });
    await page.goto(url, { waitUntil: 'load' });
    const t0 = Date.now();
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
    const t0 = Date.now();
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
    const t0 = Date.now();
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
    await page.getByRole('menuitem', { name: 'Confirm delete' }).click();
    await page.waitForTimeout(700);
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

const browser = await chromium.launch();
try {
  for (const theme of ['dark', 'light']) {
    console.log(`theme ${theme}`);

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
} finally {
  await browser.close();
}

console.log(failures ? `${failures} failure(s)` : 'all checks passed');
process.exit(failures ? 1 : 0);
