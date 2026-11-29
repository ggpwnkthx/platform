import {
  type MetadataRow,
  type MetadataTarget,
  itemMetadata,
  metadataRemoval,
  metadataStatement,
} from '@platform/core'
import { choices } from './fields.tsx'
import type { Kind } from './kinds.ts'

/**
 * What an item says of itself: its display name, its icon, its colour, and anything else
 * its owner says of it. PostgreSQL holds the rows of the model; these are the sayings the
 * owner keeps beside them, and each one is read by the interface and by no one else.
 */
export interface MetadataRowOf {
  /** The item the saying is of: the table, or one of its columns. */
  item: string
  /** The saying's own name: display_name, icon, color, or the owner's own. */
  key: string
  /** What was said, as it was said. */
  value: unknown
  /** The place of the saying, as PostgreSQL holds it. */
  scope: string
}

/** The keys the platform reads, and the ones the owner may keep beside them. */
export const knownKeys = ['display_name', 'icon', 'color', 'display_column', 'views', 'renderers']

/** What was said, as the value it is written as: a document, or the text of one. */
const said = (value: unknown) => {
  const text = String(value ?? '').trim()
  if (!text) return null
  try {
    return JSON.parse(text) as unknown
  } catch {
    return text
  }
}

export const metadata: Kind<MetadataRowOf> = {
  name: 'metadata',
  noun: 'saying',
  title: 'Metadata',
  note: 'What the owner says of an item: its display name, its icon, its colour, and anything else. The rows are PostgreSQL’s own, and the interface reads them.',
  empty: 'Nothing is said of this table.',
  async read(db, where) {
    const rows = await itemMetadata(db, where.schema, where.table)
    return rows.map((row: MetadataRow) => ({
      item: row.column_name ?? row.table_name ?? where.schema,
      key: row.key,
      value: row.value,
      scope: row.scope,
    }))
  },
  key: (row) => `${row.item}.${row.key}`,
  columns: [
    { source: 'item', label: 'Of' },
    { source: 'key', label: 'Saying' },
    { source: 'value', label: 'What was said' },
  ],
  fields: (ctx) => {
    const items = ctx.where.table
      ? [
          [ctx.where.table, ctx.where.table] as const,
          ...ctx.catalog.columns
            .filter((one) => one.schema === ctx.where.schema && one.table === ctx.where.table)
            .map((one) => [one.name, one.name] as const),
        ]
      : ([[ctx.where.schema, ctx.where.schema]] as const)
    return [
      { name: 'item', label: 'Of', kind: 'chooser', choices: items },
      {
        name: 'key',
        label: 'Saying',
        kind: 'choice',
        choices: choices(...knownKeys),
      },
      { name: 'value', label: 'What was said', kind: 'long' },
    ]
  },
  may: (where, ctx) =>
    !!ctx.catalog.tables.find(
      (table) => table.schema === where.schema && table.name === where.table
    )?.can_alter,
  defaults: (_where, row) => ({
    item: row?.item ?? '',
    key: row?.key ?? 'display_name',
    value: row?.value === null || row?.value === undefined ? '' : String(row.value),
  }),
  create: (form, where) => {
    const target = targetOf(form, where)
    const key = String(form.key ?? '').trim()
    if (!key) throw new Error('Name the saying.')
    const value = said(form.value)
    return [metadataStatement(target, key, value)]
  },
  update: (form, where) => {
    const target = targetOf(form, where)
    const key = String(form.key ?? '').trim()
    if (!key) throw new Error('Name the saying.')
    const value = said(form.value)
    // A saying that is taken away is a null: the key goes, and what it said goes with it.
    if (value === null) return [metadataRemoval(target, key)]
    return [metadataStatement(target, key, value)]
  },
  remove: (row, where) => [
    metadataRemoval(targetOf({ item: row.item, key: row.key }, where), row.key),
  ],
}

/** The place of a saying: the table, the column of it, or the schema itself. */
function targetOf(
  form: Record<string, unknown>,
  where: { schema: string; table?: string }
): MetadataTarget {
  const item = String(form.item ?? '').trim()
  if (!where.table) return { scope: 'schema', schema: where.schema, table: null, column: null }
  if (!item || item === where.table)
    return { scope: 'table', schema: where.schema, table: where.table, column: null }
  return { scope: 'column', schema: where.schema, table: where.table, column: item }
}
