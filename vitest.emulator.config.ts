import { defineConfig } from 'vitest/config';

// The rule suites share one Firestore emulator, started by `npm run test:emulator`, so files run one at a time.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/emulator/**/*.emulator.test.ts'],
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
    // Firebase goes through Vite's module graph, so vi.resetModules() gives each client in
    // writer.emulator.test.ts its own copy of the SDK, as on its own device.
    server: { deps: { inline: [/firebase/] } },
  },
});
