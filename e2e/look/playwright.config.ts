import { defineConfig } from '@playwright/test'
import base from '../playwright.config.ts'

/**
 * The look of the interface: the pages of the development site, drawn in both schemes and
 * compared with the images kept beside the spec (`look.spec.ts-snapshots`). `bun run look`
 * fails on a difference, so a change in the look that no test names is seen;
 * `bun run look:update` keeps a change that is meant. It is not part of `bun run check`: it
 * is a look, and a look is for a person to judge.
 */
const servers = Array.isArray(base.webServer) ? base.webServer : [base.webServer]
const dev = servers.find((server) => server?.url?.includes(':4173'))
export default defineConfig({
  ...base,
  testDir: '.',
  webServer: [dev].filter((server) => server !== undefined),
  // The images are named for what they show, and not for the machine that drew them.
  snapshotPathTemplate: '{testDir}/{testFilePath}-snapshots/{arg}{ext}',
  projects: [{ name: 'look', use: { baseURL: 'http://localhost:4173' } }],
})
