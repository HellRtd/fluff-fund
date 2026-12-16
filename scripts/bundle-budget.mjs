// Usage: node scripts/bundle-budget.mjs (after `npm run build`)
// Reads dist/index.html, gzips every JavaScript file the page loads on first paint, prints each
// size and the total, and exits 1 when the gzip total passes 250 kB or one file passes 500 kB raw.
import { readFileSync } from 'node:fs';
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

/** One message per broken limit, or an empty array when the files fit. */
export function checkBudget(files, limits = { gzipTotal: 250_000, chunk: 500_000 }) {
  const failures = [];
  const total = files.reduce((sum, f) => sum + f.gzipBytes, 0);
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
  const files = firstLoadFiles(html).map((path) => {
    const body = readFileSync(new URL(path.replace(/^\//, ''), dist));
    return { name: path.replace(/^\/assets\//, ''), bytes: body.length, gzipBytes: gzipSync(body).length };
  });
  for (const f of files) console.log(`${f.name.padEnd(32)} ${kB(f.bytes).padStart(10)} ${kB(f.gzipBytes).padStart(10)} gzip`);
  console.log(`${'total'.padEnd(32)} ${kB(files.reduce((s, f) => s + f.bytes, 0)).padStart(10)} ${kB(files.reduce((s, f) => s + f.gzipBytes, 0)).padStart(10)} gzip`);
  const failures = checkBudget(files);
  for (const msg of failures) console.error(msg);
  process.exit(failures.length ? 1 : 0);
}
