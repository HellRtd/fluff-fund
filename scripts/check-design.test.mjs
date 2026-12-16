import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { checkCss, compare, loadSystem, scanSource } from './check-design.mjs';

const tokens = JSON.parse(readFileSync(new URL('../docs/design-system/tokens.json', import.meta.url), 'utf8'));
const system = loadSystem(tokens);
const scan = (text) => scanSource(text, system);

describe('scanSource', () => {
  test('allows the type scale and flags other sizes', () => {
    expect(scan('className="text-[13px] text-xs text-sm text-[72px]"')).toEqual([]);
    expect(scan('className="text-[19px] text-lg"')).toEqual(['font-size:19px', 'font-size:18px']);
  });

  test('allows the radius scale and flags other radii', () => {
    expect(scan('rounded-full rounded-[24px] rounded-xl rounded-lg rounded-t-[24px]')).toEqual([]);
    expect(scan('rounded rounded-[6px] rounded-xs rounded-tr')).toEqual(['radius:4px', 'radius:6px', 'radius:2px', 'radius:4px']);
  });

  test('allows the fg alpha steps and one hover wash', () => {
    expect(scan('border-fg/8 bg-fg/10 hover:bg-fg/6 border-fg/15')).toEqual([]);
    expect(scan('border-fg/7 hover:bg-fg/5')).toEqual(['fg-alpha:7', 'hover-wash:fg/5']);
  });

  test('flags raw colours and palette classes', () => {
    expect(scan("fill: '#ff7a1a', color: 'rgb(0 0 0)'")).toEqual(['raw-color:#FF7A1A', 'raw-color:rgb()']);
    expect(scan('className="text-red-500 bg-white"')).toEqual(['palette:text-red-500', 'palette:bg-white']);
    expect(scan('href="#targets" className="bg-accent-fill text-on-accent"')).toEqual([]);
  });

  test('requires Lucide icons at stroke 1.5', () => {
    const head = "import { X, Plus as Add } from 'lucide-react';\n";
    expect(scan(`${head}<X size={18} strokeWidth={1.5} aria-hidden="true" />`)).toEqual([]);
    expect(scan(`${head}<X size={18} strokeWidth={2} /><Add size={18} />`)).toEqual(['icon-stroke:2', 'icon-stroke:missing']);
  });
});

describe('checkCss', () => {
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');

  test('src/index.css matches tokens.json', () => {
    expect(checkCss(css, tokens)).toEqual([]);
  });

  test('a changed colour or a new variable fails', () => {
    const changed = css.replace('--accent: #FF7A1A;', '--accent: #FF7A1B;').replace('--scrim: rgb(0 0 0 / 0.6);', '--scrim: rgb(0 0 0 / 0.6);\n  --brand: #123456;');
    expect(checkCss(changed, tokens)).toEqual([
      '--accent (dark) is #FF7A1B in src/index.css and #ff7a1a in tokens.json',
      '--brand is in src/index.css and missing from tokens.json',
    ]);
  });
});

describe('compare', () => {
  test('a new value or a higher count fails; a lower count is reported', () => {
    const current = { 'radius:4px': { count: 3, files: ['a.tsx'] }, 'font-size:19px': { count: 1, files: ['b.tsx'] }, 'fg-alpha:3': { count: 1, files: ['c.tsx'] } };
    const { errors, improved } = compare(current, { 'radius:4px': 2, 'fg-alpha:3': 3 });
    expect(errors).toEqual(['radius:4px: 3 uses, baseline 2 (a.tsx)', 'font-size:19px: 1 uses, baseline 0 (b.tsx)']);
    expect(improved).toEqual(['fg-alpha:3: 3 to 1']);
  });
});
