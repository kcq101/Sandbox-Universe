import { defineConfig, devices } from '@playwright/test';

const chrome = process.env.CHROME_PATH ?? '/usr/bin/google-chrome';
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:5174', launchOptions: { executablePath: chrome }, screenshot: 'only-on-failure' },
  webServer: { command: 'npx vite --port 5174 --strictPort --bypass-lock', url: 'http://127.0.0.1:5174', reuseExistingServer: true, timeout: 60_000 },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'], browserName: 'chromium', launchOptions: { executablePath: chrome } } },
  ],
});
