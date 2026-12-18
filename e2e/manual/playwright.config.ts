import { defineConfig } from '@playwright/test'
import base, { root } from '../playwright.config.ts'

/**
 * The manual's screenshots: `<chapter>.capture.ts`, beside this configuration, run against
 * the development site (PostgreSQL in the page, with the Campaigns demo data and people) at
 * the same 1400×900 viewport as the browser checks. The sign-in (`sign-in.capture.ts`) is
 * taken from the published site and the platform's issuer, which serves the sign-in pages
 * the site's build drew (issuer.ts). `bun run manual:capture` writes every image under
 * `docs/manual/images/`.
 */
const servers = Array.isArray(base.webServer) ? base.webServer : [base.webServer]
const dev = servers.find((server) => server?.url?.includes(':4173'))
const published = servers.find((server) => server?.url?.includes(':4174'))
/** The issuer the published site's config.json names, at the site's origin. */
const issuer = {
  command: [
    'AUTH_ISSUER=http://idp.localhost:5556',
    'PLATFORM_PUBLIC_ORIGIN=http://localhost:4174',
    'AUTH_HTTP_PORT=5556',
    'bun packages/auth/src/main.ts serve e2e/manual/issuer.ts',
  ].join(' '),
  cwd: root,
  url: 'http://localhost:5556/healthz',
  timeout: 180_000,
  // An issuer already on this port is used; sign-in.capture.ts fails on one that is not this
  // one (`bun run dev`'s offers other ways to sign in).
  reuseExistingServer: !process.env.CI,
}
export default defineConfig({
  ...base,
  testDir: '.',
  testMatch: /\.capture\.ts$/,
  timeout: 120_000,
  webServer: [dev, published, issuer].filter((server) => server !== undefined),
  // One locale and time zone, so a moment is written the same way on every machine.
  use: { ...base.use, locale: 'en-US', timezoneId: 'UTC' },
  projects: [
    {
      name: 'manual',
      testIgnore: /sign-in\.capture\.ts$/,
      use: { baseURL: 'http://localhost:4173' },
    },
    {
      name: 'sign-in',
      testMatch: /sign-in\.capture\.ts$/,
      use: { baseURL: 'http://localhost:4174' },
    },
  ],
})
