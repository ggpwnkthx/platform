import { type ColumnSpec, dropTableStatement, tableStatements } from '@platform/core'
import { choices } from './fields.tsx'
import type { Kind } from './kinds.ts'

/**
 * A link to many: a table of its own that joins two tables, made in one step. The two keys
 * are unique together, and that is what makes a link a link and not a copy.
 */
export interface LinkRow {
  /** The table that holds the two keys. */
  table: string
  /** The table on the other side. */
  other: string
  /** The column of the join that points at the other table. */
  column: string
}

export const links: Kind<LinkRow> = {
  name: 'links',
  noun: 'join table',
  title: 'Links',
  note: 'A many-to-many relationship is a join table: a key to each side, unique together.',
  empty: 'No join table links this table to another.',
  async read(_db, where, ctx) {
    return ctx.catalog.joins
      .filter((join) => join.schema === where.schema)
      .map((join) => {
        const left = join.left.target_table
        const right = join.right.target_table
        const here = left === where.table ? 'left' : 'right'
        return {
          table: join.table,
          other: here === 'left' ? right : left,
          column: here === 'left' ? join.right.column : join.left.column,
        }
      })
      .filter((one) => one.other !== where.table)
  },
  key: (row) => row.table,
  columns: [
    { source: 'other', label: 'References' },
    { source: 'table', label: 'Through' },
    { source: 'column', label: 'By' },
  ],
  fields: (ctx) => {
    const tables = ctx.catalog.tables
      .filter((one) => one.schema === ctx.where.schema && !one.system)
      .map((one) => [one.name, one.name] as const)
    return [
      { name: 'other', label: 'Referenced table', kind: 'chooser', choices: tables },
      { name: 'name', label: 'Join table name (empty: named after both)', kind: 'text' },
    ]
  },
  may: (where, ctx) =>
    !!ctx.catalog.schemas.find((schema) => schema.name === where.schema)?.can_create,
  defaults: () => ({ other: '', name: '' }),
  create: (form, where) => {
    const other = String(form.other ?? '').trim()
    if (!other) throw new Error('Choose the referenced table.')
    const table = where.table ?? ''
    const name = String(form.name ?? '').trim() || `${table}_${other}`
    const right = other === table ? `other_${other}` : other
    const key = (column: string, relation: string): ColumnSpec => ({
      name: column,
      type: 'relation',
      relation,
      required: true,
      onDelete: 'cascade',
    })
    return tableStatements(
      where.schema,
      name,
      '',
      [key(table, table), key(right, other)],
      [[table, right]]
    )
  },
  remove: (row, where) => [dropTableStatement(where.schema, row.table)],
}

/** The words of a link, for the pane and the page. */
export const linkWords = choices('link', 'join table')
