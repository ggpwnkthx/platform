import { defineConfig } from '@playwright/test'

/**
 * The browser checks: the example site built twice — the dev mode, with PostgreSQL in the
 * page, and the published site — each served with the headers its `_headers` file names.
 * `PLATFORM_CHROME` names a Chrome to drive where Playwright's own is not installed.
 */
const site = 'examples/campaigns'
const build = (mode: string, dist: string) =>
  `PLATFORM_DIST=${dist} bun --bun x vite build --mode ${mode} --logLevel error`
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  // Each test boots PostgreSQL inside its own page, which is most of what a test takes;
  // two workers on the runner's four cores halve that, and each has a database of its own.
  workers: process.env.CI ? 2 : 1,
  reporter: [['list']],
  use: {
    viewport: { width: 1400, height: 900 },
    launchOptions: process.env.PLATFORM_CHROME
      ? { executablePath: process.env.PLATFORM_CHROME, args: ['--no-sandbox'] }
      : {},
  },
  webServer: [
    {
      command: `cd ${site} && ${build('development', '.dist-dev')} && bun ../../deploy/cdn/serve.ts .dist-dev 4173`,
      url: 'http://localhost:4173/config.json',
      timeout: 180_000,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `cd ${site} && ${build('production', '.dist')} && bun ../../deploy/cdn/serve.ts .dist 4174`,
      url: 'http://localhost:4174/config.json',
      timeout: 180_000,
      reuseExistingServer: !process.env.CI,
    },
  ],
  projects: [
    { name: 'dev', testMatch: /dev\..*\.spec\.ts/, use: { baseURL: 'http://localhost:4173' } },
    {
      name: 'published',
      testMatch: /published\.spec\.ts/,
      use: { baseURL: 'http://localhost:4174' },
    },
  ],
})
