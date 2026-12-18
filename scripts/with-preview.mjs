// Usage: node scripts/with-preview.mjs <command> [args...]
// Starts `vite preview --outDir dist-emulator --port 4174`, waits until it answers, runs the command,
// then stops the preview and exits with the command's code. `npm run check:browser` runs the browser
// checks this way, against the emulator build of `npm run build:emulator`.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PREVIEW_URL = 'http://localhost:4174';
const [command, ...args] = process.argv.slice(2);
if (!command) {
  console.error('Usage: node scripts/with-preview.mjs <command> [args...]');
  process.exit(2);
}

const vite = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url));
const preview = spawn(process.execPath, [vite, 'preview', '--outDir', 'dist-emulator', '--port', '4174', '--strictPort'], { stdio: 'inherit' });
const exited = new Promise((resolve) => {
  preview.once('exit', resolve);
  preview.once('error', resolve);
});

async function answers() {
  for (let i = 0; i < 60; i++) {
    if (preview.exitCode !== null) return false;
    try {
      if ((await fetch(PREVIEW_URL)).ok) return true;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}

let code = 1;
if (await answers()) {
  const run = spawn(command, args, { stdio: 'inherit' });
  code = await new Promise((resolve) => {
    run.once('exit', (c, signal) => resolve(c ?? (signal ? 1 : 0)));
    run.once('error', (error) => {
      console.error(`Could not run ${command}: ${error.message}`);
      resolve(1);
    });
  });
} else {
  console.error(`The preview did not answer at ${PREVIEW_URL}. Run npm run build:emulator first.`);
}
preview.kill();
await exited;
process.exit(code);
