import { defineConfig } from '@playwright/test'

/**
 * The interface in a real browser, under the site's own Content-Security-Policy: the dev
 * mode (PostgreSQL in the page, the newsroom example) and the published site (an issuer to
 * sign in through, and PostgreSQL behind the relay). `bun run test:e2e`.
 */
const vite = 'bun --bun run --cwd examples/newsroom vite'
const published = {
  PLATFORM_DIST: '.dist-published',
  PLATFORM_ISSUER: 'http://localhost:5560',
  // The relay holds TLS for the browser, and answers on one path.
  PLATFORM_RELAY_URL: 'wss://localhost:5181/pg',
  PLATFORM_DATABASE_NAME: 'postgres',
}
export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: 'list',
  use: {
    // The browser of the suite is the one Playwright brings: the branded Chrome is asked
    // for only when a machine has it (PLATFORM_BROWSER_CHANNEL=chrome).
    channel: process.env.PLATFORM_BROWSER_CHANNEL,
    actionTimeout: 15_000,
    viewport: { width: 1440, height: 900 },
    launchOptions: { args: ['--no-sandbox'] },
  },
  projects: [
    {
      name: 'dev',
      testMatch:
        /(model|column|definition|linked|rows|reader|access|grid|guard|chosen|layouts|links|relations|pointing|revisions|matrix|together|views|surfaces|sql|database|csv|people|tools|cells|a11y|security|census)\.spec\.ts/,
      use: { baseURL: 'http://localhost:5179' },
    },
    {
      name: 'published',
      testMatch: 'published.spec.ts',
      // The relay's certificate is the suite's own: the browser is told to trust it.
      use: { baseURL: 'http://localhost:5180', ignoreHTTPSErrors: true },
    },
    {
      // The surfaces are read in Firefox as well: the kit is the browser's own elements, and
      // the browser's own elements are not the same in every browser.
      name: 'firefox',
      testMatch: /(a11y|security)\.spec\.ts/,
      use: {
        baseURL: 'http://localhost:5179',
        browserName: 'firefox',
        channel: undefined,
        // Firefox's own sandbox wants a chroot a container does not give it: that is the
        // container, not the interface.
        launchOptions: {
          env: { MOZ_DISABLE_CONTENT_SANDBOX: '1' },
          firefoxUserPrefs: {
            // A container's /dev/shm is small: the browser's own cache is kept in memory.
            'browser.cache.disk.enable': false,
            'browser.cache.memory.enable': true,
          },
        },
      },
    },
    {
      // The published site in Firefox: it carries no in-page PostgreSQL, so the row of a
      // table can be read there in both browsers.
      name: 'firefox-published',
      testMatch: 'published.spec.ts',
      use: {
        baseURL: 'http://localhost:5180',
        browserName: 'firefox',
        channel: undefined,
        // The relay's certificate is the suite's own: the browser is told to trust it.
        ignoreHTTPSErrors: true,
        launchOptions: {
          env: { MOZ_DISABLE_CONTENT_SANDBOX: '1' },
          firefoxUserPrefs: {
            'browser.cache.disk.enable': false,
            'browser.cache.memory.enable': true,
          },
        },
      },
    },
  ],
  webServer: [
    {
      command: `${vite} build --mode development && ${vite} preview --mode development --port 5179 --strictPort`,
      url: 'http://localhost:5179',
      timeout: 180_000,
    },
    {
      command: `${vite} build && ${vite} preview --port 5180 --strictPort`,
      url: 'http://localhost:5180',
      env: published,
      timeout: 180_000,
    },
    {
      command: 'bun packages/ui/test/published.ts',
      url: 'http://localhost:5560/.well-known/openid-configuration',
      env: { PLATFORM_SITE_PORT: '5180' },
    },
  ],
})
