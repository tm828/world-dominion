import { defineConfig } from 'vitest/config';

// Test config kept separate from vite.config.ts because Vitest 2 ships its own
// Vite typings which conflict with the app's Vite 6 plugin types.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    testTimeout: 30000,
  },
});
