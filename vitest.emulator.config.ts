import { defineConfig } from 'vitest/config';

// The rule suites share one Firestore emulator, started by `npm run test:emulator`, so files run one at a time.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/emulator/**/*.emulator.test.ts'],
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
