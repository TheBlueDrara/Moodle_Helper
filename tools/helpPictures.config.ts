import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: 'helpPictures.spec.ts',
  fullyParallel: true,
  workers: 4,
  timeout: 90_000,
  reporter: 'list',
});
