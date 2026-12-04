import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.js',
  timeout: 90000,
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:8742' },
  webServer: {
    command: 'node server.js',
    url: 'http://127.0.0.1:8742',
    reuseExistingServer: true,
    timeout: 20000,
  },
});
