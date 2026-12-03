import { expect, test } from 'bun:test'
import type { MantineColorsTuple } from '@mantine/core'
import { mantineThemeOf, themeCss } from '@platform/ui/testing'
import { defineTheme } from '@platform/ui/theme'

test("the theme's variables name the primary colour the components are given", () => {
  expect(mantineThemeOf().primaryColor).toBe('indigo')
  expect(themeCss()).toContain('--mantine-primary-color-filled: var(--mantine-color-indigo-filled)')
  expect(themeCss()).toContain('--mantine-color-indigo-filled: var(--mantine-color-indigo-7)')
})

test("a site's theme is laid over the platform's, and its colours become variables", () => {
  const brand = Array.from(
    { length: 10 },
    (_, at) => `#00000${at}`
  ) as unknown as MantineColorsTuple
  const site = defineTheme({ mantine: { colors: { brand }, primaryColor: 'brand' } })
  const theme = mantineThemeOf(site)
  expect(theme.primaryColor).toBe('brand')
  // What the site leaves out is the platform's.
  expect(theme.fontFamily).toBe(mantineThemeOf().fontFamily)
  expect(theme.components?.Modal).toBeDefined()
  const css = themeCss(site)
  expect(css).toContain('--mantine-color-brand-7: #000007')
  expect(css).toContain('--mantine-primary-color-filled: var(--mantine-color-brand-filled)')
})

test('a primary colour that is not one of the colours is refused at build time', () => {
  expect(() => themeCss({ mantine: { primaryColor: 'nowhere' } })).toThrow()
})

test('the hand-written rules name the primary colour, never a colour of their own', async () => {
  const css = await Bun.file(new URL('../src/theme.css', import.meta.url)).text()
  expect(css).not.toMatch(/--mantine-color-(indigo|blue|violet)-/)
})

test('the stylesheet carries the light scheme and the dark one', () => {
  const css = themeCss()
  // The light scheme is the ground, and the dark one is laid over it when the page says so.
  expect(css).toContain(':root {')
  expect(css).toContain('color-scheme: light;')
  expect(css).toContain('--mantine-color-body: #fff;')
  expect(css).toContain(":root[data-mantine-color-scheme='dark'] {")
  expect(css).toContain('--mantine-color-body: var(--mantine-color-dark-7);')
  expect(css).toContain('color-scheme: dark;')
  // And the dark one is laid over it when the reader's system asks for it, and the page has
  // not said otherwise: the page's own script has not run yet.
  expect(css).toContain('@media (prefers-color-scheme: dark) {')
  expect(css).toContain(":root:not([data-mantine-color-scheme='light']) {")
})

test("the platform's tokens are the same in both schemes, and the dark ones are dark", () => {
  const css = themeCss()
  expect(css).toContain('--platform-border: var(--mantine-color-gray-3);')
  expect(css).toContain('--platform-border: var(--mantine-color-dark-4);')
  expect(css).toContain('--platform-chosen: var(--mantine-primary-color-1);')
  expect(css).toContain('--platform-chosen: color-mix(')
})

test("the hand-written rules name the platform's tokens, not a colour of one scheme", async () => {
  const css = await Bun.file(new URL('../src/theme.css', import.meta.url)).text()
  // A colour of Mantine's palette is of one scheme; a token is of both.
  expect(css).not.toMatch(/--mantine-color-(gray|dark|yellow|red)-\d/)
  expect(css).toContain('var(--platform-border)')
})

test('the consistency rules are in force and cannot be silenced', async () => {
  const biome = await Bun.file(new URL('../../../biome.json', import.meta.url)).json()
  const plugins = (biome.plugins as { path: string }[]).map((p) => p.path)
  expect(plugins).toEqual([
    './packages/ui/rules/no-styling-props.grit',
    './packages/ui/rules/no-intrinsic-elements.grit',
  ])
  for await (const file of new Bun.Glob('**/*.{ts,tsx}').scan({
    cwd: new URL('../src', import.meta.url).pathname,
  })) {
    const text = await Bun.file(new URL(`../src/${file}`, import.meta.url)).text()
    expect(text.includes('biome-ignore plugin')).toBe(false)
  }
})
