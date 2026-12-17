// Usage: node scripts/bundle-budget.mjs (after `npm run build`)
// Reads dist/index.html, gzips every JavaScript file the page loads on first paint, prints each
// size and the total, and exits 1 when the gzip total passes 250 kB, when the page loads no
// JavaScript, or when any file in dist/assets, first-load or later, passes 500 kB raw.
import { readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

/** The `src` of each module script and the `href` of each modulepreload link, in document order. */
export function firstLoadFiles(html) {
  const files = [];
  for (const m of html.matchAll(/<script\b[^>]*>|<link\b[^>]*>/g)) {
    const tag = m[0];
    if (tag.startsWith('<script') && /\btype="module"/.test(tag)) {
      const src = tag.match(/\bsrc="([^"]+)"/);
      if (src) files.push(src[1]);
    } else if (tag.startsWith('<link') && /\brel="modulepreload"/.test(tag)) {
      const href = tag.match(/\bhref="([^"]+)"/);
      if (href) files.push(href[1]);
    }
  }
  return files;
}

const kB = (bytes) => `${(bytes / 1000).toFixed(1)} kB`;

/**
 * One message per broken limit, or an empty array when the files fit. A file with `firstLoad: false`
 * loads later: it counts toward the chunk limit only.
 */
export function checkBudget(files, limits = { gzipTotal: 250_000, chunk: 500_000 }) {
  const failures = [];
  const firstLoad = files.filter((f) => f.firstLoad !== false);
  if (firstLoad.length === 0) return ['dist/index.html loads no JavaScript. Build first, or check the page.'];
  const total = firstLoad.reduce((sum, f) => sum + f.gzipBytes, 0);
  if (total > limits.gzipTotal) {
    failures.push(`First-load JavaScript is ${kB(total)} gzip, over the ${limits.gzipTotal / 1000} kB budget.`);
  }
  for (const f of files) {
    if (f.bytes > limits.chunk) failures.push(`${f.name} is ${kB(f.bytes)}, over the ${limits.chunk / 1000} kB chunk limit.`);
  }
  return failures;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dist = new URL('../dist/', import.meta.url);
  const html = readFileSync(new URL('index.html', dist), 'utf8');
  const read = (path, firstLoad) => {
    const body = readFileSync(new URL(path.replace(/^\//, ''), dist));
    return { name: path.replace(/^\/assets\//, ''), bytes: body.length, gzipBytes: gzipSync(body).length, firstLoad };
  };
  const first = firstLoadFiles(html);
  const later = readdirSync(new URL('assets/', dist))
    .filter((name) => name.endsWith('.js') && !first.includes(`/assets/${name}`))
    .map((name) => read(`/assets/${name}`, false));
  const files = [...first.map((path) => read(path, true)), ...later];
  const shown = files.filter((f) => f.firstLoad);
  for (const f of shown) console.log(`${f.name.padEnd(32)} ${kB(f.bytes).padStart(10)} ${kB(f.gzipBytes).padStart(10)} gzip`);
  console.log(`${'total'.padEnd(32)} ${kB(shown.reduce((s, f) => s + f.bytes, 0)).padStart(10)} ${kB(shown.reduce((s, f) => s + f.gzipBytes, 0)).padStart(10)} gzip`);
  if (later.length) console.log(`${later.length} later chunk(s), largest ${kB(Math.max(...later.map((f) => f.bytes)))}`);
  const failures = checkBudget(files);
  for (const msg of failures) console.error(msg);
  process.exit(failures.length ? 1 : 0);
}
