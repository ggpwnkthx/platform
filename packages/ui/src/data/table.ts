import {
  type Catalog,
  labelColumn,
  type Operator,
  columnMetadata,
  columnsOf,
  furtherReaches,
  operatorsOf,
  reachesOf,
  type Reads,
  type RelationReach,
  type TableColumn,
  tableColumns,
  tableOf,
} from '@platform/core'
import { labelOf, listedAsView } from '../app/names.ts'
import { useRead } from '../app/read.ts'
import type { Signed } from '../session/session.ts'
import type { Field, Input } from './records.ts'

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
  /** How the relations of the tables a filter reaches are reached in turn. */
  further: (schema: string, table: string) => Record<string, RelationReach>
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
    further: furtherReaches(signed.catalog),
    label: labelOf(signed, schema, table),
    // Rows are added to tables, not through their views, though PostgreSQL may allow it: a
    // view takes them only when it was written to, with a trigger INSTEAD OF the insert.
    mayInsert: !!info?.can_insert && !listedAsView(signed.catalog, info),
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
/** The readable columns the site reads as another type than their own, and the type. */
export const reads = (t: Table): Reads =>
  Object.fromEntries(readable(t).flatMap((c) => (c.read ? [[c.name, c.read]] : [])))
/**
 * The columns a table's rows may be searched by: the columns that hold text, and the
 * keys that point at a row. The names of the rows a table links to are searched through
 * the links themselves — a link is not a column, and PostgreSQL would refuse a search
 * that named one.
 */
export const searchableColumns = (columns: TableColumn[]) =>
  columns
    .filter((c) => c.column?.can_select && (['text', 'uuid'].includes(c.kind) || c.relation))
    .map((c) => c.name)
export const searchable = (t: Table) => searchableColumns(t.columns)

const inputs: Partial<Record<TableColumn['kind'], Input>> = {
  integer: 'number',
  number: 'number',
  boolean: 'boolean',
  date: 'date',
  moment: 'moment',
  time: 'time',
}

/**
 * A column as a filter asks of it: what may be asked, and what a value is written with —
 * the choices it is held to, or the input of what it holds. A key is written as words where
 * its rows are not picked.
 */
const fieldOf = (c: TableColumn): Field => ({
  name: c.name,
  label: c.label,
  operators: operatorsOf(c),
  ...(c.choices ? { choices: c.choices } : {}),
  ...(!c.relation && !c.link && inputs[c.kind] ? { input: inputs[c.kind] } : {}),
})

const reached = new WeakMap<Catalog, Map<string, Field[]>>()

/**
 * The columns of a table a relation reaches, as a filter asks of them: the one its rows
 * are named by first. Only the columns the reader may read are offered: naming one they
 * may not would have PostgreSQL refuse the whole read.
 *
 * A column of theirs may be a relation too, and reach a table in turn — its own, or one
 * already passed: tables point at each other in rings. So a table's columns are made once
 * and kept, and a ring comes back to the columns already made instead of making them
 * again without end. How far a condition follows them is the filter's to say.
 */
const fieldsOf = (catalog: Catalog, schema: string, table: string): Field[] => {
  const made = reached.get(catalog) ?? new Map<string, Field[]>()
  reached.set(catalog, made)
  const key = JSON.stringify([schema, table])
  const known = made.get(key)
  if (known) return known
  // Kept before it is filled: a relation that comes back here finds it.
  const fields: Field[] = []
  made.set(key, fields)
  const columns = tableColumns(catalog, schema, table).filter((c) => c.column?.can_select || c.link)
  const reaches = reachesOf(catalog, columns)
  const named = labelColumn(catalog, schema, table)
  fields.push(
    ...[...columns.filter((c) => c.name === named), ...columns.filter((c) => c.name !== named)].map(
      (c) => reaching(catalog, fieldOf(c), reaches[c.name])
    )
  )
  return fields
}

/**
 * A column with the rows it reaches, where it is a relation whose rows the reader may
 * read: what a picker offers them from, and the columns of theirs that may be asked of.
 * The rows are found by the key the relation points at, so a reader who may not read that
 * key is offered the relation's own keys alone.
 */
const reaching = (catalog: Catalog, field: Field, reach: RelationReach | undefined): Field => {
  if (!reach) return field
  const schema = reach.kind === 'column' ? reach.schema : reach.target_schema
  const table = reach.kind === 'column' ? reach.table : reach.target_table
  const key = reach.target_column ?? 'id'
  const readable = columnsOf(catalog, schema, table).some((c) => c.name === key && c.can_select)
  if (!readable) return field
  return {
    ...field,
    reach: {
      target: { schema, table, column: key },
      many: reach.kind !== 'column',
      fields: fieldsOf(catalog, schema, table),
    },
  }
}

/** The columns a table's rows may be filtered by, and how. */
export const filterFields = (t: Table, catalog: Catalog): Field[] =>
  t.columns
    .filter((c) => (c.column?.can_select || c.link) && c.views.filter !== 'hide')
    .map((c) => reaching(catalog, fieldOf(c), t.reaches[c.name]))

/** The columns a table's rows may be grouped by: few values each, as words. */
export const groupFields = (t: Table): Field[] =>
  t.columns
    .filter(
      (c) =>
        c.column?.can_select &&
        !c.system &&
        (c.choices || c.relation || ['boolean', 'text', 'date', 'integer'].includes(c.kind))
    )
    .map((c) => ({ name: c.name, label: c.label, operators: operatorsOf(c) }))

export const operatorWords: Record<Operator, string> = {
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
