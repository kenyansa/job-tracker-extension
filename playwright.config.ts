import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:4100', trace: 'retain-on-failure' },
  webServer: {
    command: 'node --env-file=.env apps/api/scripts/e2e-server.ts',
    url: 'http://localhost:4100/api/health',
    // Time for the server to delete its test database.
    gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
  },
});
