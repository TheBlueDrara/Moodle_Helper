import { defineConfig } from '@playwright/test';

// The mock sites write dates by the computer's clock, and the college's are Israel's. GitHub runs in UTC.
process.env.TZ = 'Asia/Jerusalem';

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: 4,
  timeout: 20_000,
  // On GitHub the failed tests are named on the page of the run, also without signing in.
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
});
