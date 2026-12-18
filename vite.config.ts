import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/** Libraries go in their own chunks, so an app release leaves their cached copies valid. */
function vendorChunk(id: string): string | undefined {
  if (/\/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react';
  if (/\/node_modules\/(framer-motion|motion-dom|motion-utils)\//.test(id)) return 'motion';
  if (/\/node_modules\/(gsap|@gsap\/)/.test(id)) return 'gsap';
  if (/\/node_modules\/(locomotive-scroll|lenis)\//.test(id)) return 'scroll';
  if (/\/node_modules\/(firebase\/auth|@firebase\/auth)\//.test(id)) return 'firebase-auth';
  if (/\/node_modules\/(firebase\/firestore|@firebase\/firestore)\//.test(id)) return 'firebase-firestore';
  return undefined;
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: { rollupOptions: { output: { manualChunks: vendorChunk } } },
  // The emulator suites run under `npm run test:emulator`, never under `npm test`.
  test: { environment: 'node', exclude: [...configDefaults.exclude, 'tests/emulator/**'] },
});
