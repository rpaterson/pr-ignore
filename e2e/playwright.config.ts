import { defineConfig } from '@playwright/test';

const ci = Boolean(process.env.CI);

/**
 * The tests run against github.com itself, so they depend on the network and on pages that
 * GitHub changes without notice. They run one at a time to stay well within what GitHub
 * tolerates from one address.
 */
export default defineConfig({
  testDir: 'tests',
  outputDir: 'test-results',
  workers: 1,
  fullyParallel: false,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 20_000 },
  reporter: ci
    ? [['list'], ['github'], ['html', { open: 'never', outputFolder: 'playwright-report' }]]
    : [['list']],
  use: {
    viewport: { width: 1400, height: 1000 },
    // Traces would record the session of the signed-in user.
    trace: 'off',
  },
});
