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

test('the measures of the frame are variables of the theme, and of neither scheme', () => {
  const css = themeCss()
  expect(css).toContain('--platform-header-height: 3.5rem;')
  expect(css).toContain('--platform-pane-width: 16.25rem;')
  // A corner and a size of type are the theme's own scale, so a site's reach them.
  expect(css).toContain('--platform-radius-card: var(--mantine-radius-md);')
  expect(css).toContain('--platform-text-fine: var(--mantine-font-size-xs);')
  // Written once, in the ground: a measure is the same in the light scheme and the dark one.
  expect(css.match(/--platform-header-height/g)).toHaveLength(1)
})

test('the hand-written rules hold no corner, shadow or size of type of their own', async () => {
  const css = await Bun.file(new URL('../src/theme.css', import.meta.url)).text()
  // A corner, a lift or a size of type written here would be one a site's theme cannot reach.
  expect(css).not.toMatch(/border-radius:\s*[1-9]/)
  expect(css).not.toMatch(/font-size:\s*\d/)
  expect(css).not.toMatch(/rgba\(/)
  expect(css).toContain('var(--platform-radius-card)')
  expect(css).toContain('var(--platform-shadow-card)')
  expect(css).toContain('var(--platform-header-height)')
})

test('no page paints a ground of one scheme', async () => {
  // `bg="yellow.0"` is the light scheme's ground, whatever scheme the page is drawn in: a
  // token (`--platform-staged`, `--platform-surface`) is of both.
  for await (const file of new Bun.Glob('**/*.tsx').scan({
    cwd: new URL('../src', import.meta.url).pathname,
  })) {
    const text = await Bun.file(new URL(`../src/${file}`, import.meta.url)).text()
    expect(text, file).not.toMatch(/\bbg="[a-z]+\.\d"/)
  }
})

test('the states and the dialogs are drawn by src/ui alone', async () => {
  // A wait, a dialog or a drawer drawn by a page would close on Escape by Mantine's own
  // rule and not by the one that closes what is on top (`ui/layers.ts`).
  for await (const file of new Bun.Glob('**/*.tsx').scan({
    cwd: new URL('../src', import.meta.url).pathname,
  })) {
    if (file.startsWith('ui/')) continue
    const text = await Bun.file(new URL(`../src/${file}`, import.meta.url)).text()
    expect(text, file).not.toMatch(/\b(Loader|Modal|Drawer)\b/)
  }
})

/** The elements a file draws, each with the attributes written on it. */
function elements(text: string) {
  const drawn: { name: string; attrs: string }[] = []
  for (const open of text.matchAll(/<([A-Z][\w.]*)/g)) {
    // The attributes end at the `>` outside of a brace, and what a brace holds — an arrow
    // function, an element of its own — is not an attribute of this one.
    let depth = 0
    let attrs = ''
    for (let at = open.index! + open[0].length; at < text.length; at++) {
      const char = text[at]
      if (char === '{') depth++
      else if (char === '}') depth--
      else if (char === '>' && depth === 0) break
      else if (depth === 0) attrs += char
    }
    drawn.push({ name: open[1]!, attrs })
  }
  return drawn
}

test('no page decides what the theme or a control of src/ui already decides', async () => {
  // The theme's defaults (`theme.ts`) and the controls of `src/ui/controls.tsx` say how a
  // badge, an icon button, a close button and the buttons and inputs of a list look. A page
  // says what is done, and which of them does it.
  const decided: Record<string, RegExp> = {
    Button: /\b(size|color="red")=/,
    ButtonTo: /\bsize=/,
    Badge: /\bvariant="light"/,
    ActionIcon: /\b(variant="subtle"|color="red")=/,
    CloseButton: /\bsize=/,
    TextInput: /\bsize=/,
    Select: /\bsize=/,
    Checkbox: /\bsize=/,
    Switch: /\bsize=/,
    SegmentedControl: /\bsize=/,
    // And the controls of `src/ui/controls.tsx` are not told again what they already are.
    ToolButton: /\b(size="xs"|variant="default")/,
    ToolButtonTo: /\b(size="xs"|variant="default")/,
    DangerButton: /\b(color="red"|variant="light")/,
    DangerIcon: /\bcolor="red"/,
  }
  for await (const file of new Bun.Glob('**/*.tsx').scan({
    cwd: new URL('../src', import.meta.url).pathname,
  })) {
    if (file.startsWith('ui/')) continue
    const text = await Bun.file(new URL(`../src/${file}`, import.meta.url)).text()
    for (const { name, attrs } of elements(text)) {
      const rule = decided[name]
      if (rule) expect(attrs, `${file}: <${name}>`).not.toMatch(rule)
    }
  }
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
