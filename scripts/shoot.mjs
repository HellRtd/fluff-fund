// Usage: node scripts/shoot.mjs <outDir> [url=http://localhost:4173]
// Screenshots both themes, runs axe (WCAG 2.2 AA tags), checks reflow at 320 and 390 px,
// checks that the first Tab focuses the skip link, and exits 1 on any error or violation.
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

const browser = await chromium.launch();
try {
  for (const theme of ['dark', 'light']) {
    console.log(`theme ${theme}`);

    const desk = await openPage(browser, theme, { width: 1440, height: 900 });
    await desk.page.screenshot({ path: path.join(outDir, `desktop-1440-${theme}.png`), fullPage: true });
    await runAxe(desk.page, `${theme} 1440`);
    await desk.page.evaluate(() => window.scrollTo(0, 0));
    await desk.page.keyboard.press('Tab');
    const first = await desk.page.evaluate(() => document.activeElement?.textContent?.trim() ?? '');
    console.log(`  first Tab focuses: "${first}"`);
    if (first !== 'Skip to content') fail(`first Tab focused "${first}"`);
    await desk.context.close();

    const mobile = await openPage(browser, theme, { width: 390, height: 844 });
    await mobile.page.screenshot({ path: path.join(outDir, `mobile-390-${theme}.png`), fullPage: true });
    await runAxe(mobile.page, `${theme} 390`);
    await checkReflow(mobile.page, `${theme} 390px`);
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
