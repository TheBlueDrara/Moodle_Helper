import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: 4,
  timeout: 20_000,
  // On GitHub the failed tests are named on the page of the run, also without signing in.
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
});
