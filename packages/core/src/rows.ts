import { ident } from './sql/kit.ts'
import { sql } from 'kysely'
import type { Db } from './db.ts'
import { k } from './rows/k.ts'
import { run } from './rows/query.ts'
import { predicate } from './rows/conditions.ts'
import type { Filter, RelationReach } from './rows/query.ts'

export {
  countLinked,
  insertRowWithLinks,
  insertWithLinksStatement,
  linkedRows,
  setLinks,
} from './rows/links.ts'
export { linkedRowsOf } from './rows/page-links.ts'
export { findRows, namesOf } from './rows/names.ts'

export interface RowQuery {
  schema: string
  table: string
  columns: string[]
  /** The columns read as another type than their own, and the type: `{ boundary: 'jsonb' }`. */
  read?: Reads
  searchable?: string[]
  filter?: Filter
  /** How each relation of the table is reached, for the conditions that cross one. */
  reaches?: Record<string, RelationReach>
  search?: string
  /** The group whose rows are read: the column, and the key of the group. */
  group?: { column: string; key: string }
  /** Column names; a leading `-` sorts descending. */
  sort?: string[]
  limit: number
  offset?: number
}
/** The columns a read names as another type than their own, and the type each is read as. */
export type Reads = Record<string, string>

/**
 * The columns a read names: each as it is, or cast to the type it is read as, under its own
 * name. The type is named as the catalog names it, and quoted as a name is.
 */
const selection = (columns: string[], read: Reads = {}) =>
  columns.map((column) => {
    const type = read[column]
    return type
      ? sql`cast(${sql.ref(column)} as ${sql.raw(ident(...type.split('.')))})`.as(column)
      : column
  })

/** A page of rows and the count of rows the same predicate allows under row security. */
export async function selectRows(db: Db, q: RowQuery) {
  const where = predicate({
    filter: q.filter ?? { groups: [] },
    search: q.search ?? '',
    searchable: q.searchable ?? [],
    base: { schema: q.schema, table: q.table },
    reaches: q.reaches ?? {},
    group: q.group,
  })
  let page = k
    .withSchema(q.schema)
    .selectFrom(q.table)
    .select(selection(q.columns, q.read))
    .where(where)
  for (const name of q.sort ?? [])
    page = page.orderBy(name.replace(/^-/, ''), (o) =>
      (name.startsWith('-') ? o.desc() : o.asc()).nullsLast()
    )
  const rows = await run(db, page.limit(q.limit).offset(q.offset ?? 0))
  const counted = await run<{ total: number }>(
    db,
    k
      .withSchema(q.schema)
      .selectFrom(q.table)
      .select(sql<number>`count(*)::int`.as('total'))
      .where(where)
  )
  return { rows: rows.rows, total: counted.rows[0]?.total ?? 0 }
}

export async function selectRow(
  db: Db,
  schema: string,
  table: string,
  columns: string[],
  id: string,
  read?: Reads
) {
  const found = await run(
    db,
    k.withSchema(schema).selectFrom(table).select(selection(columns, read)).where('id', '=', id)
  )
  return found.rows[0] ?? null
}

/** Rows by their keys, with the columns the reader names: those they may read. */
export async function rowsById(
  db: Db,
  schema: string,
  table: string,
  columns: string[],
  ids: string[],
  read?: Reads
) {
  if (!ids.length) return []
  const found = await run(
    db,
    k.withSchema(schema).selectFrom(table).select(selection(columns, read)).where('id', 'in', ids)
  )
  return found.rows
}

/**
 * The statement that writes a row, and the values it holds. What is shown before it runs is
 * what runs: the statement with its placeholders, and the values listed under it.
 *
 * The statement is in the platform's own voice, not the builder's: a keyword is a keyword.
 */
export interface SqlStatement {
  sql: string
  parameters?: readonly unknown[]
}

export interface Statement extends SqlStatement {
  parameters: readonly unknown[]
}

export { insertStatement } from './rows/insert.ts'

export function updateStatement(
  schema: string,
  table: string,
  key: string,
  values: object,
  version?: number | string
): Statement {
  const held = Object.entries(values)
  const parameters: unknown[] = held.map(([, value]) => value)
  const sets = held.map(([column], at) => `${ident(column)} = $${at + 1}`)
  const where = [`${ident('id')} = $${parameters.length + 1}`]
  parameters.push(key)
  if (version !== undefined) {
    where.push(`${ident('version')} = $${parameters.length + 1}`)
    parameters.push(version)
  }
  return {
    sql: `UPDATE ${ident(schema, table)} SET ${sets.join(', ')} WHERE ${where.join(' AND ')}`,
    parameters,
  }
}

export function deleteStatement(
  schema: string,
  table: string,
  key: string,
  version?: number | string
): Statement {
  const parameters: unknown[] = [key]
  const where = [`${ident('id')} = $1`]
  if (version !== undefined) {
    where.push(`${ident('version')} = $2`)
    parameters.push(version)
  }
  return { sql: `DELETE FROM ${ident(schema, table)} WHERE ${where.join(' AND ')}`, parameters }
}
