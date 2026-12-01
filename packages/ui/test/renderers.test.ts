import { describe, expect, test } from 'bun:test'
import type { TableColumn } from '@platform/core'
import { registerRenderers, rendererFor, rendererOf } from '../src/data/renderers.ts'

/** A column as the interface meets it, with the renderers its metadata names. */
const column = (renderers: TableColumn['renderers'] = {}): TableColumn =>
  ({
    name: 'value',
    label: 'Value',
    column: null,
    kind: 'text',
    choices: null,
    system: false,
    computed: false,
    views: { list: 'show', row: 'show', filter: 'show' },
    renderers,
  }) as TableColumn

describe('the renderers a site gives the interface', () => {
  test('a renderer is asked for by name, and the site has it', () => {
    registerRenderers({ shout: ({ value }) => String(value).toUpperCase() })
    expect(rendererFor('shout')?.({ value: 'a', column: column(), row: {}, options: {} })).toBe('A')
    expect(rendererFor('never heard of it')).toBeUndefined()
  })

  test('a column that names a renderer is drawn by it, with what it says of it', () => {
    registerRenderers({ count: ({ options }) => String(options.by) })
    const named = rendererOf(column({ list: { renderer: 'count', options: { by: 3 } } }), 'list')
    expect(named?.choice.options).toEqual({ by: 3 })
    expect(
      named?.renderer({ value: 1, column: column(), row: {}, options: named.choice.options })
    ).toBe('3')
  })

  test('a renderer the site does not have is not an error: the value is drawn as it always was', () => {
    expect(
      rendererOf(column({ list: { renderer: 'nobody has this', options: {} } }), 'list')
    ).toBeUndefined()
    expect(
      rendererOf(column({ row: { renderer: 'nobody has this', options: {} } }), 'list')
    ).toBeUndefined()
    expect(rendererOf(column(), 'list')).toBeUndefined()
  })
})
