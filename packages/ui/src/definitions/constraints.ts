import {
  type IndexDefinition,
  constraintsOf,
  dropConstraintStatement,
  dropIndexStatement,
  renameConstraintStatement,
  renameIndexStatement,
} from '@platform/core'
import type { Kind } from './kinds.ts'

/** The constraints and indexes of a table. */
export interface ConstraintRow {
  name: string
  type: string
  definition: string
  index: boolean
  validated: boolean
}

export const constraints: Kind<ConstraintRow> = {
  name: 'constraints',
  noun: 'constraint or index',
  title: 'Constraints and indexes',
  note: 'The constraints and indexes PostgreSQL holds the table to.',
  empty: 'This table holds no key and no rule.',
  async read(db, where, ctx) {
    const held = constraintsOf(ctx.catalog, where.schema, where.table ?? '')
    const indexes = await db.query<IndexDefinition>(
      `SELECT indexname AS name, indexdef AS definition FROM pg_indexes
        WHERE schemaname = $1 AND tablename = $2 ORDER BY indexname`,
      [where.schema, where.table]
    )
    return [
      ...held.map((constraint) => ({
        name: constraint.name,
        type: constraint.type,
        definition: constraint.definition,
        index: false,
        validated: constraint.validated ?? true,
      })),
      ...indexes.rows.map((index: IndexDefinition) => ({
        name: index.name,
        type: 'i',
        definition: index.definition,
        index: true,
        validated: true,
      })),
    ]
  },
  key: (row) => row.name,
  columns: [
    { source: 'name', label: 'Name' },
    { source: 'type', label: 'Kind' },
    { source: 'definition', label: 'Definition' },
  ],
  fields: [{ name: 'name', label: 'Name', kind: 'text' }],
  update: (form, where, row) => {
    const name = String(form.name ?? '').trim()
    if (!name) throw new Error('Name it.')
    const out: string[] = []
    if (name !== row.name)
      out.push(
        row.index
          ? renameIndexStatement(where.schema, row.name, name)
          : renameConstraintStatement(where.schema, where.table ?? '', row.name, name)
      )
    return out
  },
  remove: (row, where) => [
    row.index
      ? dropIndexStatement(where.schema, row.name)
      : dropConstraintStatement(where.schema, where.table ?? '', row.name),
  ],
}
