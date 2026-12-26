import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  base: './',
  // Parallel e2e servers must not share one dependency cache.
  cacheDir: `node_modules/.vite/${process.env.E2E_PORT ?? 'dev'}`,
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    environment: 'node',
    // Node's own localStorage global would hide the one from jsdom.
    execArgv: ['--no-experimental-webstorage'],
  },
});
