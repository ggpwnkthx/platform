// One look for the interface and the sign-in pages: the site's build builds the issuer's
// pages from the interface's components in the site's theme (theme/theme.ts), with its
// words (sign-in/sign-in.tsx), and the issuer serves them.

import { afterAll, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildSignIn } from '@platform/ui/vite'
import { start, visit } from '../../../packages/auth/test/helpers.ts'

const site = join(import.meta.dir, '..')
const out = await buildSignIn(site, mkdtempSync(join(tmpdir(), 'campaigns-sign-in-')))
const idp = await start({ frontend: { dir: out, extra: { site: 'https://app.example.test' } } })
afterAll(() => {
  idp.stop()
  rmSync(out, { recursive: true, force: true })
})

test("the pages are the site's build, and every file they name is served", async () => {
  const authorize = `${idp.issuer}/auth?client_id=platform-console&redirect_uri=https%3A%2F%2Fapp.example.test%2F&response_type=code&scope=openid+email&code_challenge=x&code_challenge_method=S256`
  const first = await visit(authorize)
  const { html } = await visit(new URL(first.location, idp.issuer).href)
  expect(html).toContain('<title>Campaigns</title>')
  expect(html).toContain('<base href="/">')
  expect(html).toContain('id="sign-in-state"')
  const files = [...html.matchAll(/(?:src|href)="\.\/([^"]+)"/g)].map((m) => m[1]!)
  expect(files.some((file) => /^assets\/sign-in-.*\.js$/.test(file))).toBe(true)
  for (const file of files) expect((await fetch(`${idp.issuer}/${file}`)).status).toBe(200)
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
