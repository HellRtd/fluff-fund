// Usage: node scripts/contrast.mjs
// Re-runs the audit's contrast table (docs/design/accessibility-audit.md) against the variables in
// src/index.css. Exits 1 if any pair falls under its required ratio. Also imported by shoot.mjs.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');

function block(selector) {
  const start = css.indexOf(`${selector} {`);
  const end = css.indexOf('}', start);
  const vars = {};
  for (const m of css.slice(start, end).matchAll(/--([\w-]+):\s*([^;]+);/g)) vars[m[1]] = m[2].trim();
  return vars;
}

const dark = block(':root');
const light = { ...dark, ...block('[data-theme="light"]') };

/** `#RRGGBB`, `rgb(r g b / a)` or the browser's `rgb(r, g, b)` / `rgba(r, g, b, a)` to [r, g, b, a]. */
function parse(value) {
  const hex = value.match(/^#([0-9a-f]{6})$/i);
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)).concat(1);
  const rgb = value.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:\s*[/,]\s*([\d.]+))?\s*\)$/);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), rgb[4] === undefined ? 1 : Number(rgb[4])];
  throw new Error(`cannot parse colour "${value}"`);
}

const over = (top, alpha, base) => top.slice(0, 3).map((c, i) => c * alpha + base[i] * (1 - alpha));
const luminance = ([r, g, b]) => {
  const f = (c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const ratio = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** Contrast ratio of two opaque CSS colours, as getComputedStyle prints them. */
export const contrastRatio = (a, b) => ratio(parse(a), parse(b));

export function contrastRows() {
  const rows = [];
  for (const [theme, v] of [['dark', dark], ['light', light]]) {
    const c = (name) => parse(v[name]);
    const solid = (name) => c(name).slice(0, 3);
    const tint = (name, base) => over(c(name), c(name)[3], base);
    const fgOn = (alpha, base) => over(c('fg'), alpha, base);
    const surface = solid('surface');
    const canvas = solid('canvas');
    const add = (element, fg, bg, required) => rows.push({ theme, element, ratio: ratio(fg, bg), required });

    add('Body text on card', solid('ink'), surface, 4.5);
    add('Muted text on card', solid('muted'), surface, 4.5);
    add('Muted text on canvas', solid('muted'), canvas, 4.5);
    add('Muted text on 8% fg tint', solid('muted'), fgOn(0.08, surface), 4.5);
    add('Ink text on 15% fg tint', solid('ink'), fgOn(0.15, surface), 4.5);
    add('Orange text on card', solid('accent'), surface, 4.5);
    add('Orange text on canvas', solid('accent'), canvas, 4.5);
    add('Teal text on vault plate', solid('growth'), solid('plate'), 4.5);
    add('Teal chip text on teal tint', solid('growth'), tint('growth-soft', surface), 4.5);
    add('Dark text on orange fill', solid('on-accent'), solid('accent-fill'), 4.5);
    add('Focus ring on canvas', solid('accent'), canvas, 3);
    add('Progress fill vs empty track', solid('accent'), fgOn(0.1, surface), 3);
    add('Control border on card', solid('control'), surface, 3);
    add('Control border on canvas', solid('control'), canvas, 3);
    add('Slide knob rim on its track', solid('accent'), solid('plate'), 3);
  }
  return rows;
}

export function checkContrast(log = console.log) {
  let bad = 0;
  for (const r of contrastRows()) {
    const ok = r.ratio >= r.required;
    if (!ok) bad++;
    log(`  contrast ${r.theme} ${r.element}: ${r.ratio.toFixed(1)}:1 (needs ${r.required}:1) ${ok ? 'ok' : 'FAIL'}`);
  }
  return bad;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(checkContrast() ? 1 : 0);
