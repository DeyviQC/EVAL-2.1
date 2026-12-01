import { defineConfig } from '@playwright/test';
const pin = process.env.EVAL_TLS_SPKI;
if (pin !== undefined && !/^[A-Za-z0-9+/]{43}=$/.test(pin)) throw new Error('Invalid disposable SPKI pin');
// Optional local Chromium-based browser (for example Brave) when Playwright's own build is not installed;
// CI installs and uses Playwright's Chromium.
const executablePath = process.env.EVAL_BROWSER_EXECUTABLE || undefined;
// The owned harness supplies a per-run key exception, never global CA trust.
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  use: {
    ...(executablePath ? {} : { channel: 'chromium' }),
    ignoreHTTPSErrors: false,
    launchOptions: {
      ...(executablePath ? { executablePath } : {}),
      args: pin ? [`--ignore-certificate-errors-spki-list=${pin}`] : [],
    },
  },
  outputDir: 'test-results',
  reporter: 'list',
});
