import { defineConfig } from '@playwright/test';

// Set E2E_PORT to a free port when several people run the suite at once.
const port = Number(process.env.E2E_PORT ?? 4317);
process.env.E2E_PORT = String(port);

export default defineConfig({
  testDir: 'e2e',
  outputDir: `test-results/${port}`,
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    channel: 'chrome',
    trace: 'off',
    viewport: { width: 1280, height: 800 },
  },
  webServer: {
    command: `npm run dev -- --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
  },
});
