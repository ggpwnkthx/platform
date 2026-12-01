import { defineConfig } from '@playwright/test'
import base from './playwright.config.ts'

/**
 * The manual's screenshots: `e2e/manual/<chapter>.capture.ts`, run against the development
 * site (PostgreSQL in the page, with the Campaigns demo data and people) at the same
 * 1400×900 viewport as the browser checks. `bun run manual:capture` writes every image under
 * `docs/manual/images/`.
 */
const servers = Array.isArray(base.webServer) ? base.webServer : [base.webServer]
const dev = servers.find((server) => server?.url?.includes(':4173'))
export default defineConfig({
  ...base,
  testDir: 'e2e/manual',
  testMatch: /\.capture\.ts$/,
  timeout: 120_000,
  webServer: dev ? [dev] : [],
  // One locale and time zone, so a moment is written the same way on every machine.
  use: { ...base.use, locale: 'en-US', timezoneId: 'UTC' },
  projects: [{ name: 'manual', use: { baseURL: 'http://localhost:4173' } }],
})
