import { devices } from '@playwright/test';
import base from './playwright.config.ts';

// Deliberately failing tests, kept out of the normal run, to show the triage report.
export default {
  ...base,
  projects: [{ name: 'demo', testDir: './demo', use: devices['Desktop Chrome'] }],
};
