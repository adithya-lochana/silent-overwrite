import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end scenarios against the running stack (docker compose up).
 * The tests share one database, so they run one at a time.
 */
export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/forward-ports.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
