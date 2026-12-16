#!/usr/bin/env node
// Checks src/ against docs/design-system/tokens.json.
// 1. Every colour variable and font stack in src/index.css matches tokens.json.
// 2. Components use only the type scale, the radius scale, the fg alpha steps,
//    token colours and Lucide icons at stroke 1.5.
// Off-scale uses that existed when the system was written sit in
// scripts/design-baseline.json. A count may fall; a count may not rise, and a
// new off-scale value fails. `--update` rewrites the baseline after a cleanup.
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const TEXT_PX = { xs: 12, sm: 14, base: 16, lg: 18, xl: 20, '2xl': 24, '3xl': 30, '4xl': 36, '5xl': 48, '6xl': 60, '7xl': 72, '8xl': 96, '9xl': 128 };
const RADIUS_PX = { none: 0, xs: 2, sm: 4, md: 6, lg: 8, xl: 12, '2xl': 16, '3xl': 24, '4xl': 32, full: 9999 };
const PALETTE = 'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
const COLOR_UTIL = 'bg|text|border|ring|outline|fill|stroke|divide|from|via|to|decoration|caret|accent|placeholder|shadow';

const px = (v) => (String(v).endsWith('px') ? Number.parseFloat(v) : Number.NaN);

/** The allowed values, read from tokens.json. */
export function loadSystem(tokens) {
  const styles = tokens.type.groups.flatMap((g) => g.styles);
  const alpha = (name) => Math.round(Number(tokens.opacity.tokens.find((t) => t.name === name).value) * 100);
  return {
    fontSizes: new Set(styles.map((s) => px(s.fontSize))),
    radii: new Set([0, ...tokens.radius.tokens.map((t) => px(t.value))]),
    alphas: new Set(tokens.opacity.tokens.map((t) => Math.round(Number(t.value) * 100))),
    washAlpha: alpha('alpha-wash'),
  };
}

/** Off-scale uses in one source file, as keys such as "font-size:19px". */
export function scanSource(text, system) {
  const found = [];
  for (const m of text.matchAll(/(?<![\w-])text-\[([\d.]+)px\]/g)) {
    if (!system.fontSizes.has(Number(m[1]))) found.push(`font-size:${m[1]}px`);
  }
  for (const m of text.matchAll(/(?<![\w-])text-(xs|sm|base|lg|xl|[2-9]xl)(?![\w-])/g)) {
    if (!system.fontSizes.has(TEXT_PX[m[1]])) found.push(`font-size:${TEXT_PX[m[1]]}px`);
  }
  for (const m of text.matchAll(/(?<![\w-])rounded(?:-(t|r|b|l|tl|tr|br|bl))?(?:-(none|xs|sm|md|lg|xl|2xl|3xl|4xl|full|\[[\d.]+px\]))?(?![\w-])/g)) {
    const size = m[2] ?? 'sm';
    const value = size.startsWith('[') ? Number.parseFloat(size.slice(1)) : RADIUS_PX[size];
    if (!system.radii.has(value)) found.push(`radius:${value}px`);
  }
  for (const m of text.matchAll(new RegExp(`(?<![\\w-])((?:[a-z-]+:)*)(?:${COLOR_UTIL})-fg\\/(\\d+)(?![\\w-])`, 'g'))) {
    const n = Number(m[2]);
    if (!system.alphas.has(n)) found.push(`fg-alpha:${n}`);
    else if (m[1].includes('hover:') && m[0].includes('bg-fg') && n !== system.washAlpha) found.push(`hover-wash:fg/${n}`);
  }
  for (const m of text.matchAll(/#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6})(?![\w])/g)) found.push(`raw-color:${m[0].toUpperCase()}`);
  for (const m of text.matchAll(/(?<![\w-])(?:rgba?|hsla?|oklch)\(/g)) found.push(`raw-color:${m[0].slice(0, -1)}()`);
  const palette = new RegExp(`(?<![\\w-])(?:${COLOR_UTIL})-(?:(?:${PALETTE})-\\d{2,3}|white|black)(?![\\w-])`, 'g');
  for (const m of text.matchAll(palette)) found.push(`palette:${m[0]}`);
  const lucide = /import\s*\{([^}]+)\}\s*from\s*'lucide-react'/.exec(text);
  if (lucide) {
    const names = lucide[1].split(',').map((s) => s.trim().split(/\s+as\s+/).pop()).filter(Boolean);
    for (const name of names) {
      for (const m of text.matchAll(new RegExp(`<${name}(?![\\w])([^>]*?)/?>`, 'g'))) {
        const stroke = /strokeWidth=\{([\d.]+)\}/.exec(m[1]);
        if (!stroke) found.push('icon-stroke:missing');
        else if (stroke[1] !== '1.5') found.push(`icon-stroke:${stroke[1]}`);
      }
    }
  }
  return found;
}

function block(css, selector) {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) return '';
  return css.slice(start, css.indexOf('}', start));
}

function rgba(value) {
  const v = value.trim().toLowerCase();
  if (v === 'transparent') return [0, 0, 0, 0];
  const hex = /^#([0-9a-f]{6})$/.exec(v);
  if (hex) return [0, 2, 4].map((i) => Number.parseInt(hex[1].slice(i, i + 2), 16)).concat(1);
  const fn = /^rgba?\(([^)]+)\)$/.exec(v);
  if (!fn) return null;
  const n = fn[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  return [n[0], n[1], n[2], n[3] ?? 1];
}

function sameColor(a, b) {
  const x = rgba(a);
  const y = rgba(b);
  if (!x || !y) return a.trim().toLowerCase() === b.trim().toLowerCase();
  if (x[3] === 0 && y[3] === 0) return true;
  return x.every((c, i) => Math.abs(c - y[i]) < 0.001);
}

const stack = (s) => s.replace(/["']/g, '').replace(/\s*,\s*/g, ',').trim();

/** Differences between src/index.css and tokens.json. */
export function checkCss(css, tokens) {
  const errors = [];
  const [first, second] = tokens.color.themes.map((t) => t.id);
  const byName = new Map(tokens.color.tokens.map((t) => [t.name, t]));
  const themes = [
    [first, block(css, ':root')],
    [second, block(css, `[data-theme="${second}"]`)],
  ];
  for (const [theme, body] of themes) {
    for (const m of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
      const [, name, value] = m;
      if (!/^(#|rgb|transparent)/.test(value.trim())) continue;
      const token = byName.get(name);
      if (!token) errors.push(`--${name} is in src/index.css and missing from tokens.json`);
      else {
        const want = typeof token.value === 'string' ? token.value : (token.value[theme] ?? token.value[first]);
        if (!sameColor(value, want)) errors.push(`--${name} (${theme}) is ${value.trim()} in src/index.css and ${want} in tokens.json`);
      }
    }
  }
  for (const [key, value] of Object.entries(tokens.type.families)) {
    const m = new RegExp(`--font-${key}:\\s*([^;]+);`).exec(css);
    if (!m) errors.push(`--font-${key} is in tokens.json and missing from src/index.css`);
    else if (stack(m[1]) !== stack(value)) errors.push(`--font-${key} is ${m[1].trim()} in src/index.css and ${value} in tokens.json`);
  }
  return errors;
}

/** New off-scale values and counts above the baseline are errors; counts below it are reported. */
export function compare(current, baseline) {
  const errors = [];
  const improved = [];
  for (const [key, entry] of Object.entries(current)) {
    const allowed = baseline[key] ?? 0;
    if (entry.count > allowed) errors.push(`${key}: ${entry.count} uses, baseline ${allowed} (${entry.files.join(', ')})`);
  }
  for (const [key, allowed] of Object.entries(baseline)) {
    const now = current[key]?.count ?? 0;
    if (now < allowed) improved.push(`${key}: ${allowed} to ${now}`);
  }
  return { errors, improved };
}

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

export function scanTree(root, system) {
  const current = {};
  for (const file of sourceFiles(join(root, 'src'))) {
    for (const key of scanSource(readFileSync(file, 'utf8'), system)) {
      const entry = (current[key] ??= { count: 0, files: [] });
      entry.count += 1;
      const rel = relative(root, file);
      if (!entry.files.includes(rel)) entry.files.push(rel);
    }
  }
  return current;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = process.cwd();
  const tokens = JSON.parse(readFileSync(join(root, 'docs/design-system/tokens.json'), 'utf8'));
  const baselinePath = join(root, 'scripts/design-baseline.json');
  const current = scanTree(root, loadSystem(tokens));
  if (process.argv.includes('--update')) {
    const counts = Object.fromEntries(Object.entries(current).sort().map(([k, v]) => [k, v.count]));
    writeFileSync(baselinePath, `${JSON.stringify(counts, null, 2)}\n`);
    console.log(`Baseline written: ${Object.keys(counts).length} off-scale values.`);
    process.exit(0);
  }
  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
  const cssErrors = checkCss(readFileSync(join(root, 'src/index.css'), 'utf8'), tokens);
  const { errors, improved } = compare(current, baseline);
  for (const line of improved) console.log(`fewer off-scale uses, run with --update: ${line}`);
  for (const line of [...cssErrors, ...errors]) console.error(`design check: ${line}`);
  const total = Object.values(current).reduce((sum, e) => sum + e.count, 0);
  if (cssErrors.length + errors.length > 0) process.exit(1);
  console.log(`Design check passed. Tokens match src/index.css; ${total} recorded off-scale uses, none new.`);
}
