import { dropOf, renameOf } from '@platform/core'
import type { Kind } from './kinds.ts'

/** A type of the schema: what it is, and the name PostgreSQL calls it by. */
export interface TypeRow {
  name: string
  kind: string
  label: string
}

export const types: Kind<TypeRow> = {
  name: 'types',
  noun: 'type',
  title: 'Types',
  note: 'The types this schema holds. Each is read the same way: the rows of a type, and a row of its own.',
  empty: 'This schema holds no type that you may see.',
  async read(_db, where, ctx) {
    return ctx.catalog.types
      .filter((type) => type.schema === where.schema)
      .map((type) => ({ name: type.bare, kind: type.kind, label: type.label }))
  },
  key: (row) => row.name,
  columns: [
    { source: 'name', label: 'Type' },
    { source: 'kind', label: 'Kind' },
  ],
  fields: [{ name: 'name', label: 'Name', kind: 'text' }],
  update: (form, where, row) => {
    const name = String(form.name ?? '').trim()
    if (!name) throw new Error('Name it.')
    if (name === row.name) return []
    return [renameOf({ kind: 'type', schema: where.schema, name: row.name }, name)]
  },
  remove: (row, where) => [
    dropOf({ kind: 'type', schema: where.schema, name: row.name }, { ifExists: true }),
  ],
}
