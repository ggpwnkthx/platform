// One theme for the interface and the sign-in pages: the issuer's theme is written from the
// site's (theme/theme.ts) as the site's build writes it, and the issuer serves it.

import { afterAll, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type AuthThemeManifest, writeAuthTheme } from '@platform/ui/site-theme'
import { start, visit } from '../../../packages/auth/test/helpers.ts'

const site = join(import.meta.dir, '..')
const out = await writeAuthTheme(site, undefined, mkdtempSync(join(tmpdir(), 'campaigns-auth-')))
const written: AuthThemeManifest = JSON.parse(readFileSync(join(out, 'theme.json'), 'utf8'))
const idp = await start({
  frontend: {
    dir: join(site, 'auth'),
    themeDir: out,
    issuer: written.name,
    logoURL: written.logo,
    extra: { favicon: written.favicon },
  },
})
afterAll(() => {
  idp.stop()
  rmSync(out, { recursive: true, force: true })
})

test("the issuer's theme says the interface's name, mark and icon", () => {
  expect(written).toEqual({
    name: 'Campaigns',
    logo: 'theme/logo.svg',
    favicon: 'theme/favicon.svg',
  })
})

test("the sign-in pages are drawn in the interface's colours, type and corners", async () => {
  const css = await (await fetch(`${idp.issuer}/theme/styles.css`)).text()
  // ESQ orange, filled at the shade the interface fills with, and Roboto and Figtree.
  expect(css).toContain('--mantine-color-orange-6: #c24720')
  expect(css).toContain('--mantine-primary-color-filled: var(--mantine-color-orange-filled)')
  expect(css).toContain('--auth-accent: var(--mantine-primary-color-filled)')
  expect(css).toContain('"Roboto Variable"')
  expect(css).toContain('--mantine-radius-default: 0.5rem')
  // Every font the stylesheet names is served beside it.
  const fonts = [...css.matchAll(/url\("(files\/[^"]+)"\)/g)].map((m) => m[1]!)
  expect(fonts.some((font) => font.startsWith('files/figtree-'))).toBe(true)
  expect(fonts.some((font) => font.startsWith('files/roboto-'))).toBe(true)
  for (const font of new Set(fonts))
    expect((await fetch(`${idp.issuer}/theme/${font}`)).status).toBe(200)
  const logo = await (await fetch(`${idp.issuer}/theme/logo.svg`)).text()
  expect(logo).toContain('#f15a2b')
})

test('the pages name the theme, the mark and the icon', async () => {
  const authorize = `${idp.issuer}/auth?client_id=platform-console&redirect_uri=https%3A%2F%2Fapp.example.test%2F&response_type=code&scope=openid+email&code_challenge=x&code_challenge_method=S256`
  const first = await visit(authorize)
  const { html } = await visit(new URL(first.location, idp.issuer).href)
  expect(html).toContain('<title>Campaigns</title>')
  expect(html).toContain('/theme/styles.css')
  expect(html).toContain('<img class="theme-navbar__logo" src="/theme/logo.svg" alt="">')
  expect(html).toContain('<link rel="icon" href="/theme/favicon.svg">')
})
