import { fileURLToPath } from 'node:url'
import { defineConfig } from '@playwright/test'

/**
 * The browser checks: the example site built twice — the dev mode, with PostgreSQL in the
 * page, and the published site — each served with the headers its `_headers` file names.
 * The tutorial example's own site, in its dev mode, is served beside them.
 * `PLATFORM_CHROME` names a Chrome to drive where Playwright's own is not installed.
 */
const site = 'examples/campaigns'
const tutorial = 'examples/tutorial'
/**
 * The repository root: a server is started in the directory of this configuration unless it
 * is told otherwise, and every path here is written from the root.
 */
export const root = fileURLToPath(new URL('..', import.meta.url))
const build = (mode: string, dist: string) =>
  `PLATFORM_DIST=${dist} bun --bun x vite build --mode ${mode} --logLevel error`
export default defineConfig({
  testDir: '.',
  // On the runner two workers run at once. Each test boots PostgreSQL inside its own page,
  // which is most of what a test takes, and two of them at once on four cores are slower
  // each: so the time a test and a wait are given are doubled with them.
  timeout: process.env.CI ? 120_000 : 60_000,
  expect: { timeout: process.env.CI ? 30_000 : 15_000 },
  fullyParallel: false,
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
      command: `cd ${site} && ${build('development', '.dist-dev')} && bun ../../deploy/images/site/serve.ts .dist-dev 4173`,
      cwd: root,
      url: 'http://localhost:4173/config.json',
      timeout: 180_000,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `cd ${site} && ${build('production', '.dist')} && bun ../../deploy/images/site/serve.ts .dist 4174`,
      cwd: root,
      url: 'http://localhost:4174/config.json',
      timeout: 180_000,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `cd ${tutorial} && ${build('development', '.dist-dev')} && bun ../../deploy/images/site/serve.ts .dist-dev 4175`,
      cwd: root,
      url: 'http://localhost:4175/config.json',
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
    {
      name: 'tutorial',
      testMatch: /tutorial\.spec\.ts/,
      use: { baseURL: 'http://localhost:4175' },
    },
  ],
})
