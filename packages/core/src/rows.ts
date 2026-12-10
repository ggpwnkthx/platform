import { sql } from 'kysely'
import type { Db } from './db.ts'
import { type Asked, predicate } from './rows/conditions.ts'
import { k, tableOf } from './rows/k.ts'
import { run } from './rows/query.ts'
import { ident } from './sql/kit.ts'

export interface RowQuery extends Asked {
  columns: string[]
  /** The columns read as another type than their own, and the type: `{ boundary: 'jsonb' }`. */
  read?: Reads
  /** Column names; a leading `-` sorts descending. */
  sort?: string[]
  limit: number
  offset?: number
  /** Whether the rows the same predicate allows are counted: not for a read that only wants a page. */
  count?: boolean
}
/** The columns a read names as another type than their own, and the type each is read as. */
export type Reads = Record<string, string>

/**
 * The columns a read names: each as it is, or cast to the type it is read as, under its own
 * name. The type is named as the catalog names it, and quoted as a name is. A column is one
 * name, whatever it is called: the platform's own kit holds it, so that a name with a dot in
 * it is not read as two names. Kysely takes a selection as a reference or as an aliased
 * expression, and the kit's name is a reference.
 */
// biome-ignore lint/suspicious/noExplicitAny: the columns are the installation's
const selection = (columns: string[], read: Reads = {}): any[] =>
  columns.map((column) => {
    const type = read[column]
    return type
      ? sql`cast(${sql.id(column)} as ${sql.raw(ident(...type.split('.')))})`.as(column)
      : sql.id(column)
  })

/** What a read of rows asks, whatever is done with them: the columns, the rows, the order. */
export type Reading = Omit<RowQuery, 'limit' | 'offset' | 'count'>

/** The rows a read asks for, in its order: every one of them, until a window is asked of it. */
const ordered = (q: Reading) => {
  let rows = k
    .selectFrom(tableOf(q.schema, q.table))
    .where(predicate(q))
    .select(selection(q.columns, q.read))
  for (const name of q.sort ?? [])
    rows = rows.orderBy(sql.id(name.replace(/^-/, '')), (o) =>
      (name.startsWith('-') ? o.desc() : o.asc()).nullsLast()
    )
  return rows
}

/**
 * The statement that reads every row a read asks for, with no window: what a cursor is
 * opened on, so that the rows are read a batch at a time and never all at once.
 */
export function rowsStatement(q: Reading): Statement {
  const { sql: text, parameters } = ordered(q).compile()
  return { sql: text, parameters }
}

/**
 * How many rows the predicate allows under row security, counted as far as `upTo` and one
 * more: a count past that is `more`, and is not counted further. A table is never counted
 * to its end — on a large one that is a read of every row — so the count costs what the
 * bound costs, and says "more than" where there are more.
 */
export async function countRows(db: Db, q: Asked, upTo: number) {
  const some = k
    .selectFrom(tableOf(q.schema, q.table))
    .where(predicate(q))
    .select(sql.lit(1).as('one'))
    .limit(upTo + 1)
  const counted = await run<{ total: number }>(
    db,
    k.selectFrom(some.as('some')).select(sql<number>`count(*)::int`.as('total'))
  )
  const total = counted.rows[0]?.total ?? 0
  return { total: Math.min(total, upTo), more: total > upTo }
}

/** A page of rows and the count of rows the same predicate allows under row security. */
export async function selectRows(db: Db, q: RowQuery) {
  const rows = await run(
    db,
    ordered(q)
      .limit(q.limit)
      .offset(q.offset ?? 0)
  )
  // Counting is a second pass over every row the predicate allows, so a read that asks for no
  // count is given the rows it read as the total: it asked for one page and nothing more.
  if (q.count === false) return { rows: rows.rows, total: rows.rows.length }
  const counted = await run<{ total: number }>(
    db,
    k
      .selectFrom(tableOf(q.schema, q.table))
      .where(predicate(q))
      .select(sql<number>`count(*)::int`.as('total'))
  )
  return { rows: rows.rows, total: counted.rows[0]?.total ?? 0 }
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
    k.selectFrom(tableOf(schema, table)).select(selection(columns, read)).where('id', 'in', ids)
  )
  return found.rows
}
export const selectRow = async (
  db: Db,
  schema: string,
  table: string,
  columns: string[],
  id: string,
  read?: Reads
) => (await rowsById(db, schema, table, columns, [id], read))[0] ?? null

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

/** The one row a write is of: its key, and the version the reader saw, where one is given. */
const one = (parameters: unknown[], key: string, version?: number | string) => {
  const where = `"id" = $${parameters.push(key)}`
  return version === undefined ? where : `${where} AND "version" = $${parameters.push(version)}`
}

export function updateStatement(
  schema: string,
  table: string,
  key: string,
  values: object,
  version?: number | string
): Statement {
  const parameters = Object.values(values)
  const sets = Object.keys(values).map((column, at) => `${ident(column)} = $${at + 1}`)
  const where = one(parameters, key, version)
  return { sql: `UPDATE ${ident(schema, table)} SET ${sets.join(', ')} WHERE ${where}`, parameters }
}

export function deleteStatement(
  schema: string,
  table: string,
  key: string,
  version?: number | string
): Statement {
  const parameters: unknown[] = []
  return {
    sql: `DELETE FROM ${ident(schema, table)} WHERE ${one(parameters, key, version)}`,
    parameters,
  }
}
