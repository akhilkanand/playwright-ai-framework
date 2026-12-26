import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

if (existsSync('.env')) process.loadEnvFile();

export default defineConfig({
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }], ['./src/ai/triage-reporter.ts']],
  use: {
    baseURL: process.env.BASE_URL || 'https://demo.playwright.dev/todomvc/',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'unit', testDir: './unit' },
    { name: 'chromium', testDir: './tests', use: devices['Desktop Chrome'] },
  ],
});
