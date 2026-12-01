import { expect, test } from 'bun:test'
import { primaryColor } from '@platform/ui/testing'

test('the theme in TypeScript and the theme in CSS name the same primary colour', async () => {
  const css = await Bun.file(new URL('../src/theme.css', import.meta.url)).text()
  expect(css).toContain(`--mantine-primary-color-filled: var(--mantine-color-${primaryColor}-7)`)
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
