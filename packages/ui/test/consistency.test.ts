import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * The interface is consistent by construction: a page is made of kit components, and
 * nothing may write itself out of the rules. These are the ways a rule might be silenced,
 * and none of them may be here.
 */
const root = join(import.meta.dirname, '../src')
const kit = join(root, 'kit')

/** Every file of the interface, and the kit's own beside them. */
function files(dir: string): { path: string; text: string }[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return files(path)
    if (!/\.(ts|tsx)$/.test(entry.name)) return []
    return [{ path, text: readFileSync(path, 'utf8') }]
  })
}

const own = files(root)

describe('the rules are not silenced', () => {
  test('no rule of the lint plugins is turned off by a comment', () => {
    const silenced = own
      .filter(({ text }) => /biome-ignore\s+lint\/plugin/.test(text))
      .map(({ path }) => path.replace(root, 'packages/ui/src'))
    expect(silenced).toEqual([])
  })

  test('no type is silenced by a comment', () => {
    const silenced = own
      .filter(({ text }) => /@ts-(ignore|expect-error)/.test(text))
      .map(({ path }) => path.replace(root, 'packages/ui/src'))
    expect(silenced).toEqual([])
  })

  test('no JSX pragma is written outside the kit', () => {
    const pragma = own
      .filter(({ path }) => !path.startsWith(kit))
      .filter(({ text }) => /@jsxImportSource/.test(text))
      .map(({ path }) => path.replace(root, 'packages/ui/src'))
    expect(pragma).toEqual([])
  })

  test('the kit is the only place that may draw an element', () => {
    // The runtime outside the kit has no intrinsic elements: a page that draws one does
    // not compile. This is that rule, seen from here.
    const runtime = own.find(({ path }) => path.endsWith('jsx-runtime.ts'))
    expect(runtime?.text).toContain('IntrinsicElements')
    expect(runtime?.text).toMatch(/interface IntrinsicElements \{\}/)
  })

  test('no file of the interface is over the two hundred lines a file may hold', () => {
    const long = own
      .map(({ path, text }) => ({ path, lines: text.split('\n').length - 1 }))
      .filter(({ lines }) => lines > 200)
      .map(({ path, lines }) => `${path.replace(root, 'packages/ui/src')}: ${lines}`)
    expect(long).toEqual([])
  })
})
