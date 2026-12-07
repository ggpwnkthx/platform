// One look for the interface and the sign-in page: the site's build builds the sign-in page
// from the interface's components in the site's theme (theme/index.ts), with its words
// (sign-in/sign-in.tsx), and the site serves it as a document of its own. The issuer sends
// the browser there and is asked for the state of the page.

import { afterAll, expect, test } from 'bun:test'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildSignIn } from '@platform/ui/vite'

const site = join(import.meta.dir, '..')
const out = await buildSignIn(site, mkdtempSync(join(tmpdir(), 'campaigns-sign-in-')))
afterAll(() => rmSync(out, { recursive: true, force: true }))

test('the sign-in page is the site’s own document, with the site’s files beside it', async () => {
  const html = readFileSync(join(out, 'index.html'), 'utf8')
  expect(html).toContain('<title>Campaigns</title>')
  // The page is drawn by the browser: the state is asked of the issuer, not written in it.
  expect(html).not.toContain('id="sign-in-state"')
  const files = [...html.matchAll(/(?:src|href)="\.\/([^"]+)"/g)].map((m) => m[1]!)
  expect(files.some((file) => /^assets\/sign-in-.*\.js$/.test(file))).toBe(true)
  for (const file of files) expect(existsSync(join(out, file))).toBe(true)
  // The page reads the configuration at its own base, which is this folder: it is written
  // beside the page, for the site's own is a folder up.
  expect(JSON.parse(readFileSync(join(out, 'config.json'), 'utf8'))).toMatchObject({
    issuer: expect.any(String),
    relay: expect.any(String),
  })
})

test("they are drawn in the interface's colours and type, with the site's words", () => {
  const assets = join(out, 'assets')
  const read = (pattern: RegExp) => {
    const name = [...new Bun.Glob('*').scanSync(assets)].find((file) => pattern.test(file))!
    return readFileSync(join(assets, name), 'utf8')
  }
  const css = read(/^sign-in-.*\.css$/)
  // ESQ orange, filled at the shade the interface fills with, and Roboto and Figtree.
  expect(css).toContain('--mantine-color-orange-6:#c24720')
  expect(css).toContain('--mantine-primary-color-filled:var(--mantine-color-orange-filled)')
  expect(css).toContain('Roboto Variable')
  expect(css).toMatch(/figtree-latin-wght-normal-[^)]+\.woff2/)
  const script = read(/^sign-in-.*\.js$/)
  expect(script).toContain('Plan, buy and measure campaigns for every tenant.')
  expect(script).toContain('mailto:help@example.com')
})
