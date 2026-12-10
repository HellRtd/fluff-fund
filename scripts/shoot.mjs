// Usage: node scripts/shoot.mjs <outDir> [url=http://localhost:4173]
// Screenshots both themes, runs axe (WCAG 2.2 AA tags), checks reflow at 320 and 390 px,
// checks that the first Tab focuses the skip link, checks the goal grid layout (1440 and 390 px),
// runs a quick-fund and Undo round trip against the header's Safe to spend, and exits 1 on any error or violation.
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

async function openPage(browser, theme, viewport) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await context.addInitScript((t) => {
    try {
      localStorage.setItem('fluff-fund/theme', t);
    } catch {}
  }, theme);
  const page = await context.newPage();
  const label = `${theme} ${viewport.width}px`;
  page.on('console', (m) => {
    if (m.type() === 'error') fail(`console error (${label}): ${m.text()}`);
  });
  page.on('pageerror', (e) => fail(`page error (${label}): ${e.message}`));
  await page.goto(url, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(SETTLE_MS);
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
    await desk.context.close();

    const mobile = await openPage(browser, theme, { width: 390, height: 844 });
    await mobile.page.screenshot({ path: path.join(outDir, `mobile-390-${theme}.png`), fullPage: true });
    await runAxe(mobile.page, `${theme} 390`);
    await checkReflow(mobile.page, `${theme} 390px`);
    await checkGridMobile(mobile.page, `${theme} 390`);
    await mobile.context.close();

    const narrow = await openPage(browser, theme, { width: 320, height: 640 });
    await narrow.page.screenshot({ path: path.join(outDir, `mobile-320-${theme}.png`), fullPage: true });
    await checkReflow(narrow.page, `${theme} 320px`);
    await narrow.context.close();
  }
} finally {
  await browser.close();
}

console.log(failures ? `${failures} failure(s)` : 'all checks passed');
process.exit(failures ? 1 : 0);
