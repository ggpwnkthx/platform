import {
  columnMetadata,
  type Filter,
  reachesOf,
  type RelationReach,
  type TableColumn,
  tableColumns,
  tableOf,
} from '@platform/core'
import { labelOf } from '../app/names.ts'
import { useRead } from '../app/read.ts'
import type { Signed } from '../session/session.ts'

export type Row = Record<string, unknown>

/** A table as the data pages meet it: its columns, how its relations reach, its name column. */
export interface Table {
  schema: string
  table: string
  columns: TableColumn[]
  reaches: Record<string, RelationReach>
  label: string | null
  mayInsert: boolean
  mayUpdate: boolean
  mayDelete: boolean
  /** Whether the platform keeps the versions of its rows. */
  keepsVersions: boolean
  /** The links the reader may write: they hold INSERT and DELETE on the join table. */
  mayLink: Record<string, boolean>
}

export async function readTable(signed: Signed, schema: string, table: string): Promise<Table> {
  const said = await columnMetadata(signed.db, schema, table)
  const columns = tableColumns(signed.catalog, schema, table, said, signed.presentations)
  const info = tableOf(signed.catalog, schema, table)
  return {
    schema,
    table,
    columns,
    reaches: reachesOf(signed.catalog, columns),
    label: labelOf(signed, schema, table),
    mayInsert: !!info?.can_insert,
    mayUpdate: !!info?.can_update,
    mayDelete: !!info?.can_delete,
    keepsVersions: !!info?.keeps_versions,
    mayLink: Object.fromEntries(
      columns.flatMap((c) => {
        if (c.link?.kind !== 'links') return []
        const join = tableOf(signed.catalog, c.link.path.schema, c.link.path.table)
        return [[c.name, !!join?.can_insert && !!join?.can_delete]]
      })
    ),
  }
}
export const useTable = (schema: string, table: string) =>
  useRead(['table', schema, table], (s) => readTable(s, schema, table))

/** The columns that may be read: a column the reader may not SELECT is never named. */
export const readable = (t: Table) => t.columns.filter((c) => c.column?.can_select)
export const searchable = (t: Table) => [
  ...readable(t)
    .filter((c) => ['text', 'uuid'].includes(c.kind) || c.relation)
    .map((c) => c.name),
  ...t.columns.filter((c) => c.link && t.reaches[c.name]?.label).map((c) => c.name),
]

/** The operators a column offers in a filter. */
export function operatorsOf(column: TableColumn): string[] {
  if (column.link) return ['has_any', 'has_none', 'has_all']
  const base = ['eq', 'neq', 'is_null', 'not_null']
  if (column.relation || column.kind === 'uuid' || column.kind === 'boolean') return base
  if (column.choices) return [...base, 'in', 'not_in']
  if (['integer', 'number', 'date', 'moment', 'time'].includes(column.kind))
    return [...base, 'gt', 'gte', 'lt', 'lte']
  return [...base, 'contains', 'starts_with', 'ends_with', 'matches']
}
export const operatorWords: Record<string, string> = {
  eq: 'is',
  neq: 'is not',
  contains: 'contains',
  starts_with: 'starts with',
  ends_with: 'ends with',
  matches: 'matches words',
  gt: 'is more than',
  gte: 'is at least',
  lt: 'is less than',
  lte: 'is at most',
  in: 'is one of',
  not_in: 'is none of',
  is_null: 'is empty',
  not_null: 'is not empty',
  has_any: 'has any of',
  has_none: 'has none of',
  has_all: 'has all of',
}
export const emptyFilter: Filter = { groups: [] }
