import { describe, expect, test } from 'bun:test'
import type { Kind, TableColumn } from '@platform/core'
import { rowForm } from '../src/data/rowForm.ts'
import type { Table } from '../src/data/table.ts'

/** A table with one column of each kind PostgreSQL holds. */
const kinds: Kind[] = [
  'text',
  'integer',
  'number',
  'boolean',
  'date',
  'time',
  'moment',
  'uuid',
  'json',
  'other',
]
const columns: TableColumn[] = kinds.map((kind) => ({
  name: kind,
  label: kind,
  column: {
    name: kind,
    type: kind === 'json' ? 'jsonb' : kind,
    can_select: true,
    can_update: true,
    can_insert: true,
    required: false,
  },
  kind,
  choices: null,
  system: false,
  computed: false,
  views: { list: 'show', row: 'show', filter: 'show' },
  renderers: {},
})) as TableColumn[]

const table: Table = {
  schema: 's',
  table: 't',
  columns,
  reaches: {},
  label: null,
  mayInsert: true,
  mayUpdate: true,
  mayDelete: true,
  keepsVersions: false,
  mayLink: {},
  further: () => ({}),
}

/** The type a field says, if it says one: a field of a form must have a type. */
const typeOf = (field: unknown): unknown =>
  typeof field === 'object' && field !== null && 'type' in field
    ? (field as { type?: unknown }).type
    : undefined

describe('a row’s form', () => {
  test('every field has a type, for every kind of column: a field without one is not drawn', () => {
    const form = rowForm(table, false)
    const without: string[] = []
    for (const [name, field] of Object.entries(form.schema.properties ?? {})) {
      if (typeof typeOf(field) !== 'string') without.push(name)
    }
    expect(without).toEqual([])
  })

  test('a JSON column is drawn by the JSON editor, and the document is kept as it is', () => {
    const form = rowForm(table, false)
    expect(form.uiSchema.json?.['ui:widget']).toBe('json')
    expect(typeOf(form.schema.properties?.json)).toBe('string')
  })
})
